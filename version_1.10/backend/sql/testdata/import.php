<?php
/**
 * Loads a test dump (from generate.php) into the local database named in
 * backend/config/configDatabase.php, statement by statement, with progress.
 * Any MySQL client works too; this one needs nothing but PHP.
 *
 *   php import.php [file=portfolio_testdata.sql]
 *
 * The dump replaces if0_34434817_portfolio: local use only.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/../../config/configDatabase.php';

$file = $argv[1] ?? __DIR__ . '/portfolio_testdata.sql';
if (!is_file($file)) {
    fwrite(STDERR, "No such file: $file\nRun generate.php first.\n");
    exit(1);
}
if (!in_array(DB_HOST, array('localhost', '127.0.0.1', '::1'), true)) {
    fwrite(STDERR, 'Refusing: DB_HOST is ' . DB_HOST . ", not this machine. The dump replaces the database.\n");
    exit(1);
}

mysqli_report(MYSQLI_REPORT_OFF);
$db = new mysqli(DB_HOST, DB_USERNAME, DB_PASSWORD);
if ($db->connect_error) {
    fwrite(STDERR, 'Cannot connect: ' . $db->connect_error . "\n");
    exit(1);
}
$db->set_charset('utf8mb4');
$db->query('SET SESSION max_allowed_packet = 67108864');

$started = microtime(true);
$size = filesize($file);
$fh = fopen($file, 'r');
$statement = '';
$count = 0;
$read = 0;
while (($line = fgets($fh)) !== false) {
    $read += strlen($line);
    $trimmed = rtrim($line);
    if ($statement === '' && ($trimmed === '' || strpos($trimmed, '--') === 0)) {
        continue;
    }
    $statement .= $line;
    if (substr($trimmed, -1) !== ';') {
        continue;
    }
    if (!$db->query($statement)) {
        fwrite(STDERR, "\nFailed: " . $db->error . "\n" . substr($statement, 0, 300) . "\n");
        exit(1);
    }
    $statement = '';
    if (++$count % 100 === 0) {
        fwrite(STDERR, sprintf("\r%3d%%  %d statements", 100 * $read / $size, $count));
    }
}
fclose($fh);
fwrite(STDERR, sprintf("\rDone: %d statements in %.0f s\n", $count, microtime(true) - $started));
