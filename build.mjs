// build.mjs — Build SPECTRE-130 : bundle + minification + versionnement automatique.
//
//   npm run build     build unique (production)
//   npm run watch     rebuild à chaque sauvegarde
//
// Sorties :
//   dist/app.min.js       bundle ESM unique (jeu + Three.js vendorisé)
//   dist/style.min.css    CSS minifié
//   dist/build.json       métadonnées du build
//
// Le script estampille aussi index.html (?v=<hash>) et sw.js (CACHE_NAME) :
// c'est le SEUL endroit où le numéro de version est décidé. Ne jamais écrire
// une version à la main dans index.html, sw.js ou main.js.

import { build, context } from 'esbuild';
import { readFile, writeFile, mkdir, stat, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emitBallisticsWasm } from './wasm/build-wasm.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const isWatch = process.argv.includes('--watch');

const paths = {
  pkg: path.join(root, 'package.json'),
  html: path.join(root, 'index.html'),
  sw: path.join(root, 'sw.js'),
  dist: path.join(root, 'dist'),
  js: path.join(root, 'dist', 'app.min.js'),
  css: path.join(root, 'dist', 'style.min.css'),
};

const pkg = JSON.parse(await readFile(paths.pkg, 'utf8'));

// Identifiant de build dérivé du CONTENU des sources, pas de l'horloge.
// Il est injecté dans le bundle via __BUILD_ID__ (garde anti-boucle du Service
// Worker). Le dériver du contenu rend le build reproductible : relancer le build
// sans rien changer produit le même hash, donc n'invalide pas le cache PWA.
async function walk(dir, acc = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

async function sourceFingerprint() {
  const dirs = ['js', 'css', path.join('src', 'ts'), 'wasm'];
  const files = [];
  for (const d of dirs) {
    try {
      files.push(...(await walk(path.join(root, d))));
    } catch {
      // Dossier optionnel
    }
  }
  files.sort();
  const h = createHash('sha256');
  for (const f of files) {
    h.update(path.relative(root, f).replace(/\\/g, '/'));
    h.update(await readFile(f));
  }
  return h.digest('hex').slice(0, 8);
}

const buildId = await sourceFingerprint();

const common = {
  absWorkingDir: root,
  bundle: true,
  minify: true,
  charset: 'utf8',
  legalComments: 'none',
  logLevel: 'warning',
};

const jsOptions = {
  ...common,
  entryPoints: ['js/main.js'],
  outfile: 'dist/app.min.js',
  format: 'esm',
  target: ['es2020'],
  sourcemap: true,
  define: { __BUILD_ID__: JSON.stringify(buildId) },
};

const workerOptions = {
  ...common,
  entryPoints: ['src/ts/physicsWorker.ts'],
  outfile: 'dist/physics.worker.min.js',
  format: 'esm',
  target: ['es2020'],
};

const cssOptions = {
  ...common,
  entryPoints: ['css/style.css'],
  outfile: 'dist/style.min.css',
};

async function sizeOf(file) {
  try {
    return (await stat(file)).size;
  } catch {
    return 0;
  }
}

/**
 * Estampille index.html et sw.js avec le hash du bundle.
 * Idempotent : relancer le build ne fait pas grossir les fichiers.
 */
async function stamp() {
  const jsBuf = await readFile(paths.js);
  const cssBuf = await readFile(paths.css);
  const hash = createHash('sha256').update(jsBuf).update(cssBuf).digest('hex').slice(0, 8);

  let html = await readFile(paths.html, 'utf8');
  html = html.replace(
    /(\.\/dist\/(?:app\.min\.js|style\.min\.css))(?:\?v=[a-f0-9]+)?/g,
    `$1?v=${hash}`
  );
  html = html.replace(/BUILD v[\d.]+(?: · [a-f0-9]+)?/, `BUILD v${pkg.version} · ${hash}`);
  await writeFile(paths.html, html);

  let sw = await readFile(paths.sw, 'utf8');
  sw = sw.replace(/const CACHE_NAME = '[^']*';/, `const CACHE_NAME = 'spectre-130-${hash}';`);
  await writeFile(paths.sw, sw);

  const info = {
    name: pkg.name,
    version: pkg.version,
    buildId,
    hash,
    builtAt: new Date().toISOString(),
    bundleBytes: jsBuf.length,
    cssBytes: cssBuf.length,
  };
  await writeFile(path.join(paths.dist, 'build.json'), JSON.stringify(info, null, 2) + '\n');

  console.log(`  dist/app.min.js     ${(jsBuf.length / 1024).toFixed(0)} Ko`);
  console.log(`  dist/style.min.css  ${(cssBuf.length / 1024).toFixed(0)} Ko`);
  console.log(`  hash                ${hash}  (estampillé dans index.html + sw.js)`);
}

await mkdir(paths.dist, { recursive: true });

const jsBefore = await sizeOf(paths.js);

if (isWatch) {
  const stampPlugin = {
    name: 'stamp-version',
    setup(b) {
      b.onEnd(async (result) => {
        if (result.errors.length > 0) return;
        await stamp();
        console.log(`  [watch] ${new Date().toLocaleTimeString('fr-FR')}`);
      });
    },
  };

  const ctxJs = await context({ ...jsOptions, plugins: [stampPlugin] });
  const ctxCss = await context(cssOptions);
  await Promise.all([ctxJs.watch(), ctxCss.watch()]);
  console.log('Build en veille — Ctrl+C pour arrêter.');
} else {
  const wasmRes = await emitBallisticsWasm(path.join(paths.dist, 'ballistics_core.wasm'));
  await build(cssOptions);
  await build(workerOptions);
  await build(jsOptions);
  await stamp();
  console.log(`  dist/physics.worker.min.js  ${((await sizeOf(path.join(paths.dist, 'physics.worker.min.js'))) / 1024).toFixed(1)} Ko`);
  console.log(`  dist/ballistics_core.wasm   ${wasmRes.byteLength} octets (WebAssembly 1.0 validé)`);

  if (jsBefore > 0) {
    console.log(`  avant / après       ${(jsBefore / 1024).toFixed(0)} Ko -> ${((await sizeOf(paths.js)) / 1024).toFixed(0)} Ko`);
  }
}
