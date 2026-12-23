<?php

ini_set("display_errors", "0");
error_reporting(E_ALL);

header("Content-Type: application/json; charset=utf-8");
header("Cache-Control: no-store");

try {

    require_once __DIR__ . "/db.php";

    $team = "hx01";

    // Get latest reading for each sensor
    $sql = "
        SELECT sensor, value, timestamp
        FROM telemetry
        WHERE team_id = ?
        AND id IN (
            SELECT MAX(id)
            FROM telemetry
            WHERE team_id = ?
            GROUP BY sensor
        )
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute([$team, $team]);

    $latest = $stmt->fetchAll();

    // Get last 60 temperature readings
    $sqlHistory = "
        SELECT value, timestamp
        FROM telemetry
        WHERE team_id = ?
        AND sensor = 'temperature'
        ORDER BY id DESC
        LIMIT 60
    ";

    $stmtHistory = $pdo->prepare($sqlHistory);
    $stmtHistory->execute([$team]);

    $history = array_reverse(
        $stmtHistory->fetchAll()
    );

    // Return data in JSON format
    echo json_encode([
        "latest" => $latest,
        "temperature_history" => $history
    ], JSON_PRETTY_PRINT);

} catch (Throwable $e) {

    http_response_code(500);

    echo json_encode([
        "error" => "Unable to retrieve sensor data",
        "details" => $e->getMessage(),
        "file" => $e->getFile(),
        "line" => $e->getLine()
    ], JSON_PRETTY_PRINT);

}