<?php
// Read-only HX01 history. Times in the request and response are Unix seconds.
ini_set('display_errors', '0');
header('Cache-Control: no-store');
header('Content-Type: application/json; charset=utf-8');
function failRequest($status) {
    http_response_code($status);
    echo json_encode(['error' => $status === 400 ? 'Invalid history request' : 'History unavailable']);
    exit;
}
try {
    $allowed = array_column(json_decode(file_get_contents(__DIR__.'/../assets/sensors.json'),true),0);
    $ids = array_unique(explode(',',(string)($_GET['ids'] ?? '')));
    $start = filter_input(INPUT_GET,'start',FILTER_VALIDATE_INT);
    $end = filter_input(INPUT_GET,'end',FILTER_VALIDATE_INT);
    $mode = $_GET['mode'] ?? 'graph';
    $page = filter_input(INPUT_GET,'page',FILTER_VALIDATE_INT) ?? 1;
    if (array_diff($ids,$allowed) || count($ids)>4 || !$start || !$end || $start<1 || $end<=$start ||
        $end-$start>31*86400 || $end>4102444800 || $page<1 || $page>10000000 ||
        !in_array($mode,['graph','table','csv'],true)) failRequest(400);
    require __DIR__.'/db.php';
    $pdo->exec("SET time_zone = '+00:00'");
    $marks = implode(',',array_fill(0,count($ids),'?'));
    $where = " FROM telemetry WHERE team_id='hx01' AND sensor IN ($marks)
              AND `timestamp` >= ? AND `timestamp` < ? AND value IS NOT NULL
              AND TRIM(value) REGEXP '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$'
              AND (sensor NOT IN ('motor','dpm_data_valid') OR value+0 IN (0,1))";
    $args = array_merge($ids,[gmdate('Y-m-d H:i:s',$start),gmdate('Y-m-d H:i:s',$end)]);
    $run = function($sql) use ($pdo,$args) {
        $q=$pdo->prepare($sql);
        $q->execute($args);
        return $q;
    };
    if ($mode==='graph') {
        // Retain extrema and counts for exact sample statistics, plus gap boundaries.
        $width = max(1,(int)ceil(($end-$start)/480));
        $sql="SELECT sensor, FLOOR((UNIX_TIMESTAMP(`timestamp`)-$start)/$width) AS slot,
              MIN(UNIX_TIMESTAMP(`timestamp`)) AS t, MAX(UNIX_TIMESTAMP(`timestamp`)) AS last_t,
              MIN(value+0) AS low, MAX(value+0) AS high, AVG(value+0) AS mean, COUNT(*) AS n,
              SUBSTRING_INDEX(GROUP_CONCAT(CASE WHEN sensor IN ('motor','dpm_data_valid') THEN value END ORDER BY `timestamp` DESC,id DESC),',',1) AS final_value
              $where GROUP BY sensor,slot ORDER BY slot";
        echo json_encode(['width'=>$width,'rows'=>$run($sql)->fetchAll(PDO::FETCH_ASSOC)]);
        exit;
    }
    $sql="SELECT UNIX_TIMESTAMP(`timestamp`) AS t,sensor,value $where ORDER BY `timestamp` DESC,id DESC";
    if ($mode==='table') {
        $offset=($page-1)*15;
        $rows=$run("$sql LIMIT 16 OFFSET $offset")->fetchAll(PDO::FETCH_ASSOC);
        echo json_encode(['more'=>count($rows)>15,'rows'=>array_slice($rows,0,15)]);
        exit;
    }
    $pdo->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY,false);
    $q=$run($sql);
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="HX01-history.csv"');
    $out=fopen('php://output','w');
    fputcsv($out,['Time (MYT)','Sensor','Value']);
    while ($row=$q->fetch(PDO::FETCH_ASSOC)) {
        fputcsv($out,[gmdate('Y-m-d H:i:s',(int)$row['t']+28800),$row['sensor'],$row['value']]);
    }
} catch(Throwable $e) {
    if (!headers_sent()) failRequest(500);
}
