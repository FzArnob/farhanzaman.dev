<?php

/**
 * Everything the Insights dashboard shows, read from visitor_tracking,
 * visitor_locations and direct_messages. One method per question; every
 * query is bound to the profile and a date window.
 *
 * Tag vocabulary (written by the site, see frontend/src/site/track.ts):
 *   page      HOME, WORK, CASE_STUDY, ABOUT, HOBBIES, SYNCBOT, NOT_FOUND
 *   feature   SECTION, NAV, CTA, PROJECT, PROJECT_LINK, AGENT, CONTACT_FORM, SOCIAL,
 *             RESUME, ART_ITEM, GAMING_VIDEO, SCROLL_DEPTH, SESSION, FILTER, THEME, FULL_PAGE
 *   activity  PAGE_VIEW, VIEW, CLICK, SUBMIT, ASK, SCROLL, LEAVE
 * Rows from the previous site (1.07 tags) are counted where they fit.
 */
class Insights
{
    /** @var mysqli */
    private $db;
    private $profile;
    private $from;
    private $to;
    private $prevFrom;
    private $days;

    public function __construct(mysqli $db, string $profile, int $days)
    {
        $this->db = $db;
        $this->profile = $profile;
        $days = max(1, min(365, $days));
        $this->days = $days;
        // Rows are stamped by MySQL's clock, so the window is measured on that clock too.
        $clock = $db->query('SELECT UNIX_TIMESTAMP(NOW()) AS t, NOW() AS n');
        $row = $clock ? $clock->fetch_assoc() : null;
        $now = $row ? strtotime($row['n']) : time();
        $this->to = date('Y-m-d H:i:s', $now);
        $this->from = date('Y-m-d 00:00:00', $now - ($days - 1) * 86400);
        $this->prevFrom = date('Y-m-d 00:00:00', strtotime($this->from) - $days * 86400);
    }

    /** All of it, as one payload for the page. */
    public function all(): array
    {
        return array(
            'range' => array('from' => $this->from, 'to' => $this->to),
            'kpis' => $this->kpis(),
            'daily' => $this->daily(),
            'pages' => $this->countBy('page_tag', "activity_tag = 'PAGE_VIEW'", 12),
            'projects' => $this->projects(),
            'sections' => $this->sections(),
            'scroll' => $this->scrollDepth(),
            'time' => $this->timeOnPage(),
            'agent' => $this->agent(),
            'themes' => $this->themes(),
            'ctas' => $this->countBy('action_tag', "feature_tag IN ('CTA', 'NAV') AND activity_tag = 'CLICK'", 10),
            'countries' => $this->locations('country_name', 10),
            'cities' => $this->locations('city_name', 10),
            'devices' => $this->countBy('device_type', '1', 6, true),
            'browsers' => $this->countBy('browser_name', '1', 6, true),
            'systems' => $this->countBy('operating_system', '1', 6, true),
            'referrers' => $this->referrers(),
            'recent' => $this->recent(),
        );
    }

    /* ------------------------------------------------------------ helpers */

    private function rows(string $sql, string $types = '', array $params = array()): array
    {
        $stmt = $this->db->prepare($sql);
        if (!$stmt) {
            return array();
        }
        if ($types !== '') {
            $stmt->bind_param($types, ...$params);
        }
        $stmt->execute();
        $result = $stmt->get_result();
        $out = $result ? $result->fetch_all(MYSQLI_ASSOC) : array();
        $stmt->close();
        return $out;
    }

    private function one(string $sql, string $types, array $params): int
    {
        $rows = $this->rows($sql, $types, $params);
        return $rows ? (int)array_values($rows[0])[0] : 0;
    }

    /** "WHERE profile AND window" for the current window. */
    private function scope(string $alias = ''): string
    {
        $p = $alias ? $alias . '.' : '';
        return "{$p}fk_profile_id = ? AND {$p}visit_timestamp BETWEEN ? AND ?";
    }

    private function args(): array
    {
        return array($this->profile, $this->from, $this->to);
    }

    /** @return array{0:int,1:int} current and previous window */
    private function pair(string $where): array
    {
        $sql = "SELECT COUNT(*) FROM visitor_tracking WHERE fk_profile_id = ? AND visit_timestamp BETWEEN ? AND ? AND ($where)";
        return array(
            $this->one($sql, 'sss', array($this->profile, $this->from, $this->to)),
            $this->one($sql, 'sss', array($this->profile, $this->prevFrom, $this->from)),
        );
    }

