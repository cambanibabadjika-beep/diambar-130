<?php
declare(strict_types=1);

/**
 * Configuration MySQL de SPECTRE-130 — aucun identifiant en dur.
 *
 * Deux sources, dans cet ordre de priorité :
 *   1. variables d'environnement (AC130_*)
 *   2. config.local.php à côté de ce fichier (non servi par Apache, voir .htaccess)
 *
 * Variables reconnues :
 *   AC130_ENV        dev | prod          (défaut : dev)
 *   AC130_DB_HOST    hôte MySQL          (défaut : 127.0.0.1)
 *   AC130_DB_PORT    port                (défaut : 3306)
 *   AC130_DB_NAME    nom de la base      (défaut : ac130_gunship)
 *   AC130_DB_USER    utilisateur         (défaut : root)
 *   AC130_DB_PASS    mot de passe        (défaut : vide)
 *   AC130_AUTO_INIT  1|0 création auto du schéma (défaut : 1 en dev, toujours 0 en prod)
 *
 * En production (AC130_ENV=prod) :
 *   - les identifiants root sans mot de passe sont refusés (échec explicite) ;
 *   - l'auto-initialisation du schéma est désactivée : elle relève du déploiement.
 */

$env = strtolower(trim((string) (getenv('AC130_ENV') ?: 'dev')));

$local = [];
$localPath = __DIR__ . '/config.local.php';
if (is_file($localPath)) {
    $loaded = require $localPath;
    if (is_array($loaded)) {
        $local = $loaded;
    }
}

$envValue = static function (string $name) {
    $value = getenv($name);
    return $value === false ? null : $value;
};

$setting = static function (string $name, string $localKey, $default) use ($envValue, $local) {
    $fromEnv = $envValue($name);
    if ($fromEnv !== null && $fromEnv !== '') {
        return $fromEnv;
    }
    return array_key_exists($localKey, $local) ? $local[$localKey] : $default;
};

$cfg = [
    'env' => $env === 'prod' ? 'prod' : 'dev',
    'db_host' => (string) $setting('AC130_DB_HOST', 'db_host', '127.0.0.1'),
    'db_port' => (int) $setting('AC130_DB_PORT', 'db_port', 3306),
    'db_name' => (string) $setting('AC130_DB_NAME', 'db_name', 'ac130_gunship'),
    'db_user' => (string) $setting('AC130_DB_USER', 'db_user', 'root'),
    'db_pass' => (string) $setting('AC130_DB_PASS', 'db_pass', ''),
];

$autoInit = $envValue('AC130_AUTO_INIT');
$cfg['auto_init'] = ($autoInit !== null && $autoInit !== '')
    ? in_array(strtolower($autoInit), ['1', 'true', 'on', 'yes'], true)
    : ($cfg['env'] === 'dev');

if ($cfg['env'] === 'prod') {
    $cfg['auto_init'] = false;

    if ($cfg['db_user'] === 'root' && $cfg['db_pass'] === '') {
        throw new RuntimeException(
            'AC130 : identifiants MySQL par défaut interdits en production. '
            . 'Renseignez AC130_DB_USER / AC130_DB_PASS ou config.local.php.'
        );
    }
}

return $cfg;
