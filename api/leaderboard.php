<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

try {
    $pdo = get_db();

    if ($method === 'GET') {
        $mode = ($_GET['mode'] ?? 'survival') === 'campaign' ? 'campaign' : 'survival';
        $missionId = isset($_GET['mission_id']) ? max(0, min(10, (int) $_GET['mission_id'])) : 0;
        $limit = isset($_GET['limit']) ? max(1, min(50, (int) $_GET['limit'])) : 20;

        if ($mode === 'campaign' && $missionId > 0) {
            $stmt = $pdo->prepare("
                SELECT id, callsign, mode, mission_id, score, wave_reached, kills, accuracy, duration_sec, created_at
                FROM scores
                WHERE mode = 'campaign' AND mission_id = :mid
                ORDER BY score DESC, kills DESC
                LIMIT :lim
            ");
            $stmt->bindValue(':mid', $missionId, PDO::PARAM_INT);
            $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
            $stmt->execute();
        } else {
            $stmt = $pdo->prepare("
                SELECT id, callsign, mode, mission_id, score, wave_reached, kills, accuracy, duration_sec, created_at
                FROM scores
                WHERE mode = :mode
                ORDER BY score DESC, kills DESC
                LIMIT :lim
            ");
            $stmt->bindValue(':mode', $mode, PDO::PARAM_STR);
            $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
            $stmt->execute();
        }

        send_json([
            'ok' => true,
            'source' => 'mysql',
            'mode' => $mode,
            'entries' => $stmt->fetchAll(),
        ]);
    }

    if ($method === 'POST') {
        $body = read_json_body();
        $callsign = sanitize_callsign((string) ($body['callsign'] ?? 'OP-SPECTRE'));
        $token = read_player_token($body);
        $mode = (($body['mode'] ?? 'survival') === 'campaign') ? 'campaign' : 'survival';
        $missionId = max(0, min(10, (int) ($body['mission_id'] ?? 0)));
        $score = max(0, min(5000000, (int) ($body['score'] ?? 0)));
        $wave = max(1, min(999, (int) ($body['wave_reached'] ?? 1)));
        $kills = max(0, min(50000, (int) ($body['kills'] ?? 0)));
        $accuracy = max(0.0, min(100.0, round((float) ($body['accuracy'] ?? 0.0), 2)));
        $duration = max(0, min(86400, (int) ($body['duration_sec'] ?? 0)));

        // Validation anti-triche côté serveur (cohérence score / cibles / durée)
        $maxPlausibleKills = max(25, $duration * 5 + 35);
        $maxPlausibleScore = max(8000, $kills * 4800 + $wave * 3500 + 8000);
        if ($kills > $maxPlausibleKills || $score > $maxPlausibleScore) {
            send_json([
                'ok' => false,
                'code' => 'INVALID_SCORE',
                'error' => 'Relevé de score incohérent rejeté par la validation serveur.',
            ], 422);
        }

        // Anti-doublon rapide (évite les doubles soumissions < 5 secondes)
        $dupStmt = $pdo->prepare("
            SELECT id FROM scores
            WHERE callsign = ? AND mode = ? AND score = ? AND kills = ?
              AND created_at >= (NOW() - INTERVAL 5 SECOND)
            LIMIT 1
        ");
        $dupStmt->execute([$callsign, $mode, $score, $kills]);
        if ($dupStmt->fetchColumn()) {
            send_json(['ok' => true, 'source' => 'mysql', 'duplicate' => true, 'rank' => 1], 200);
        }

        // Vérifier propriété du profil si protégé par jeton
        $pStmt = $pdo->prepare('SELECT id, player_token FROM players WHERE callsign = ? LIMIT 1');
        $pStmt->execute([$callsign]);
        $pRow = $pStmt->fetch();
        $playerId = null;
        if ($pRow) {
            $storedToken = (string) ($pRow['player_token'] ?? '');
            if ($storedToken !== '' && $token !== '' && !hash_equals($storedToken, $token)) {
                send_json([
                    'ok' => false,
                    'code' => 'CALLSIGN_TAKEN',
                    'error' => 'Cet indicatif appartient à un autre opérateur.',
                ], 403);
            }
            $playerId = (int) $pRow['id'];
        }

        $ins = $pdo->prepare("
            INSERT INTO scores (player_id, callsign, mode, mission_id, score, wave_reached, kills, accuracy, duration_sec)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ");
        $ins->execute([$playerId, $callsign, $mode, $missionId, $score, $wave, $kills, $accuracy, $duration]);
        $id = (int) $pdo->lastInsertId();

        $rankStmt = $pdo->prepare("
            SELECT COUNT(*) + 1 FROM scores
            WHERE mode = ? AND score > ?
        ");
        $rankStmt->execute([$mode, $score]);
        $rank = (int) $rankStmt->fetchColumn();

        send_json([
            'ok' => true,
            'source' => 'mysql',
            'id' => $id,
            'rank' => $rank,
        ], 201);
    }

    send_json(['ok' => false, 'error' => 'Method not allowed'], 405);
} catch (Throwable $e) {
    send_json([
        'ok' => false,
        'offline_fallback' => true,
        'error' => 'Database unavailable',
    ], 503);
}