    private function countBy(string $column, string $where, int $limit, bool $visitors = false): array
    {
        $measure = $visitors ? 'COUNT(DISTINCT device_fingerprint)' : 'COUNT(*)';
        $sql = "SELECT COALESCE(NULLIF($column, ''), 'Unknown') AS label, $measure AS value
                FROM visitor_tracking WHERE {$this->scope()} AND ($where)
                GROUP BY label ORDER BY value DESC LIMIT $limit";
        return $this->rows($sql, 'sss', $this->args());
    }

    /* ------------------------------------------------------------ metrics */

    private function kpis(): array
    {
        $visitors = 'SELECT COUNT(DISTINCT device_fingerprint) FROM visitor_tracking WHERE fk_profile_id = ? AND visit_timestamp BETWEEN ? AND ?';
        $messages = 'SELECT COUNT(*) FROM direct_messages WHERE fk_profile_id = ? AND created BETWEEN ? AND ? AND delete_flag = 0';
        $views = $this->pair("activity_tag = 'PAGE_VIEW'");
        $vis = array(
            $this->one($visitors, 'sss', array($this->profile, $this->from, $this->to)),
            $this->one($visitors, 'sss', array($this->profile, $this->prevFrom, $this->from)),
        );
        return array(
            'visitors' => $vis,
            'views' => $views,
            'questions' => $this->pair("(feature_tag = 'AGENT' AND activity_tag = 'ASK') OR action_tag = 'SYNCBOT_QUESTION'"),
            'messages' => array(
                $this->one($messages, 'sss', array($this->profile, $this->from, $this->to)),
                $this->one($messages, 'sss', array($this->profile, $this->prevFrom, $this->from)),
            ),
            'depth' => array(
                $vis[0] ? round($views[0] / $vis[0], 1) : 0,
                $vis[1] ? round($views[1] / $vis[1], 1) : 0,
            ),
        );
    }

    private function daily(): array
    {
        if ($this->days === 1) {
            return $this->hourly();
        }
        $rows = $this->rows(
            "SELECT DATE(visit_timestamp) AS day,
                    COUNT(DISTINCT device_fingerprint) AS visitors,
                    SUM(activity_tag = 'PAGE_VIEW') AS views
             FROM visitor_tracking WHERE {$this->scope()}
             GROUP BY day ORDER BY day",
            'sss',
            $this->args()
        );
        // Every day in the window, zeros included: a gap is information.
        $byDay = array();
        foreach ($rows as $row) {
            $byDay[$row['day']] = $row;
        }
        $out = array();
        for ($t = strtotime($this->from); $t <= strtotime($this->to); $t += 86400) {
            $day = date('Y-m-d', $t);
            $out[] = array(
                'day' => $day,
                'visitors' => isset($byDay[$day]) ? (int)$byDay[$day]['visitors'] : 0,
                'views' => isset($byDay[$day]) ? (int)$byDay[$day]['views'] : 0,
            );
        }
        return $out;
    }

    /** Today, hour by hour. */
    private function hourly(): array
    {
        $rows = $this->rows(
            "SELECT HOUR(visit_timestamp) AS h, COUNT(DISTINCT device_fingerprint) AS visitors,
                    SUM(activity_tag = 'PAGE_VIEW') AS views
             FROM visitor_tracking WHERE {$this->scope()}
             GROUP BY h ORDER BY h",
            'sss',
            $this->args()
        );
        $byHour = array_column($rows, null, 'h');
        $last = (int)date('G', strtotime($this->to));
        $out = array();
        for ($h = 0; $h <= $last; $h++) {
            $out[] = array(
                'day' => date('Y-m-d', strtotime($this->from)) . sprintf(' %02d:00', $h),
                'visitors' => isset($byHour[$h]) ? (int)$byHour[$h]['visitors'] : 0,
                'views' => isset($byHour[$h]) ? (int)$byHour[$h]['views'] : 0,
            );
        }
        return $out;
    }

    /** Case-study views, by project slug. */
    private function projects(): array
    {
        return $this->rows(
            "SELECT action_tag AS label, COUNT(*) AS value FROM visitor_tracking
             WHERE {$this->scope()} AND page_tag = 'CASE_STUDY' AND activity_tag = 'PAGE_VIEW'
             GROUP BY label ORDER BY value DESC LIMIT 12",
            'sss',
            $this->args()
        );
    }

