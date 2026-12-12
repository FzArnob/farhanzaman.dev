<?php
require_once __DIR__ . '/VisitorModel.php';

/**
 * Stores one batch from the site's collector (frontend/src/lib/collect.ts):
 * visitor actions go to visitor_tracking, SyncBot messages to syncbot_chats
 * and syncbot_messages.
 *
 * Work that does not change within a batch (the user agent, the device id, the
 * IP's location row) is done once, and every row goes in with a few multi-row
 * INSERTs in one transaction. Every item carries an id made in the browser, so
 * INSERT IGNORE makes a batch that arrives twice harmless.
 *
 * Times: the browser stamps each item with its own clock and the batch with the
 * moment it was sent. The server keeps only the difference (how long the item
 * waited in the queue, at most a week) and takes it from its own clock, so a
 * visitor's wrong clock cannot move their actions in time.
 */
class CollectModel
{
    const MAX_BYTES = 262144;
    const MAX_EVENTS = 300;
    const MAX_MESSAGES = 60;
    const MAX_AGE_MS = 604800000; // 7 days
    const MAX_TEXT = 32000;
    const ROWS_PER_INSERT = 100;

    const ID = '/^[A-Za-z0-9_-]{8,24}$/';
    const TAG = '/^[A-Z0-9_]{1,40}$/';

    /** @var mysqli */
    private $db;
    /** @var VisitorModel */
    private $visitor;

    public function __construct(mysqli $db)
    {
        $this->db = $db;
        $this->visitor = new VisitorModel($db);
    }

    /**
     * Validates and stores a decoded batch. Items that are malformed are
     * skipped; a batch that is not one at all is refused.
     *
     * @return array{events:int, messages:int, skipped:int}
     * @throws InvalidArgumentException when the batch is malformed
     * @throws RuntimeException when the database refuses it
     */
    public function save(array $batch, string $defaultProfile): array
    {
        if (($batch['v'] ?? null) !== 1) {
            throw new InvalidArgumentException('Unknown batch version.');
        }
        $events = $batch['e'] ?? array();
        $messages = $batch['m'] ?? array();
        if (!is_array($events) || !is_array($messages)) {
            throw new InvalidArgumentException('"e" and "m" must be lists.');
        }
        if (count($events) > self::MAX_EVENTS || count($messages) > self::MAX_MESSAGES) {
            throw new InvalidArgumentException('Too many items in one batch.');
        }

        $profile = is_string($batch['p'] ?? null) && preg_match('/^[A-Za-z0-9_-]{1,20}$/', $batch['p']) ? $batch['p'] : $defaultProfile;
        $sentMs = is_numeric($batch['sent'] ?? null) ? (float)$batch['sent'] : null;
        $nowMs = microtime(true) * 1000;
        $ctx = is_array($batch['ctx'] ?? null) ? $batch['ctx'] : array();

        $skipped = 0;
        $eventRows = array();
        foreach ($events as $item) {
            $row = is_array($item) ? $this->event($item, $sentMs, $nowMs, $ctx) : null;
            if ($row) {
                $eventRows[] = $row;
            } else {
                $skipped++;
            }
        }
        $messageRows = array();
        foreach ($messages as $item) {
            $row = is_array($item) ? $this->message($item, $sentMs, $nowMs) : null;
            if ($row) {
                $messageRows[] = $row;
            } else {
                $skipped++;
            }
        }
        if (!$eventRows && !$messageRows) {
            return array('events' => 0, 'messages' => 0, 'skipped' => $skipped);
        }

        // Once per batch: who sent it.
        $ip = isset($_SERVER['REMOTE_ADDR']) ? substr((string)$_SERVER['REMOTE_ADDR'], 0, 45) : '0.0.0.0';
        $this->visitor->checkAndInsertVisitorLocation($ip);
        $agent = $this->visitor->parseUserAgent(isset($_SERVER['HTTP_USER_AGENT']) ? (string)$_SERVER['HTTP_USER_AGENT'] : '');
        $fingerprint = $this->visitor->getDeviceFingerprint(is_string($batch['vid'] ?? null) ? $batch['vid'] : '');
        $who = array(
            'profile' => $profile,
            'ip' => $ip,
            'fingerprint' => $fingerprint,
            'agent' => $agent,
            'screen' => $this->screen($ctx['sr'] ?? null),
            'depth' => is_numeric($ctx['cd'] ?? null) ? max(0, min(64, (int)$ctx['cd'])) : 0,
            'tzo' => is_numeric($ctx['tzo'] ?? null) ? max(-900, min(900, (int)$ctx['tzo'])) : 0,
            'lang' => is_string($ctx['lang'] ?? null) ? substr(preg_replace('/[^A-Za-z0-9-]/', '', $ctx['lang']), 0, 10) : '',
        );

        $this->db->begin_transaction();
        try {
            $storedEvents = $this->insertEvents($eventRows, $who);
            $storedMessages = $this->insertMessages($messageRows, $who);
            $this->db->commit();
        } catch (Throwable $exception) {
            $this->db->rollback();
            throw new RuntimeException($exception->getMessage(), 0, $exception);
        }
        return array('events' => $storedEvents, 'messages' => $storedMessages, 'skipped' => $skipped);
    }

