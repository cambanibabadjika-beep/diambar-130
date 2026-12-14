<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

const UPGRADE_KEYS = [
    'w25_cooling', 'w25_damage', 'w25_firerate',
    'w40_magazine', 'w40_reload', 'w40_splash',
    'w105_reload', 'w105_power', 'w105_velocity',
    'sys_flares', 'sys_optics', 'sys_hull',
];

// Plafond de progression campagne. DOIT rester égal à CAMPAIGN_MISSIONS.length
// (js/config.js) : sinon le serveur écrase la progression au-delà de l'opération N.
const MAX_CAMPAIGN_MISSION = 8;

function sanitize_medals(mixed $raw): array
{
    if (is_string($raw)) {
        $decoded = json_decode($raw, true);
        $raw = is_array($decoded) ? $decoded : [];
    }
    if (!is_array($raw)) {
        return [];
    }
    $out = [];
    foreach ($raw as $m) {
        if (is_string($m) && preg_match('/^[a-z0-9_]{2,32}$/', $m)) {
            $out[$m] = true;
        }
    }
    return array_keys($out);
}

function load_or_create_player(PDO $pdo, string $callsign, string $token = ''): array
{
    $stmt = $pdo->prepare('SELECT * FROM players WHERE callsign = ? LIMIT 1');
    $stmt->execute([$callsign]);
    $player = $stmt->fetch();

    if (!$player) {
        $ins = $pdo->prepare('INSERT INTO players (callsign, player_token, credits) VALUES (?, ?, 250)');
        $ins->execute([$callsign, $token !== '' ? $token : null]);
        $playerId = (int) $pdo->lastInsertId();
        $pdo->prepare('INSERT INTO weapon_upgrades (player_id) VALUES (?)')->execute([$playerId]);

        $stmt->execute([$callsign]);
        $player = $stmt->fetch();
    } else {
        // Rattacher un jeton aux profils historiques sans jeton
        if (empty($player['player_token']) && $token !== '') {
            $pdo->prepare('UPDATE players SET player_token = ? WHERE id = ?')
                ->execute([$token, (int) $player['id']]);
            $player['player_token'] = $token;
        }
        $uCheck = $pdo->prepare('SELECT player_id FROM weapon_upgrades WHERE player_id = ?');
        $uCheck->execute([(int) $player['id']]);
        if (!$uCheck->fetch()) {
            $pdo->prepare('INSERT INTO weapon_upgrades (player_id) VALUES (?)')->execute([(int) $player['id']]);
        }
    }

    $uStmt = $pdo->prepare('SELECT * FROM weapon_upgrades WHERE player_id = ? LIMIT 1');
    $uStmt->execute([(int) $player['id']]);
    $upgradesRow = $uStmt->fetch() ?: [];

    $upgrades = [];
    foreach (UPGRADE_KEYS as $k) {
        $upgrades[$k] = (int) ($upgradesRow[$k] ?? 0);
    }

    $storedToken = (string) ($player['player_token'] ?? '');
    $owned = ($storedToken === '') || ($token !== '' && hash_equals($storedToken, $token));

    return [
        'id' => (int) $player['id'],
        'callsign' => (string) $player['callsign'],
        'owned' => $owned,
        'credits' => (int) $player['credits'],
        'highest_mission' => (int) $player['highest_mission'],
        'total_kills' => (int) $player['total_kills'],
        'total_sorties' => (int) $player['total_sorties'],
        'tanks_destroyed' => (int) ($player['tanks_destroyed'] ?? 0),
        'missiles_flared' => (int) ($player['missiles_flared'] ?? 0),
        'best_survival_wave' => (int) ($player['best_survival_wave'] ?? 0),
        'medals' => sanitize_medals($player['medals_json'] ?? '[]'),
        'preferred_flir' => (string) $player['preferred_flir'],
        'upgrades' => $upgrades,
    ];
}

