<?php

/**
 * SyncBot conversations for the admin: the list, one chat in full, and one
 * visit's timeline. Lists are paged by (last_at, chat_id), so the hundredth
 * page costs what the first does.
 */
class Conversations
{
    const PAGE = 40;

    /** @var mysqli */
    private $db;
    private $profile;

    public function __construct(mysqli $db, string $profile)
    {
        $this->db = $db;
        $this->profile = $profile;
    }

    /**
     * @param int    $days   0 for all time
     * @param string $filter all | web | error | returning
     * @param string $before cursor from the previous page: "<last_at>|<chat_id>"
     * @return array{chats:array, next:?string}
     */
    public function list(int $days, string $query, string $filter, string $before): array
    {
        $where = array('c.fk_profile_id = ?');
        $types = 's';
        $params = array($this->profile);
        if ($days > 0) {
            $where[] = 'c.last_at >= CURDATE() - INTERVAL ? DAY';
            $types .= 'i';
            $params[] = $days - 1;
        }
        if ($before !== '' && preg_match('/^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?)\|([A-Za-z0-9_-]{1,24})$/', $before, $m)) {
            $where[] = '(c.last_at < ? OR (c.last_at = ? AND c.chat_id < ?))';
            $types .= 'sss';
            array_push($params, $m[1], $m[1], $m[2]);
        }
        if ($filter === 'web') {
            $where[] = 'EXISTS (SELECT 1 FROM syncbot_messages w WHERE w.chat_id = c.chat_id AND w.web = 1)';
        } elseif ($filter === 'error') {
            $where[] = "EXISTS (SELECT 1 FROM syncbot_messages w WHERE w.chat_id = c.chat_id AND w.outcome = 'error')";
        } elseif ($filter === 'returning') {
            $where[] = 'EXISTS (SELECT 1 FROM stats_visitor_days v WHERE v.fk_profile_id = c.fk_profile_id AND v.device_fingerprint = c.device_fingerprint AND v.day < DATE(c.started))';
        }
        $query = trim($query);
        if ($query !== '') {
            $like = '%' . addcslashes(mb_substr($query, 0, 100), '%_\\') . '%';
            $where[] = '(c.title LIKE ? OR EXISTS (SELECT 1 FROM syncbot_messages q WHERE q.chat_id = c.chat_id AND q.body LIKE ?))';
            $types .= 'ss';
            array_push($params, $like, $like);
        }
        $types .= 'i';
        $params[] = self::PAGE + 1;

        $chats = $this->rows(
            'SELECT c.chat_id, c.title, c.device_fingerprint, c.session_id, c.device_type, c.browser_name,
                    c.started, c.last_at, COALESCE(l.country_name, \'\') AS country,
                    EXISTS (SELECT 1 FROM stats_visitor_days v WHERE v.fk_profile_id = c.fk_profile_id
                            AND v.device_fingerprint = c.device_fingerprint AND v.day < DATE(c.started)) AS returning_visitor
             FROM syncbot_chats c LEFT JOIN visitor_locations l ON l.visitor_ip = c.fk_visitor_ip
             WHERE ' . implode(' AND ', $where) . '
             ORDER BY c.last_at DESC, c.chat_id DESC LIMIT ?',
            $types,
            $params
        );
        $next = null;
        if (count($chats) > self::PAGE) {
            array_pop($chats);
            $last = end($chats);
            $next = $last['last_at'] . '|' . $last['chat_id'];
        }
        if (!$chats) {
            return array('chats' => array(), 'next' => null);
        }

        // Counts for the listed chats only.
        $ids = array_column($chats, 'chat_id');
        $marks = implode(', ', array_fill(0, count($ids), '?'));
        $counts = array();
        foreach ($this->rows(
            "SELECT chat_id, COUNT(*) AS messages, SUM(role = 'user') AS questions, MAX(outcome = 'error') AS error, MAX(web) AS web,
                    SUBSTRING_INDEX(GROUP_CONCAT(model ORDER BY created DESC SEPARATOR '\n'), '\n', 1) AS model
             FROM syncbot_messages WHERE chat_id IN ($marks) GROUP BY chat_id",
            str_repeat('s', count($ids)),
            $ids
        ) as $row) {
            $counts[$row['chat_id']] = $row;
        }
        $channels = $this->channels(array_filter(array_column($chats, 'session_id')));
        foreach ($chats as &$chat) {
            $c = $counts[$chat['chat_id']] ?? array();
            $chat['messages'] = (int)($c['messages'] ?? 0);
            $chat['questions'] = (int)($c['questions'] ?? 0);
            $chat['error'] = (int)($c['error'] ?? 0) === 1;
            $chat['web'] = (int)($c['web'] ?? 0) === 1;
            $chat['model'] = $c['model'] ?? null;
            $chat['channel'] = $chat['session_id'] ? ($channels[$chat['session_id']] ?? null) : null;
            $chat['returning'] = (int)$chat['returning_visitor'] === 1;
        }
        return array('chats' => $chats, 'next' => $next);
    }

    /** One chat and all its messages, oldest first; null when there is no such chat. */
    public function chat(string $id): ?array
    {
        if (!preg_match('/^[A-Za-z0-9_-]{1,24}$/', $id)) return null;
        $chat = $this->rows(
            'SELECT c.*, COALESCE(l.country_name, \'\') AS country, COALESCE(l.city_name, \'\') AS city,
                    EXISTS (SELECT 1 FROM stats_visitor_days v WHERE v.fk_profile_id = c.fk_profile_id
                            AND v.device_fingerprint = c.device_fingerprint AND v.day < DATE(c.started)) AS returning_visitor
             FROM syncbot_chats c LEFT JOIN visitor_locations l ON l.visitor_ip = c.fk_visitor_ip
             WHERE c.chat_id = ? AND c.fk_profile_id = ?',
            'ss',
            array($id, $this->profile)
        );
        if (!$chat) return null;
        $chat = $chat[0];
        $chat['channel'] = $chat['session_id'] ? ($this->channels(array($chat['session_id']))[$chat['session_id']] ?? null) : null;
        $chat['messages'] = $this->rows(
            'SELECT message_id, role, body, ask_kind, model, web, outcome, meta, created, UNIX_TIMESTAMP(created) AS at FROM syncbot_messages
             WHERE chat_id = ? AND fk_profile_id = ? ORDER BY created, message_id',
            'ss',
            array($id, $this->profile)
        );
        foreach ($chat['messages'] as &$message) {
            $message['meta'] = $message['meta'] ? (json_decode($message['meta'], true) ?: array()) : array();
        }
        return $chat;
    }

    /**
     * One visit: its summary row (when summarised), every action in order, and
     * its chats. $key is a stats_sessions key: "s:<session id>" or, for rows
     * from before 1.10, "f:<fingerprint>@<unix start>".
     */
    public function session(string $key): ?array
    {
        $summary = $this->rows(
            'SELECT * , UNIX_TIMESTAMP(started) AS started_unix FROM stats_sessions WHERE fk_profile_id = ? AND session_key = ? LIMIT 1',
            'ss',
            array($this->profile, $key)
        );
        $summary = $summary ? $summary[0] : null;
        $columns = 'UNIX_TIMESTAMP(t.visit_timestamp) AS at, t.page_tag, t.feature_tag, t.activity_tag, t.action_tag, t.page_path, t.event_value,
                    t.device_type, t.browser_name, t.operating_system, t.screen_resolution, t.language, t.referrer_url, t.device_fingerprint,
                    COALESCE(l.country_name, \'\') AS country, COALESCE(l.city_name, \'\') AS city';
        $events = array();
        $chats = array();
        if (preg_match('/^s:([A-Za-z0-9_-]{8,24})$/', $key, $m)) {
            $events = $this->rows(
                "SELECT $columns FROM visitor_tracking t LEFT JOIN visitor_locations l ON l.visitor_ip = t.fk_visitor_ip
                 WHERE t.session_id = ? AND t.fk_profile_id = ? ORDER BY t.visit_timestamp, t.tracking_id LIMIT 1000",
                'ss',
                array($m[1], $this->profile)
            );
            $chats = $this->rows(
                'SELECT chat_id, title, started FROM syncbot_chats WHERE session_id = ? AND fk_profile_id = ? ORDER BY started',
                'ss',
                array($m[1], $this->profile)
            );
        } elseif ($summary && preg_match('/^f:(.+)@(\d+)$/', $key, $m)) {
            $start = (int)$m[2];
            $end = $start + max(60, (int)$summary['seconds']) + Rollup::SESSION_GAP;
            $events = $this->rows(
                "SELECT $columns FROM visitor_tracking t LEFT JOIN visitor_locations l ON l.visitor_ip = t.fk_visitor_ip
                 WHERE t.device_fingerprint = ? AND t.fk_profile_id = ? AND t.visit_timestamp >= FROM_UNIXTIME(?) AND t.visit_timestamp <= FROM_UNIXTIME(?)
                 ORDER BY t.visit_timestamp, t.tracking_id LIMIT 1000",
                'ssii',
                array($m[1], $this->profile, $start, $end)
            );
        }
        if (!$summary && !$events) return null;
        return array('key' => $key, 'summary' => $summary, 'events' => $events, 'chats' => $chats);
    }

    /** Conversations begun in the last $days days: the sidebar's count. */
    public function recentCount(int $days): int
    {
        $rows = $this->rows(
            'SELECT COUNT(*) AS n FROM syncbot_chats WHERE fk_profile_id = ? AND started >= CURDATE() - INTERVAL ? DAY',
            'si',
            array($this->profile, $days - 1)
        );
        return (int)$rows[0]['n'];
    }

    /** session id => channel, for visits already summarised. */
    private function channels(array $sessionIds): array
    {
        if (!$sessionIds) return array();
        $keys = array_values(array_map(function ($id) {
            return 's:' . $id;
        }, array_unique($sessionIds)));
        $marks = implode(', ', array_fill(0, count($keys), '?'));
        $out = array();
        foreach ($this->rows(
            "SELECT session_key, channel FROM stats_sessions WHERE fk_profile_id = ? AND session_key IN ($marks)",
            str_repeat('s', count($keys) + 1),
            array_merge(array($this->profile), $keys)
        ) as $row) {
            $out[substr($row['session_key'], 2)] = $row['channel'];
        }
        return $out;
    }

    private function rows(string $sql, string $types = '', array $params = array()): array
    {
        $stmt = $this->db->prepare($sql);
        if (!$stmt) throw new RuntimeException('Prepare failed: ' . $this->db->error);
        if ($types !== '') $stmt->bind_param($types, ...$params);
        if (!$stmt->execute()) throw new RuntimeException('Query failed: ' . $stmt->error);
        $result = $stmt->get_result();
        $rows = $result ? $result->fetch_all(MYSQLI_ASSOC) : array();
        $stmt->close();
        return $rows;
    }
}