    /* --------------------------------------------------------------- items */

    /** The server-clock time of an item stamped $t by a browser that sent the batch at $sent. */
    private function when($t, ?float $sentMs, float $nowMs): float
    {
        $age = 0.0;
        if ($sentMs !== null && is_numeric($t)) {
            $age = max(0.0, min((float)self::MAX_AGE_MS, $sentMs - (float)$t));
        }
        return round(($nowMs - $age) / 1000, 3);
    }

    private function event(array $e, ?float $sentMs, float $nowMs, array $ctx): ?array
    {
        $id = $e['id'] ?? null;
        $page = $e['pg'] ?? null;
        $feature = $e['f'] ?? null;
        $activity = $e['a'] ?? null;
        $action = $e['x'] ?? null;
        if (!is_string($id) || !preg_match(self::ID, $id)) return null;
        foreach (array($page, $feature, $activity) as $tag) {
            if (!is_string($tag) || !preg_match(self::TAG, $tag)) return null;
        }
        if (!is_string($action) && !is_numeric($action)) return null;
        $action = $this->clip(trim((string)$action), 255);
        if ($action === '') return null;

        $session = $e['sid'] ?? null;
        $path = $e['path'] ?? null;
        $value = $e['v'] ?? null;
        $data = $e['d'] ?? null;
        $referrer = $e['r'] ?? ($ctx['ref'] ?? '');

        $json = null;
        if (is_array($data) && $data) {
            $json = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
            if ($json === false || strlen($json) > 2000) $json = null;
        }
        return array(
            'id' => $id,
            'session' => is_string($session) && preg_match(self::ID, $session) ? $session : null,
            'at' => $this->when($e['t'] ?? null, $sentMs, $nowMs),
            'page' => $page,
            'feature' => $feature,
            'activity' => $activity,
            'action' => $action,
            'referrer' => is_string($referrer) && $referrer !== '' ? $this->clip($referrer, 500) : 'direct',
            'path' => is_string($path) && $path !== '' && $path[0] === '/' ? $this->clip($path, 255) : null,
            'value' => is_numeric($value) ? max(-2147483648, min(2147483647, (int)round((float)$value))) : null,
            'data' => $json,
        );
    }