    /** How far down the home story visitors get, as a share of home visits. */
    private function sections(): array
    {
        $order = array('HERO', 'THESIS', 'FOCUS', 'LAYERS', 'WORK', 'LOOP', 'CAREER', 'BEYOND', 'ASK', 'CONTACT');
        $homes = $this->one(
            "SELECT COUNT(*) FROM visitor_tracking WHERE {$this->scope()} AND page_tag = 'HOME' AND activity_tag = 'PAGE_VIEW'",
            'sss',
            $this->args()
        );
        $rows = $this->rows(
            "SELECT action_tag AS label, COUNT(*) AS value FROM visitor_tracking
             WHERE {$this->scope()} AND page_tag = 'HOME' AND feature_tag = 'SECTION' AND activity_tag = 'VIEW'
             GROUP BY label",
            'sss',
            $this->args()
        );
        $map = array_column($rows, 'value', 'label');
        $out = array();
        foreach ($order as $id) {
            $count = (int)($map[$id] ?? 0);
            $out[] = array('label' => $id, 'value' => $count, 'share' => $homes ? round(100 * $count / $homes) : 0);
        }
        return array('visits' => $homes, 'steps' => $out);
    }

    private function scrollDepth(): array
    {
        $rows = $this->rows(
            "SELECT action_tag AS label, COUNT(*) AS value FROM visitor_tracking
             WHERE {$this->scope()} AND feature_tag = 'SCROLL_DEPTH'
             GROUP BY label",
            'sss',
            $this->args()
        );
        $map = array_column($rows, 'value', 'label');
        $out = array();
        foreach (array('25', '50', '75', '100') as $mark) {
            $out[] = array('label' => $mark . '%', 'value' => (int)($map[$mark] ?? 0));
        }
        return $out;
    }

    private function timeOnPage(): array
    {
        $rows = $this->rows(
            "SELECT action_tag AS label, COUNT(*) AS value FROM visitor_tracking
             WHERE {$this->scope()} AND feature_tag = 'SESSION' AND activity_tag = 'LEAVE'
             GROUP BY label",
            'sss',
            $this->args()
        );
        $map = array_column($rows, 'value', 'label');
        $out = array();
        foreach (array('<10s', '10-30s', '30-60s', '1-3m', '3m+') as $bucket) {
            $out[] = array('label' => $bucket, 'value' => (int)($map[$bucket] ?? 0));
        }
        return $out;
    }

    private function agent(): array
    {
        $asks = $this->rows(
            "SELECT action_tag FROM visitor_tracking
             WHERE {$this->scope()} AND feature_tag = 'AGENT' AND activity_tag = 'ASK'
             ORDER BY visit_timestamp DESC LIMIT 400",
            'sss',
            $this->args()
        );
        $kinds = array('ASK' => 0, 'WEB' => 0, 'FOLLOWUP' => 0);
        $questions = array();
        foreach ($asks as $row) {
            $parts = explode(':', $row['action_tag'], 2);
            $kind = isset($kinds[$parts[0]]) ? $parts[0] : 'ASK';
            $kinds[$kind]++;
            $text = trim(isset($parts[1]) ? $parts[1] : $row['action_tag']);
            $key = mb_strtolower($text);
            if (!isset($questions[$key])) {
                $questions[$key] = array('label' => $text, 'value' => 0, 'kind' => $kind);
            }
            $questions[$key]['value']++;
        }
        usort($questions, function ($a, $b) {
            return $b['value'] - $a['value'];
        });

        $clicks = $this->rows(
            "SELECT action_tag AS label, COUNT(*) AS value FROM visitor_tracking
             WHERE {$this->scope()} AND feature_tag = 'AGENT' AND activity_tag = 'CLICK'
             GROUP BY label ORDER BY value DESC",
            'sss',
            $this->args()
        );
        $models = array();
        $actions = array();
        foreach ($clicks as $row) {
            if (strpos($row['label'], 'MODEL:') === 0) {
                $models[] = array('label' => substr($row['label'], 6), 'value' => (int)$row['value']);
            } elseif (strpos($row['label'], 'ASK_PROJECT:') !== 0) {
                $actions[] = array('label' => $row['label'], 'value' => (int)$row['value']);
            }
        }
        return array(
            'kinds' => $kinds,
            'questions' => array_slice($questions, 0, 15),
            'models' => $models,
            'actions' => array_slice($actions, 0, 8),
        );
    }

