<?php
declare(strict_types=1);

/**
 * Connexion PDO MySQL + initialisation depuis database/schema.sql + helpers HTTP JSON.
 *
 * La structure de la base est décrite dans database/schema.sql, SOURCE UNIQUE.
 * Ce fichier ne contient aucun DDL de table : il exécute le schéma, puis applique
 * les migrations de colonnes nécessaires aux bases créées avant l'unification.
 */

function send_json(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    // Garde-fou anti-saturation : aucune requête légitime ne dépasse quelques Ko.
    if (strlen($raw) > 65536) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function sanitize_callsign(string $input): string
{
    $clean = strtoupper(trim($input));
    $clean = preg_replace('/[^A-Z0-9\-_ ]/', '', $clean) ?? '';
    $clean = preg_replace('/\s+/', '-', $clean) ?? '';
    $clean = substr($clean, 0, 24);
    return $clean !== '' ? $clean : 'OP-SPECTRE';
}

function read_player_token(array $body = []): string
{
    $raw = (string) ($_SERVER['HTTP_X_PLAYER_TOKEN'] ?? ($body['player_token'] ?? ''));
    $clean = strtolower(trim($raw));
    if (preg_match('/^[a-f0-9\-]{16,64}$/', $clean)) {
        return $clean;
    }
    return '';
}

function get_db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $cfg = require __DIR__ . '/config.php';
    $host = $cfg['db_host'];
    $port = $cfg['db_port'];
    $dbName = $cfg['db_name'];
    $user = $cfg['db_user'];
    $pass = $cfg['db_pass'];

    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 3,
    ];

    try {
        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $host, $port, $dbName);
        $pdo = new PDO($dsn, $user, $pass, $options);
        ensure_tables_exist($pdo);
        return $pdo;
    } catch (PDOException $e) {
        if (!empty($cfg['auto_init']) && (int) $e->getCode() === 1049) {
            $serverDsn = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $host, $port);
            $bootstrap = new PDO($serverDsn, $user, $pass, $options);
            $safeDb = preg_replace('/[^a-zA-Z0-9_]/', '', $dbName) ?: 'ac130_gunship';
            $bootstrap->exec("CREATE DATABASE IF NOT EXISTS `{$safeDb}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
            $bootstrap = null;

            $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $host, $port, $safeDb);
            $pdo = new PDO($dsn, $user, $pass, $options);
            ensure_tables_exist($pdo);
            return $pdo;
        }
        throw $e;
    }
}

/**
 * Lit database/schema.sql et renvoie la liste des instructions à exécuter.
 *
 * CREATE DATABASE / DROP DATABASE / USE sont écartés : la connexion PDO pointe
 * déjà sur la base cible. Le découpage sur ";" est sûr ici car aucune valeur
 * du schéma ne contient de point-virgule.
 *
 * @return list<string>
 */
function load_schema_statements(): array
{
    static $cache = null;
    if (is_array($cache)) {
        return $cache;
    }

    $path = dirname(__DIR__) . '/database/schema.sql';
    if (!is_readable($path)) {
        throw new RuntimeException('Schéma SQL introuvable : ' . $path);
    }

    $sql = (string) file_get_contents($path);
    $sql = (string) preg_replace('/^[ \t]*--.*$/m', '', $sql);

    $cache = [];
    foreach (explode(';', $sql) as $chunk) {
        $statement = trim($chunk);
        if ($statement === '') {
            continue;
        }
        if (preg_match('/^(CREATE\s+DATABASE|DROP\s+DATABASE|USE)\b/i', $statement)) {
            continue;
        }
        $cache[] = $statement;
    }

    return $cache;
}

function ensure_column(PDO $pdo, string $table, string $column, string $definition): void
{
    $stmt = $pdo->prepare("
        SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?
    ");
    $stmt->execute([$table, $column]);
    if ((int) $stmt->fetchColumn() === 0) {
        $pdo->exec("ALTER TABLE `{$table}` ADD COLUMN `{$column}` {$definition}");
    }
}

function ensure_tables_exist(PDO $pdo): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;

    // 1. Structure : exécution du schéma unique.
    foreach (load_schema_statements() as $statement) {
        $pdo->exec($statement);
    }

    // 2. Migrations idempotentes pour les bases créées avant l'unification.
    ensure_column($pdo, 'players', 'player_token', 'VARCHAR(64) NULL AFTER `callsign`');
    ensure_column($pdo, 'players', 'tanks_destroyed', 'INT UNSIGNED NOT NULL DEFAULT 0');
    ensure_column($pdo, 'players', 'missiles_flared', 'INT UNSIGNED NOT NULL DEFAULT 0');
    ensure_column($pdo, 'players', 'best_survival_wave', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0');
    ensure_column($pdo, 'players', 'medals_json', 'TEXT NULL');

    ensure_column($pdo, 'weapon_upgrades', 'sys_flares', 'TINYINT UNSIGNED NOT NULL DEFAULT 0');
    ensure_column($pdo, 'weapon_upgrades', 'sys_optics', 'TINYINT UNSIGNED NOT NULL DEFAULT 0');
    ensure_column($pdo, 'weapon_upgrades', 'sys_hull', 'TINYINT UNSIGNED NOT NULL DEFAULT 0');

    // 3. Données de démonstration du classement, seulement si la table est vide.
    $count = (int) $pdo->query('SELECT COUNT(*) FROM `scores`')->fetchColumn();
    if ($count === 0) {
        $stmt = $pdo->prepare("
            INSERT INTO `scores` (`callsign`, `mode`, `mission_id`, `score`, `wave_reached`, `kills`, `accuracy`, `duration_sec`)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ");
        $seeds = [
            ['SPECTRE-01', 'survival', 0, 28450, 9, 142, 74.50, 485],
            ['VALKYRIE', 'survival', 0, 21900, 7, 113, 69.20, 390],
            ['FAUCON-7', 'survival', 0, 16300, 5, 84, 65.00, 295],
            ['SPECTRE-01', 'campaign', 1, 12400, 3, 52, 78.40, 210],
            ['PHANTOM-FR', 'campaign', 2, 18750, 4, 79, 71.10, 280],
        ];
        foreach ($seeds as $row) {
            $stmt->execute($row);
        }
    }
}