    private function message(array $m, ?float $sentMs, float $nowMs): ?array
    {
        $id = $m['id'] ?? null;
        $chat = $m['chat'] ?? null;
        $role = $m['role'] ?? null;
        $text = $m['text'] ?? null;
        if (!is_string($id) || !preg_match(self::ID, $id)) return null;
        if (!is_string($chat) || !preg_match(self::ID, $chat)) return null;
        if ($role !== 'user' && $role !== 'bot') return null;
        if (!is_string($text) || trim($text) === '') return null;

        $meta = array();
        if (is_array($m['src'] ?? null)) {
            foreach (array_slice($m['src'], 0, 10) as $source) {
                $url = is_array($source) && is_string($source['url'] ?? null) ? $source['url'] : '';
                if (!preg_match('#^https?://#i', $url)) continue;
                $meta['sources'][] = array(
                    'title' => $this->clip(is_string($source['title'] ?? null) ? $source['title'] : $url, 200),
                    'url' => $this->clip($url, 500),
                );
            }
        }
        if (is_array($m['fu'] ?? null)) {
            foreach (array_slice($m['fu'], 0, 5) as $followup) {
                if (is_string($followup) && trim($followup) !== '') $meta['followups'][] = $this->clip(trim($followup), 200);
            }
        }
        $kind = $m['kind'] ?? null;
        $session = $m['sid'] ?? null;
        $title = $m['title'] ?? '';
        return array(
            'id' => $id,
            'chat' => $chat,
            'session' => is_string($session) && preg_match(self::ID, $session) ? $session : null,
            'title' => is_string($title) ? $this->clip(trim(preg_replace('/\s+/u', ' ', $title)), 255) : '',
            'role' => $role,
            'text' => $this->clip($text, self::MAX_TEXT),
            'kind' => $role === 'user' && in_array($kind, array('ASK', 'WEB', 'FOLLOWUP'), true) ? $kind : null,
            'model' => $role === 'bot' && is_string($m['model'] ?? null) && $m['model'] !== '' ? $this->clip($m['model'], 100) : null,
            'web' => !empty($m['web']) ? 1 : 0,
            'outcome' => $role === 'bot' ? (!empty($m['err']) ? 'error' : (!empty($m['stop']) ? 'stopped' : 'ok')) : null,
            'meta' => $meta ? json_encode($meta, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) : null,
            'at' => $this->when($m['t'] ?? null, $sentMs, $nowMs),
        );
    }

    /* -------------------------------------------------------------- writes */