    /** Which look visitors switched to. */
    private function themes(): array
    {
        $rows = $this->rows(
            "SELECT SUBSTRING_INDEX(action_tag, '>', -1) AS label, COUNT(*) AS value FROM visitor_tracking
             WHERE {$this->scope()} AND feature_tag = 'THEME'
             GROUP BY label",
            'sss',
            $this->args()
        );
        $map = array_column($rows, 'value', 'label');
        $out = array();
        foreach (array('DARK', 'CLASSIC', 'RETRO') as $theme) {
            $out[] = array('label' => ucfirst(strtolower($theme)), 'value' => (int)($map[$theme] ?? 0));
        }
        return $out;
    }

    private function locations(string $column, int $limit): array
    {
        return $this->rows(
            "SELECT COALESCE(NULLIF(l.$column, ''), 'Unknown') AS label, COUNT(DISTINCT t.device_fingerprint) AS value
             FROM visitor_tracking t LEFT JOIN visitor_locations l ON l.visitor_ip = t.fk_visitor_ip
             WHERE {$this->scope('t')}
             GROUP BY label ORDER BY value DESC LIMIT $limit",
            'sss',
            $this->args()
        );
    }

    /** Where visitors came from, by host; the site's own pages and "direct" are grouped. */
    private function referrers(): array
    {
        $rows = $this->rows(
            "SELECT referrer_url, COUNT(DISTINCT device_fingerprint) AS value FROM visitor_tracking
             WHERE {$this->scope()} AND activity_tag = 'PAGE_VIEW'
             GROUP BY referrer_url",
            'sss',
            $this->args()
        );
        $hosts = array();
        foreach ($rows as $row) {
            $url = (string)$row['referrer_url'];
            $host = parse_url($url, PHP_URL_HOST);
            if (!$host || $url === 'direct' || $url === 'N/A') {
                $host = 'Direct';
            } elseif (preg_match('/(localhost|is-best\.net|farhanzaman\.dev)$/', $host)) {
                $host = 'This site';
            } else {
                $host = preg_replace('/^www\./', '', $host);
            }
            $hosts[$host] = ($hosts[$host] ?? 0) + (int)$row['value'];
        }
        arsort($hosts);
        $out = array();
        foreach (array_slice($hosts, 0, 8, true) as $label => $value) {
            $out[] = array('label' => $label, 'value' => $value);
        }
        return $out;
    }

    private function recent(): array
    {
        return $this->rows(
            "SELECT t.visit_timestamp AS at, t.page_tag AS page, t.feature_tag AS feature, t.activity_tag AS activity,
                    t.action_tag AS action, t.device_type AS device, t.browser_name AS browser,
                    COALESCE(l.country_name, '') AS country, RIGHT(t.device_fingerprint, 6) AS visitor
             FROM visitor_tracking t LEFT JOIN visitor_locations l ON l.visitor_ip = t.fk_visitor_ip
             WHERE {$this->scope('t')}
             ORDER BY t.visit_timestamp DESC, t.tracking_id DESC LIMIT 60",
            'sss',
            $this->args()
        );
    }

    /* ----------------------------------------------------------- messages */

    public static function messages(mysqli $db, string $profile, int $limit = 200): array
    {
        $stmt = $db->prepare(
            'SELECT message_id AS id, name, email, subject, message, created FROM direct_messages
             WHERE fk_profile_id = ? AND delete_flag = 0 ORDER BY created DESC LIMIT ?'
        );
        if (!$stmt) {
            return array();
        }
        $stmt->bind_param('si', $profile, $limit);
        $stmt->execute();
        $rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
        $stmt->close();
        return $rows;
    }

    public static function archiveMessage(mysqli $db, string $profile, int $id): void
    {
        $stmt = $db->prepare('UPDATE direct_messages SET delete_flag = 1 WHERE message_id = ? AND fk_profile_id = ?');
        if ($stmt) {
            $stmt->bind_param('is', $id, $profile);
            $stmt->execute();
            $stmt->close();
        }
    }
}
