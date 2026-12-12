<?php
/**
 * The site's one analytics endpoint: a batch of visitor actions and SyncBot
 * messages, queued in the browser and sent together (frontend/src/lib/collect.ts).
 *
 * POST, body JSON (sent as text/plain so no browser sends a preflight first):
 *   v     1
 *   p     profile id
 *   vid   the id the page keeps in localStorage
 *   sent  the browser's clock when the batch left, in ms
 *   ctx   { sr: "1920x1080", cd: 24, tzo: -360, lang: "en-US", ref: "https://..." }
 *   e     visitor actions: { id, t, sid, pg, f, a, x, path?, v?, d?, r? }
 *   m     SyncBot messages: { id, t, sid, chat, title, role, text, kind?, model?, web?, src?, fu?, err?, stop? }
 *
 * Answers 204 when stored (items it had already are skipped), 400 for a batch
 * that is malformed (the page drops it), 413 when too large, 500 when the
 * database fails (the page keeps the batch and tries again later).
 */

require_once __DIR__ . '/../lib/Http.php';
require_once __DIR__ . '/../lib/Database.php';
require_once __DIR__ . '/../config/configApp.php';
require_once __DIR__ . '/../models/CollectModel.php';

Http::cors('POST, OPTIONS');
Http::handlePreflight();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    Http::error('Use POST.', 405);
}

$raw = file_get_contents('php://input', false, null, 0, CollectModel::MAX_BYTES + 1);
if ($raw === false || $raw === '') {
    Http::error('Empty batch.', 400);
}
if (strlen($raw) > CollectModel::MAX_BYTES) {
    Http::error('Batch too large.', 413);
}
$batch = json_decode($raw, true);
if (!is_array($batch)) {
    Http::error('The batch is not JSON.', 400);
}

$conn = Database::connect();
try {
    (new CollectModel($conn))->save($batch, PROFILE_ID);
} catch (InvalidArgumentException $exception) {
    $conn->close();
    Http::error($exception->getMessage(), 400);
} catch (Throwable $exception) {
    error_log('collect.php: ' . $exception->getMessage());
    $conn->close();
    Http::error('The batch could not be stored.', 500);
}
$conn->close();

http_response_code(204);