    private function insertEvents(array $rows, array $who): int
    {
        $stored = 0;
        $a = $who['agent'];
        foreach (array_chunk($rows, self::ROWS_PER_INSERT) as $chunk) {
            $values = array();
            $types = '';
            $params = array();
            foreach ($chunk as $r) {
                $values[] = '(?, ?, FROM_UNIXTIME(?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
                // id session at | fingerprint ip browser version os device screen | depth tzo |
                // lang engine page feature activity action referrer | value | path data profile
                $types .= 'ssd' . 'sssssss' . 'ii' . 'sssssss' . 'i' . 'sss';
                array_push(
                    $params,
                    $r['id'], $r['session'], $r['at'], $who['fingerprint'], $who['ip'],
                    $a['browser_name'], $this->clip((string)$a['browser_version'], 50), $a['operating_system'], $a['device_type'],
                    $who['screen'], $who['depth'], $who['tzo'], $who['lang'], $a['rendering_engine'],
                    $r['page'], $r['feature'], $r['activity'], $r['action'], $r['referrer'],
                    $r['value'], $r['path'], $r['data'], $who['profile']
                );
            }
            $sql = 'INSERT IGNORE INTO visitor_tracking (
                    event_id, session_id, visit_timestamp, device_fingerprint, fk_visitor_ip,
                    browser_name, browser_version, operating_system, device_type,
                    screen_resolution, color_depth, timezone_offset, language, rendering_engine,
                    page_tag, feature_tag, activity_tag, action_tag, referrer_url,
                    event_value, page_path, event_data, fk_profile_id
                ) VALUES ' . implode(', ', $values);
            $stored += $this->run($sql, $types, $params);
        }
        return $stored;
    }

    private function insertMessages(array $rows, array $who): int
    {
        if (!$rows) return 0;
        $a = $who['agent'];

        // One row per chat: when it began and last moved, and its title.
        $chats = array();
        foreach ($rows as $r) {
            $c = $chats[$r['chat']] ?? array('first' => $r['at'], 'last' => $r['at'], 'title' => '', 'session' => $r['session']);
            $c['first'] = min($c['first'], $r['at']);
            $c['last'] = max($c['last'], $r['at']);
            if ($c['title'] === '' && $r['title'] !== '') $c['title'] = $r['title'];
            if ($c['title'] === '' && $r['role'] === 'user') $c['title'] = $this->clip(trim(preg_replace('/\s+/u', ' ', $r['text'])), 60);
            if ($c['session'] === null) $c['session'] = $r['session'];
            $chats[$r['chat']] = $c;
        }
        $values = array();
        $types = '';
        $params = array();
        foreach ($chats as $id => $c) {
            $values[] = '(?, ?, ?, ?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?), FROM_UNIXTIME(?))';
            $types .= 'sssssssssdd';
            array_push($params, $id, $who['profile'], $who['fingerprint'], $c['session'], $who['ip'], $c['title'], $a['device_type'], $a['browser_name'], $a['operating_system'], $c['first'], $c['last']);
        }
        $this->run(
            'INSERT INTO syncbot_chats (chat_id, fk_profile_id, device_fingerprint, session_id, fk_visitor_ip, title, device_type, browser_name, operating_system, started, last_at)
             VALUES ' . implode(', ', $values) . '
             ON DUPLICATE KEY UPDATE
               started = LEAST(started, VALUES(started)),
               last_at = GREATEST(last_at, VALUES(last_at)),
               title = IF(title = \'\', VALUES(title), title)',
            $types,
            $params
        );

        // A chat belongs to the device that began it: nobody can add to another's.
        $ids = array_keys($chats);
        $owned = array();
        $marks = implode(', ', array_fill(0, count($ids), '?'));
        $stmt = $this->prepare("SELECT chat_id FROM syncbot_chats WHERE chat_id IN ($marks) AND device_fingerprint = ? AND fk_profile_id = ?");
        $bind = array_merge($ids, array($who['fingerprint'], $who['profile']));
        $stmt->bind_param(str_repeat('s', count($bind)), ...$bind);
        $stmt->execute();
        foreach ($stmt->get_result()->fetch_all(MYSQLI_NUM) as $row) {
            $owned[$row[0]] = true;
        }
        $stmt->close();

        $stored = 0;
        $rows = array_values(array_filter($rows, function ($r) use ($owned) {
            return isset($owned[$r['chat']]);
        }));
        foreach (array_chunk($rows, self::ROWS_PER_INSERT) as $chunk) {
            $values = array();
            $types = '';
            $params = array();
            foreach ($chunk as $r) {
                $values[] = '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?))';
                $types .= 'sssssssissd';
                array_push($params, $r['id'], $r['chat'], $who['profile'], $r['role'], $r['text'], $r['kind'], $r['model'], $r['web'], $r['outcome'], $r['meta'], $r['at']);
            }
            $stored += $this->run(
                'INSERT IGNORE INTO syncbot_messages (message_id, chat_id, fk_profile_id, role, body, ask_kind, model, web, outcome, meta, created)
                 VALUES ' . implode(', ', $values),
                $types,
                $params
            );
        }
        return $stored;
    }

    /* ------------------------------------------------------------- helpers */

    private function prepare(string $sql): mysqli_stmt
    {
        $stmt = $this->db->prepare($sql);
        if (!$stmt) {
            throw new RuntimeException('Prepare failed: ' . $this->db->error);
        }
        return $stmt;
    }

    /** Runs a write and returns the rows it changed. */
    private function run(string $sql, string $types, array $params): int
    {
        $stmt = $this->prepare($sql);
        if ($types !== '') {
            $stmt->bind_param($types, ...$params);
        }
        if (!$stmt->execute()) {
            $error = $stmt->error;
            $stmt->close();
            throw new RuntimeException('Write failed: ' . $error);
        }
        $changed = $stmt->affected_rows;
        $stmt->close();
        return max(0, $changed);
    }

    private function screen($value): string
    {
        return is_string($value) && preg_match('/^\d{1,5}x\d{1,5}$/', $value) ? $value : 'N/A';
    }

    private function clip(string $text, int $length): string
    {
        // Whole characters only: a cut through a multibyte character would be refused by utf8mb4.
        if (!mb_check_encoding($text, 'UTF-8')) {
            $text = mb_convert_encoding($text, 'UTF-8', 'UTF-8');
        }
        return mb_strlen($text, 'UTF-8') > $length ? mb_substr($text, 0, $length, 'UTF-8') : $text;
    }
}