try {
    $pdo = get_db();

    if ($method === 'GET') {
        $callsign = sanitize_callsign((string) ($_GET['callsign'] ?? 'OP-SPECTRE'));
        $token = read_player_token();
        $profile = load_or_create_player($pdo, $callsign, $token);
        send_json([
            'ok' => true,
            'source' => 'mysql',
            'owned' => $profile['owned'],
            'profile' => $profile,
        ]);
    }

    if ($method === 'POST') {
        $body = read_json_body();
        $callsign = sanitize_callsign((string) ($body['callsign'] ?? 'OP-SPECTRE'));
        $token = read_player_token($body);
        $current = load_or_create_player($pdo, $callsign, $token);

        if (!$current['owned']) {
            send_json([
                'ok' => false,
                'code' => 'CALLSIGN_TAKEN',
                'error' => 'Cet indicatif appartient déjà à un autre opérateur.',
            ], 403);
        }

        // Garde-fou sur la progression des crédits (+15 000 max par requête)
        $maxCredits = $current['credits'] + 15000;
        $credits = isset($body['credits'])
            ? max(0, min($maxCredits, (int) $body['credits']))
            : $current['credits'];
        $highestMission = isset($body['highest_mission'])
            ? max($current['highest_mission'], min(MAX_CAMPAIGN_MISSION, (int) $body['highest_mission']))
            : $current['highest_mission'];
        $totalKills = isset($body['total_kills'])
            ? max($current['total_kills'], min($current['total_kills'] + 2000, (int) $body['total_kills']))
            : $current['total_kills'];
        $totalSorties = isset($body['total_sorties'])
            ? max($current['total_sorties'], min($current['total_sorties'] + 5, (int) $body['total_sorties']))
            : $current['total_sorties'];
        $tanksDestroyed = isset($body['tanks_destroyed'])
            ? max($current['tanks_destroyed'], min($current['tanks_destroyed'] + 150, (int) $body['tanks_destroyed']))
            : $current['tanks_destroyed'];
        $missilesFlared = isset($body['missiles_flared'])
            ? max($current['missiles_flared'], min($current['missiles_flared'] + 100, (int) $body['missiles_flared']))
            : $current['missiles_flared'];
        $bestSurvivalWave = isset($body['best_survival_wave'])
            ? max($current['best_survival_wave'], min(200, (int) $body['best_survival_wave']))
            : $current['best_survival_wave'];

        $incomingMedals = isset($body['medals']) ? sanitize_medals($body['medals']) : [];
        $mergedMedals = array_values(array_unique(array_merge($current['medals'], $incomingMedals)));
        $medalsJson = json_encode($mergedMedals);

        $flir = (($body['preferred_flir'] ?? $current['preferred_flir']) === 'BHOT') ? 'BHOT' : 'WHOT';

        $updPlayer = $pdo->prepare("
            UPDATE players
            SET credits = ?, highest_mission = ?, total_kills = ?, total_sorties = ?,
                tanks_destroyed = ?, missiles_flared = ?, best_survival_wave = ?,
                medals_json = ?, preferred_flir = ?
            WHERE id = ?
        ");
        $updPlayer->execute([
            $credits, $highestMission, $totalKills, $totalSorties,
            $tanksDestroyed, $missilesFlared, $bestSurvivalWave,
            $medalsJson, $flir, $current['id'],
        ]);

        if (isset($body['upgrades']) && is_array($body['upgrades'])) {
            $vals = [];
            foreach (UPGRADE_KEYS as $k) {
                $val = isset($body['upgrades'][$k]) ? (int) $body['upgrades'][$k] : $current['upgrades'][$k];
                $vals[] = max(0, min(3, $val));
            }
            $vals[] = $current['id'];
            $updUpg = $pdo->prepare("
                UPDATE weapon_upgrades
                SET w25_cooling = ?, w25_damage = ?, w25_firerate = ?,
                    w40_magazine = ?, w40_reload = ?, w40_splash = ?,
                    w105_reload = ?, w105_power = ?, w105_velocity = ?,
                    sys_flares = ?, sys_optics = ?, sys_hull = ?
                WHERE player_id = ?
            ");
            $updUpg->execute($vals);
        }

        $updated = load_or_create_player($pdo, $callsign, $token);
        send_json([
            'ok' => true,
            'source' => 'mysql',
            'owned' => true,
            'profile' => $updated,
        ]);
    }

    send_json(['ok' => false, 'error' => 'Method not allowed'], 405);
} catch (Throwable $e) {
    send_json([
        'ok' => false,
        'offline_fallback' => true,
        'error' => 'Database unavailable',
    ], 503);
}
