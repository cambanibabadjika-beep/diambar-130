// Copie uniquement les ressources hors-ligne du jeu dans mobile-apk/www/ (zéro PHP/SQL serveur)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const wwwDir = path.join(__dirname, 'www');

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(wwwDir, { recursive: true, force: true });
fs.mkdirSync(wwwDir, { recursive: true });

const filesToCopy = [
  'index.html',
  'manifest.json',
  'dist',
  path.join('assets', 'audio'),
  path.join('assets', 'icons'),
];

for (const rel of filesToCopy) {
  const src = path.join(rootDir, rel);
  if (!fs.existsSync(src)) {
    throw new Error(`Source introuvable : ${src} (lancez d'abord "npm run build" à la racine)`);
  }
  copyRecursive(src, path.join(wwwDir, rel));
}

// Résumé de la taille du bundle embarqué dans l'APK
let totalBytes = 0;
let fileCount = 0;
function measure(dir) {
  for (const entry of fs.readdirSync(dir)) {
    const p = path.join(dir, entry);
    const st = fs.statSync(p);
    if (st.isDirectory()) measure(p);
    else { totalBytes += st.size; fileCount++; }
  }
}
measure(wwwDir);
console.log(`APK www/ prêt : ${fileCount} fichiers, ${(totalBytes / 1024 / 1024).toFixed(2)} Mo (100 % hors-ligne)`);
