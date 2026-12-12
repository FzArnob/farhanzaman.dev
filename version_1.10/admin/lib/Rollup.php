<?php

/**
 * Builds the admin's daily summaries (stats_state, stats_pending, stats_daily,
 * stats_visitor_days, stats_sessions) from the raw tables, so every chart and
 * table in the admin reads small summary tables instead of the raw events.
 *
 * Always up to date when the admin is opened:
 *   - the first run summarises every day from the first event to today;
 *   - after that, each visit looks for raw rows newer than the last one it
 *     summarised (stats_state.seen_id, the auto-increment id: one primary-key
 *     lookup) and for new SyncBot or contact messages. Only the days those rows
 *     belong to are rebuilt (and the day before, when a row is in the first
 *     hours of a day, since a visit belongs to the day it began). That takes
 *     in late arrivals too: a crashed tab's events, sent days later, land on
 *     their own day and that day is summarised again.
 *
 * Staying inside a host's 30 second limit, however much data there is:
 *   - the work is done in steps, planned from row counts. Before a day is
 *     built its rows are counted (on the index); a day with more than
 *     STEP_ROWS rows is split into parts by visitor (CRC32 of the device id),
 *     so every visit and every visitor falls in exactly one part, and the
 *     day's totals add up across parts. The index (fk_profile_id,
 *     visit_timestamp, device_fingerprint) lets a part pick its rows from the
 *     index, without reading the rest of the day;
 *   - a request starts a step only while the step's predicted time (its rows
 *     times the speed measured so far in this request) fits in its budget, and
 *     no step is more than STEP_ROWS rows; where the work stopped is kept in
 *     stats_state and stats_pending, so the next request carries on;
 *   - new rows are scanned for their days in id ranges of SCAN_ROWS;
 *   - emptying the summaries for a rebuild is a TRUNCATE, or deletes of
 *     DELETE_CHUNK rows, also carried on by the next request if need be.
 * A page spends a few seconds at most, which covers an ordinary day's new
 * data; a larger backlog (the first run, a long absence) is built by the
 * page's script, one step after another with a progress bar and no page
 * reloads, and then the data is shown. A MySQL named lock keeps two admin
 * tabs from building at once. Raising VERSION rebuilds everything, for when
 * what is summarised changes.
 *
 * Days are the database's days (CURDATE()), like every timestamp it stores.
 */
class Rollup
{
    const VERSION = 5;
    /** The most a request spends building; a page load uses less (see admin/index.php). */
    const TIME_BUDGET = 8.0;
    /** The most raw rows one step reads: a busier day is split into parts, by visitor. */
    const STEP_ROWS = 10000;
    /** Assumed seconds per row until this request has measured its own: deliberately slow. */
    const SECONDS_PER_ROW = 0.0005;
    /** New rows looked through per query when finding which days they touch. */
    const SCAN_ROWS = 100000;
    /** Rows per DELETE when summaries are emptied without TRUNCATE. */
    const DELETE_CHUNK = 20000;
    /** Rows from before 1.10 have no session id: a 30 minute gap starts a new visit. */
    const SESSION_GAP = 1800;
    /** A visit that crosses midnight belongs to the day it began: look this far either side. */
    const LOOK_AROUND = 21600;
    const MAX_PAGE_SECONDS = 1800;
    const MAX_SESSION_SECONDS = 7200;
    const MAX_PATH = 16;

    /** Every metric stats_daily holds, so a day's rows can be replaced through the primary key. */
    const METRICS = array(
        'views', 'case_view', 'section', 'read_end', 'case_end', 'time_sum', 'time_n', 'case_time_sum', 'case_time_n',
        'case_link', 'theme', 'heat', 'hour', 'hour_views', 'bot_ask', 'bot_q', 'bot_topic', 'bot_user', 'bot_answer',
        'bot_model', 'bot_web', 'bot_chat', 'contact',
        // Visits, added up per day so a year is 365 small rows, not every visit
        'sessions', 'engaged', 'engaged_sec', 'stage', 'goal', 'exit', 'host',
        'ch_sessions', 'ch_engaged', 'ch_sec', 'ch_pages', 'ch_reached',
    );

    /** @var mysqli */
    private $db;
    private $profile;
    /** slug => project name, and lower-case name => slug */
    private $names = array();
    private $slugsByName = array();
    private $topicWords = array();
    /** The site's own hosts (from site.base_url): a referrer from these is a reload or a second tab. */
    private $ownHosts = array();
    /** Seconds the database's clock is ahead of UTC. */
    private $dbOffset = 0;

    public function __construct(mysqli $db, string $profile, ?array $portfolio)
    {
        $this->db = $db;
        $this->profile = $profile;
        foreach (($portfolio['projects'] ?? array()) as $project) {
            if (!empty($project['slug'])) {
                $this->names[$project['slug']] = (string)($project['name'] ?? $project['slug']);
                $this->slugsByName[self::nameKey((string)($project['name'] ?? ''))] = $project['slug'];
            }
        }
        $siteHost = strtolower((string)parse_url((string)($portfolio['site']['base_url'] ?? ''), PHP_URL_HOST));
        if ($siteHost !== '') {
            $this->ownHosts[] = preg_replace('/^www\./', '', $siteHost);
        }
        $this->topicWords = self::topicWords(array_merge(
            array_map('mb_strtolower', array_values($this->names)),
            array_map(function ($slug) {
                return str_replace('-', ' ', $slug);
            }, array_keys($this->names))
        ));
    }

    /* ================================================================ status */

    /**
     * Brings the summaries up to date, as far as one request may: steps start
     * only while they fit in $budget seconds (at most TIME_BUDGET).
     * @return array{ready:bool, percent:int, left:int, total:int, rows_done:int, rows_total:int, busy:bool, wiping:bool, built_through:?string, today_at:?string}
     */
    public function refresh(float $budget = self::TIME_BUDGET): array
    {
        $budget = max(0.5, min(self::TIME_BUDGET, $budget));
        $started = microtime(true);
        @set_time_limit(60);
        $today = (string)$this->scalar('SELECT CURDATE()');
        $this->dbOffset = (int)$this->scalar('SELECT TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), NOW())');

        if (!$this->scalar('SELECT GET_LOCK(?, 0)', 's', array('stats:' . $this->profile))) {
            // Another admin tab is building: show what there is.
            return $this->status($this->state(), $today, true);
        }
        try {
            $state = $this->state();
            // Days depend on the clock they are cut by: a different offset (ANALYTICS_UTC_OFFSET) rebuilds too.
            $offset = intdiv($this->dbOffset, 60);
            $moved = $state['built_through'] !== null && (int)$state['utc_offset'] !== $offset;
            if ((int)$state['version'] !== self::VERSION || $moved) {
                if (!$this->wipe($started, $budget)) {
                    return $this->status($this->state(), $today, false, true);
                }
                $state = $this->state();
            }
            $rate = self::SECONDS_PER_ROW;
            $looked = false;
            while (microtime(true) - $started < $budget) {
                if ($state['building_day'] === null) {
                    $next = $state['built_through'] ? self::addDays($state['built_through'], 1) : null;
                    if ($state['built_through'] === null || $next <= $today) {
                        // Days not summarised yet, oldest first, up to today.
                        if ($state['built_through'] === null) {
                            // The first run: what is there now is what it covers; anything
                            // newer is picked up afterwards as new data.
                            $state['utc_offset'] = intdiv($this->dbOffset, 60);
                            $state['seen_id'] = (int)$this->scalar('SELECT COALESCE(MAX(tracking_id), 0) FROM visitor_tracking');
                            $state['seen_messages'] = $this->messageCount();
                            $next = $this->firstDay($today);
                        }
                        if ((int)$state['rows_total'] === 0 && self::daysBetween($next, $today) > 3) {
                            // A long run: count what it will read, once, for the progress bar.
                            $state['rows_total'] = $this->countRows($next . ' 00:00:00', self::addDays($today, 1) . ' 00:00:00');
                            $state['rows_done'] = 0;
                        }
                        $day = $next;
                        $pending = false;
                    } else {
                        // Everything was summarised once: now only what is new.
                        if (!$looked) {
                            $looked = true;
                            if (!$this->findNewData($state, $today, $started, $budget)) {
                                break; // out of time while looking; the next request goes on
                            }
                        }
                        $day = $this->scalar('SELECT MIN(day) FROM stats_pending WHERE fk_profile_id = ?', 's', array($this->profile));
                        if ($day === null) {
                            break; // up to date
                        }
                        $pending = true;
                    }
                    list($from, $to) = $this->window($day);
                    $rows = $this->countRows($from, $to, true);
                    $state['building_day'] = $day;
                    $state['building_pending'] = $pending ? 1 : 0;
                    $state['building_rows'] = $rows;
                    $state['building_parts'] = max(1, (int)ceil($rows / self::STEP_ROWS));
                    $state['building_part'] = 0;
                    $this->saveState($state);
                }

                // One step: the next part of the day. Started only if it fits what is left of the budget.
                $stepRows = (int)ceil((int)$state['building_rows'] / max(1, (int)$state['building_parts']));
                $elapsed = microtime(true) - $started;
                if ($elapsed > 0.5 && $elapsed + $stepRows * $rate > $budget) {
                    break;
                }
                $t = microtime(true);
                $this->buildDay($state['building_day'], (int)$state['building_part'], (int)$state['building_parts']);
                if ($stepRows >= 500) {
                    // This server's own speed, with a margin, for the next prediction.
                    $rate = max(0.000005, 1.5 * (microtime(true) - $t) / $stepRows);
                }
                $state['building_part'] = (int)$state['building_part'] + 1;
                if ($state['building_part'] >= (int)$state['building_parts']) {
                    $day = $state['building_day'];
                    if ((int)$state['building_pending'] === 1) {
                        $this->exec('DELETE FROM stats_pending WHERE fk_profile_id = ? AND day = ?', 'ss', array($this->profile, $day));
                    } else {
                        $state['built_through'] = $day;
                        if ((int)$state['rows_total'] > 0) {
                            // Progress counts the day's own rows (the steps also read either side of midnight).
                            list($dayStart, $dayEnd) = $this->bounds($day);
                            $state['rows_done'] = (int)$state['rows_done'] + $this->countRows($dayStart, $dayEnd, true);
                        }
                        if ($day >= $today) {
                            $state['rows_total'] = 0; // the run is over; a later one counts afresh
                            $state['rows_done'] = 0;
                        }
                    }
                    $state['building_day'] = null;
                }
                $this->saveState($state);
            }
            if ($state['building_day'] === null && $state['built_through'] !== null && $state['built_through'] >= $today
                && !$this->scalar('SELECT COUNT(*) FROM stats_pending WHERE fk_profile_id = ?', 's', array($this->profile))) {
                $state['today_built_at'] = (string)$this->scalar('SELECT NOW()');
                $this->saveState($state);
            }
        } finally {
            $this->scalar('SELECT RELEASE_LOCK(?)', 's', array('stats:' . $this->profile));
        }
        return $this->status($this->state(), $today, false);
    }

    /**
     * Marks the days that raw rows newer than seen_id belong to (and the day
     * before, for rows in a day's first hours), in id ranges of SCAN_ROWS, and
     * today if SyncBot or contact messages arrived. Returns false if the budget
     * ran out first; what was marked stays marked.
     */
    private function findNewData(array &$state, string $today, float $started, float $budget): bool
    {
        $max = (int)$this->scalar('SELECT COALESCE(MAX(tracking_id), 0) FROM visitor_tracking');
        while ((int)$state['seen_id'] < $max) {
            if (microtime(true) - $started > $budget) {
                return false;
            }
            $from = (int)$state['seen_id'];
            $to = min($max, $from + self::SCAN_ROWS);
            $this->exec(
                'INSERT IGNORE INTO stats_pending (fk_profile_id, day)
                 SELECT ?, d FROM (
                     SELECT DISTINCT DATE(visit_timestamp) AS d FROM visitor_tracking WHERE tracking_id > ? AND tracking_id <= ? AND fk_profile_id = ?
                     UNION
                     SELECT DISTINCT DATE(visit_timestamp - INTERVAL ' . self::LOOK_AROUND . ' SECOND) FROM visitor_tracking WHERE tracking_id > ? AND tracking_id <= ? AND fk_profile_id = ?
                 ) new_days',
                'siisiis',
                array($this->profile, $from, $to, $this->profile, $from, $to, $this->profile)
            );
            $state['seen_id'] = $to;
            $this->saveState($state);
        }
        $messages = $this->messageCount();
        if ($messages !== (int)$state['seen_messages']) {
            // Messages almost always come with events of their day; this covers the rest.
            $this->exec('INSERT IGNORE INTO stats_pending (fk_profile_id, day) VALUES (?, ?)', 'ss', array($this->profile, $today));
            $state['seen_messages'] = $messages;
            $this->saveState($state);
        }
        return true;
    }

    /** SyncBot messages and contact messages there are: a change means new ones. */
    private function messageCount(): int
    {
        return (int)$this->scalar(
            'SELECT (SELECT COUNT(*) FROM syncbot_messages WHERE fk_profile_id = ?) + (SELECT COUNT(*) FROM direct_messages WHERE fk_profile_id = ?)',
            'ss',
            array($this->profile, $this->profile)
        );
    }

    private function status(array $state, string $today, bool $busy, bool $wiping = false): array
    {
        $first = $this->firstDay($today);
        $total = max(1, self::daysBetween($first, $today) + 1);
        $pending = (int)$this->scalar('SELECT COUNT(*) FROM stats_pending WHERE fk_profile_id = ?', 's', array($this->profile));
        $unbuilt = $state['built_through'] ? max(0, self::daysBetween($state['built_through'], $today)) : $total;
        $left = $wiping ? $total : $unbuilt + $pending;
        $newRows = $state['built_through'] !== null && (int)$this->scalar('SELECT COALESCE(MAX(tracking_id), 0) FROM visitor_tracking') > (int)$state['seen_id'];
        $rowsTotal = (int)$state['rows_total'];
        $rowsDone = min((int)$state['rows_done'], $rowsTotal);
        $percent = $wiping ? 0 : ($rowsTotal ? (int)floor(100 * $rowsDone / $rowsTotal) : (int)floor(100 * ($total - min($total, $left)) / $total));
        return array(
            'ready' => !$wiping && $left === 0 && !$newRows,
            'percent' => $percent,
            'left' => $left,
            'total' => $total,
            'rows_done' => $rowsDone,
            'rows_total' => $rowsTotal,
            'busy' => $busy,
            'wiping' => $wiping,
            'built_through' => $state['built_through'],
            'today_at' => $state['today_built_at'],
        );
    }

    private function state(): array
    {
        $this->exec('INSERT IGNORE INTO stats_state (fk_profile_id, version) VALUES (?, ?)', 'si', array($this->profile, self::VERSION));
        return $this->rows(
            'SELECT built_through, today_built_at, version, utc_offset, seen_id, seen_messages, building_day, building_part, building_parts,
                    building_pending, building_rows, rows_total, rows_done
             FROM stats_state WHERE fk_profile_id = ?',
            's',
            array($this->profile)
        )[0];
    }

    private function saveState(array $s): void
    {
        $this->exec(
            'UPDATE stats_state SET built_through = ?, today_built_at = ?, utc_offset = ?, seen_id = ?, seen_messages = ?, building_day = ?, building_part = ?,
                    building_parts = ?, building_pending = ?, building_rows = ?, rows_total = ?, rows_done = ?, updated = NOW()
             WHERE fk_profile_id = ?',
            'ssiiisiiiiiis',
            array(
                $s['built_through'], $s['today_built_at'], (int)$s['utc_offset'], (int)$s['seen_id'], (int)$s['seen_messages'], $s['building_day'],
                (int)$s['building_part'], (int)$s['building_parts'], (int)$s['building_pending'], (int)$s['building_rows'],
                (int)$s['rows_total'], (int)$s['rows_done'], $this->profile,
            )
        );
    }

    /**
     * Forgets every summary of this profile, so the next steps start from the
     * first day. With one profile (the usual case) the tables are emptied at
     * once; otherwise in chunks, carried on by the next request if the budget
     * runs out. Returns whether it finished.
     */
    public function wipe(?float $started = null, float $budget = self::TIME_BUDGET): bool
    {
        $started = $started ?? microtime(true);
        $alone = !$this->scalar('SELECT COUNT(*) FROM stats_state WHERE fk_profile_id <> ?', 's', array($this->profile));
        foreach (array('stats_daily', 'stats_visitor_days', 'stats_sessions', 'stats_pending') as $table) {
            if ($alone && $this->db->query("TRUNCATE TABLE $table")) {
                continue;
            }
            do {
                if (microtime(true) - $started > $budget) {
                    return false;
                }
                $stmt = $this->db->prepare("DELETE FROM $table WHERE fk_profile_id = ? LIMIT " . self::DELETE_CHUNK);
                $stmt->bind_param('s', $this->profile);
                $stmt->execute();
                $deleted = $stmt->affected_rows;
                $stmt->close();
            } while ($deleted >= self::DELETE_CHUNK);
        }
        $this->exec(
            'UPDATE stats_state SET built_through = NULL, today_built_at = NULL, seen_id = 0, seen_messages = 0, building_day = NULL,
                    building_part = 0, building_parts = 0, building_pending = 0, building_rows = 0, rows_total = 0, rows_done = 0,
                    version = ?, utc_offset = ?, updated = NOW()
             WHERE fk_profile_id = ?',
            'iis',
            array(self::VERSION, intdiv($this->dbOffset, 60), $this->profile)
        );
        return true;
    }

    private function firstDay(string $today): string
    {
        $first = $this->scalar('SELECT DATE(MIN(visit_timestamp)) FROM visitor_tracking FORCE INDEX (idx_profile_time_device) WHERE fk_profile_id = ?', 's', array($this->profile));
        return $first ?: $today;
    }

    /** [from, to] unix times of the rows a day's build reads: the day, and LOOK_AROUND either side. */
    private function window(string $day): array
    {
        list($start, $end) = $this->bounds($day);
        return array($start - self::LOOK_AROUND, $end + self::LOOK_AROUND);
    }

    /** Unix times of a day's first and last moment on the database's clock. */
    private function bounds(string $day): array
    {
        $b = $this->rows('SELECT UNIX_TIMESTAMP(?) AS a, UNIX_TIMESTAMP(?) AS b', 'ss', array($day . ' 00:00:00', self::addDays($day, 1) . ' 00:00:00'))[0];
        return array((int)$b['a'], (int)$b['b']);
    }

    /** Raw rows between two times (datetime strings, or unix times when $unix), counted on the index. */
    private function countRows($from, $to, bool $unix = false): int
    {
        $sql = $unix
            ? 'SELECT COUNT(*) FROM visitor_tracking FORCE INDEX (idx_profile_time_device) WHERE fk_profile_id = ? AND visit_timestamp >= FROM_UNIXTIME(?) AND visit_timestamp < FROM_UNIXTIME(?)'
            : 'SELECT COUNT(*) FROM visitor_tracking FORCE INDEX (idx_profile_time_device) WHERE fk_profile_id = ? AND visit_timestamp >= ? AND visit_timestamp < ?';
        return (int)$this->scalar($sql, $unix ? 'sii' : 'sss', array($this->profile, $from, $to));
    }

    /* ============================================================ one day */

    /**
     * Summarises one part of a day ($part of $parts, split by visitor). Part 0
     * first removes the day's old rows; every part adds its own: visits and
     * visitors are whole within a part, and the day's counts add up.
     */
    public function buildDay(string $day, int $part = 0, int $parts = 1): void
    {
        $parts = max(1, $parts);
        $part = max(0, min($parts - 1, $part));
        $from = $day . ' 00:00:00';
        $to = self::addDays($day, 1) . ' 00:00:00';
        $bounds = $this->rows('SELECT UNIX_TIMESTAMP(?) AS a, UNIX_TIMESTAMP(?) AS b', 'ss', array($from, $to))[0];
        $dayStart = (int)$bounds['a'];
        $dayEnd = (int)$bounds['b'];

        $daily = array();
        $add = function (string $metric, string $dim, int $n = 1) use (&$daily) {
            $dim = self::dim($dim);
            $daily[$metric][$dim] = ($daily[$metric][$dim] ?? 0) + $n;
        };

        /* ---- 1. events, oldest first, streamed: sessions and per-event counts */
        $sessions = array();     // key => session state
        $legacyOpen = array();   // fingerprint => key of its open pre-1.10 visit
        $seenBefore = array();   // session keys whose first row is before the day
        $visitors = array();     // fingerprint => what the day's first row says about them
        $pageViews = array();    // pv id => [page, slug, seconds]
        $sql = sprintf(
            "SELECT UNIX_TIMESTAMP(t.visit_timestamp) AS ts, t.session_id, t.device_fingerprint AS fp,
                    t.page_tag, t.feature_tag, t.activity_tag, t.action_tag, t.referrer_url, t.page_path,
                    t.event_value, t.event_data, t.device_type, t.browser_name, t.operating_system,
                    t.screen_resolution, t.timezone_offset, COALESCE(l.country_name, '') AS country
             FROM visitor_tracking t FORCE INDEX (idx_profile_time_device)
             LEFT JOIN visitor_locations l ON l.visitor_ip = t.fk_visitor_ip
             WHERE t.fk_profile_id = '%s' AND t.visit_timestamp >= FROM_UNIXTIME(%d) AND t.visit_timestamp < FROM_UNIXTIME(%d)%s
               AND (t.device_type IS NULL OR t.device_type <> 'Bot')
             ORDER BY t.visit_timestamp, t.tracking_id",
            $this->db->real_escape_string($this->profile),
            $dayStart - self::LOOK_AROUND,
            $dayEnd + self::LOOK_AROUND,
            $parts > 1 ? sprintf(' AND CRC32(t.device_fingerprint) %% %d = %d', $parts, $part) : ''
        );
        $result = $this->db->query($sql, MYSQLI_USE_RESULT);
        if (!$result) {
            throw new RuntimeException('Reading events failed: ' . $this->db->error);
        }
        while ($row = $result->fetch_assoc()) {
            $ts = (int)$row['ts'];
            $fp = (string)$row['fp'];
            $inDay = $ts >= $dayStart && $ts < $dayEnd;

            // Which visit: the browser's session id, or for older rows a 30 minute gap.
            if (!empty($row['session_id'])) {
                $key = 's:' . $row['session_id'];
            } else {
                $open = $legacyOpen[$fp] ?? null;
                if ($open && $ts - $sessions[$open]['last'] <= self::SESSION_GAP) {
                    $key = $open;
                } else {
                    $key = 'f:' . substr($fp, 0, 64) . '@' . $ts;
                    $legacyOpen[$fp] = $key;
                }
            }
            if (!isset($sessions[$key])) {
                if ($ts < $dayStart) {
                    $seenBefore[$key] = true;
                }
                $sessions[$key] = self::newSession($fp, $ts, $row);
            }
            $s = &$sessions[$key];
            $s['last'] = $ts;
            $s['events']++;

            $page = (string)$row['page_tag'];
            $feature = (string)$row['feature_tag'];
            $activity = (string)$row['activity_tag'];
            $action = (string)$row['action_tag'];
            $data = $row['event_data'] ? json_decode($row['event_data'], true) : null;
            $value = $row['event_value'] !== null ? (int)$row['event_value'] : null;

            if ($inDay && !isset($visitors[$fp])) {
                $visitors[$fp] = array(
                    'country' => self::clip((string)$row['country'], 100),
                    'device' => self::clip((string)$row['device_type'], 40),
                    'browser' => self::clip(self::browserName((string)$row['browser_name']), 60),
                    'os' => self::clip((string)$row['operating_system'], 60),
                    'screen' => self::screenClass((string)$row['screen_resolution']),
                );
            }

            // A page view is FULL_PAGE's: the 1.07 SyncBot console also logged PAGE_VIEW for its own states.
            if ($activity === 'PAGE_VIEW' && ($feature === 'FULL_PAGE' || $feature === '')) {
                $slug = $this->caseSlug($page, $action, (string)$row['page_path']);
                $label = $slug !== null ? ($this->names[$slug] ?? $slug) : self::pageLabel($page);
                if ($s['pages'] === 0) {
                    $s['entry'] = $page;
                    $s['referrer'] = (string)$row['referrer_url'];
                    if (is_array($data)) {
                        $s['utm_source'] = is_string($data['utm_source'] ?? null) ? $data['utm_source'] : '';
                        $s['utm_campaign'] = is_string($data['utm_campaign'] ?? null) ? $data['utm_campaign'] : '';
                    }
                }
                $s['pages']++;
                $s['exit'] = $page;
                if ($slug !== null) $s['case'] = true;
                if (end($s['path']) !== $label) $s['path'][] = $label;
                if ($inDay) {
                    $add('views', $page);
                    if ($slug !== null) $add('case_view', $slug);
                    $add('hour_views', (string)self::hourOf($ts + $this->dbOffset));
                }
            } elseif ($activity === 'VIEW' && $feature === 'SECTION') {
                if ($action !== 'HERO' && $action !== 'TOP' && $action !== 'HEAD') $s['read_on'] = true;
                if ($inDay && $page === 'HOME') $add('section', $action);
            } elseif ($activity === 'SCROLL') {
                $mark = $value ?? (int)preg_replace('/\D+/', '', $action);
                if ($mark >= 25) $s['read_on'] = true;
                if ($mark >= 50) $s['scrolled'] = true;
                if ($mark >= 100) {
                    $slug = $this->caseSlug($page, '', (string)$row['page_path']);
                    if ($slug !== null) $s['case_end'] = true;
                    if ($inDay) {
                        $add('read_end', $page);
                        if ($slug !== null) $add('case_end', $slug);
                    }
                }
            } elseif ($activity === 'LEAVE') {
                $seconds = min(self::MAX_PAGE_SECONDS, max(0, $value ?? self::legacySeconds($action)));
                $s['leave'] = max($s['leave'], $seconds);
                if ($inDay) {
                    $slug = $this->caseSlug($page, '', (string)$row['page_path']);
                    $pv = is_array($data) && is_string($data['pv'] ?? null) ? $data['pv'] : null;
                    if ($pv !== null) {
                        // The page reports again each time it is hidden: keep its longest.
                        $pageViews[$pv] = array($page, $slug, max($seconds, $pageViews[$pv][2] ?? 0));
                    } else {
                        $add('time_sum', $page, $seconds);
                        $add('time_n', $page);
                        if ($slug !== null) {
                            $add('case_time_sum', $slug, $seconds);
                            $add('case_time_n', $slug);
                        }
                    }
                }
            } elseif ($activity === 'ASK' || ($feature === 'SYNCBOT_CONSOLE' && $activity === 'SUBMIT')) {
                $s['asked'] = true;
                $s['clicks']++;
                if (!isset($s['marks']['ask'])) $s['marks']['ask'] = '#Asked SyncBot';
                if ($inDay) {
                    $parts = explode(':', $action, 2);
                    $kind = in_array($parts[0], array('ASK', 'WEB', 'FOLLOWUP'), true) ? $parts[0] : 'ASK';
                    $add('bot_ask', $kind);
                    if (isset($parts[1]) && trim($parts[1]) !== '') {
                        $question = trim(preg_replace('/\s+/u', ' ', $parts[1]));
                        $add('bot_q', $question);
                        $add('bot_topic', $this->topic($question));
                    }
                }
            } elseif ($activity === 'CLICK' || $activity === 'SUBMIT' || $activity === 'COPY') {
                $s['clicks']++;
                if ($feature === 'PROJECT_LINK') {
                    $s['demo'] = true;
                    $kind = substr($action, strrpos($action, ':') !== false ? strrpos($action, ':') + 1 : 0);
                    if (!isset($s['marks']['demo'])) $s['marks']['demo'] = $kind === 'source' ? '#Source code' : '#Opened demo';
                    if ($inDay) $add('case_link', explode(':', $action)[0]);
                } elseif ($feature === 'PROJECT' || $feature === 'WORKS_CARD') {
                    $s['project'] = true;
                } elseif ($feature === 'RESUME' || $feature === 'RESUME_BUTTON') {
                    $s['resume'] = true;
                    if (!isset($s['marks']['resume'])) $s['marks']['resume'] = '#Resume';
                } elseif ($feature === 'SOCIAL' || $feature === 'SOCIAL_LINKS' || $feature === 'CONTACT_DETAILS') {
                    $s['social'] = true;
                    if (!isset($s['marks']['social'])) $s['marks']['social'] = '#Email or social';
                } elseif (($feature === 'CONTACT_FORM' && $action === 'SENT') || $feature === 'DIRECT_MESSAGE_FORM') {
                    $s['form'] = true;
                    if (!isset($s['marks']['form'])) $s['marks']['form'] = '#Contact form';
                } elseif ($feature === 'THEME' && $inDay) {
                    $add('theme', substr($action, (int)strrpos($action, '>') + (strpos($action, '>') !== false ? 1 : 0)));
                }
            }
            // A goal joins the path where it happened, once.
            foreach ($s['marks'] as $kind => $mark) {
                if (!isset($s['marked'][$kind])) {
                    $s['marked'][$kind] = true;
                    $s['path'][] = $mark;
                }
            }
            unset($s);
        }
        $result->free();

        foreach ($pageViews as $pv) {
            $add('time_sum', $pv[0], $pv[2]);
            $add('time_n', $pv[0]);
            if ($pv[1] !== null) {
                $add('case_time_sum', $pv[1], $pv[2]);
                $add('case_time_n', $pv[1]);
            }
        }

        /* ---- 2. the day's visits: those that began today */
        $day_sessions = array();
        foreach ($sessions as $key => $s) {
            if (isset($seenBefore[$key]) || $s['first'] < $dayStart || $s['first'] >= $dayEnd) continue;
            $day_sessions[$key] = $s;
        }
        $fingerprints = array_unique(array_merge(array_keys($visitors), array_map(function ($s) {
            return $s['fp'];
        }, array_values($day_sessions))));
        $known = $this->knownBefore($day, $fingerprints);

        uasort($day_sessions, function ($a, $b) {
            return $a['first'] <=> $b['first'];
        });
        $sessionRows = array();
        $sessionsPerVisitor = array();
        foreach ($day_sessions as $key => $s) {
            $fp = $s['fp'];
            $returning = isset($known[$fp]) || isset($sessionsPerVisitor[$fp]);
            $sessionsPerVisitor[$fp] = ($sessionsPerVisitor[$fp] ?? 0) + 1;
            $row = $this->sessionRow($key, $s, $returning, $day);
            $sessionRows[] = $row;
            list($seconds, $pages, $exit, $channel, $host, $campaign, $engaged, $stage) = array($row[5], $row[6], $row[9], $row[11], $row[12], $row[13], $row[17], $row[18]);
            $add('sessions', '');
            $add('ch_sessions', $channel);
            $add('ch_pages', $channel, $pages);
            $add('exit', $exit);
            if ($engaged) {
                $add('engaged', '');
                $add('engaged_sec', '', $seconds);
                $add('ch_engaged', $channel);
                $add('ch_sec', $channel, $seconds);
            }
            for ($k = 1; $k <= $stage; $k++) {
                $add('stage', (string)$k);
            }
            if ($stage === 4) $add('ch_reached', $channel);
            foreach (array('asked' => 19, 'demo' => 20, 'resume' => 21, 'social' => 22, 'form' => 23) as $goal => $i) {
                if ($row[$i]) $add('goal', $goal);
            }
            $source = $channel === 'Campaigns' ? $campaign : $host;
            if ($source !== '') $add('host', $channel . '|' . $source);
            $add('heat', self::heatCell($s['first'], (int)$s['tzo']));
            $add('hour', (string)self::hourOf($s['first'] + $this->dbOffset));
        }

        /* ---- 3. SyncBot conversations and contact messages (once a day: with part 0) */
        if ($part === 0) {
            // Counted in SQL, so a day with any number of messages is a handful of rows here.
            foreach ($this->rows(
                "SELECT role, IFNULL(outcome, '') AS outcome, IFNULL(model, '') AS model, web, COUNT(*) AS n FROM syncbot_messages
                 WHERE fk_profile_id = ? AND created >= ? AND created < ? GROUP BY role, outcome, model, web",
                'sss',
                array($this->profile, $from, $to)
            ) as $m) {
                $n = (int)$m['n'];
                if ($m['role'] === 'user') {
                    $add('bot_user', '', $n);
                } else {
                    $add('bot_answer', (string)$m['outcome'], $n);
                    if ($m['outcome'] === 'ok' && $m['model'] !== '') $add('bot_model', $m['model'], $n);
                    if ((int)$m['web'] === 1) $add('bot_web', '', $n);
                }
            }
            $chats = (int)$this->scalar('SELECT COUNT(*) FROM syncbot_chats WHERE fk_profile_id = ? AND started >= ? AND started < ?', 'sss', array($this->profile, $from, $to));
            if ($chats) $add('bot_chat', '', $chats);
            $contact = (int)$this->scalar('SELECT COUNT(*) FROM direct_messages WHERE fk_profile_id = ? AND created >= ? AND created < ?', 'sss', array($this->profile, $from, $to));
            if ($contact) $add('contact', '', $contact);
        }

        /* ---- 4. write, in one transaction: part 0 replaces the day, later parts add to it */
        $this->db->begin_transaction();
        try {
            if ($part === 0) {
                $marks = implode(', ', array_fill(0, count(self::METRICS), '?'));
                $this->exec(
                    "DELETE FROM stats_daily WHERE fk_profile_id = ? AND metric IN ($marks) AND day = ?",
                    str_repeat('s', count(self::METRICS) + 2),
                    array_merge(array($this->profile), self::METRICS, array($day))
                );
                $this->exec('DELETE FROM stats_visitor_days WHERE fk_profile_id = ? AND day = ?', 'ss', array($this->profile, $day));
                $this->exec('DELETE FROM stats_sessions WHERE fk_profile_id = ? AND day = ?', 'ss', array($this->profile, $day));
            }

            $rows = array();
            foreach ($daily as $metric => $dims) {
                foreach ($dims as $dim => $n) {
                    $rows[] = array($this->profile, $metric, $day, (string)$dim, max(0, (int)$n));
                }
            }
            $this->insert('stats_daily', array('fk_profile_id', 'metric', 'day', 'dim', 'value'), 'ssssi', $rows, array(), 'value = value + VALUES(value)');

            $rows = array();
            foreach ($visitors as $fp => $v) {
                $rows[] = array($this->profile, $day, $fp, isset($known[$fp]) ? 0 : 1, $v['country'], $v['device'], $v['browser'], $v['os'], $v['screen'], $sessionsPerVisitor[$fp] ?? 0, self::visitorKey($fp));
            }
            // A visit that began today but whose rows are all before midnight cannot happen; one
            // that began just before midnight counts its visitor on the day before.
            $this->insert('stats_visitor_days', array('fk_profile_id', 'day', 'device_fingerprint', 'is_new', 'country', 'device_type', 'browser_name', 'operating_system', 'screen_class', 'sessions', 'visitor'), 'sssisssssii', $rows);

            $this->insert('stats_sessions', array(
                'fk_profile_id', 'day', 'session_key', 'device_fingerprint', 'started', 'seconds', 'pages', 'events', 'entry_page', 'exit_page', 'path',
                'channel', 'referrer_host', 'campaign', 'country', 'device_type', 'is_returning', 'engaged', 'stage', 'asked', 'demo', 'resume', 'social', 'form_sent', 'outcome', 'visitor',
            ), 'sssssiiissssssssiiiiiiiisi', $sessionRows, array('started' => 'FROM_UNIXTIME(?)'));
            $this->db->commit();
        } catch (Throwable $exception) {
            $this->db->rollback();
            throw $exception;
        }
    }

    private static function newSession(string $fp, int $ts, array $row): array
    {
        return array(
            'fp' => $fp, 'first' => $ts, 'last' => $ts, 'events' => 0, 'pages' => 0, 'clicks' => 0, 'leave' => 0,
            'entry' => (string)$row['page_tag'], 'exit' => (string)$row['page_tag'], 'path' => array(), 'marks' => array(), 'marked' => array(),
            'referrer' => (string)$row['referrer_url'], 'utm_source' => '', 'utm_campaign' => '',
            'country' => (string)$row['country'], 'device' => (string)$row['device_type'], 'tzo' => (int)$row['timezone_offset'],
            'read_on' => false, 'scrolled' => false, 'case' => false, 'case_end' => false, 'project' => false,
            'asked' => false, 'demo' => false, 'resume' => false, 'social' => false, 'form' => false,
        );
    }

    private function sessionRow(string $key, array $s, bool $returning, string $day): array
    {
        $seconds = min(self::MAX_SESSION_SECONDS, max($s['last'] - $s['first'], $s['leave']));
        $explored = $s['pages'] >= 2 || $s['case'] || $s['project'];
        $deep = $s['asked'] || $s['case_end'];
        $reached = $s['form'] || $s['social'] || $s['resume'];
        $readOn = $s['read_on'] || $explored;
        $stage = $reached ? 4 : ($deep ? 3 : ($explored ? 2 : ($readOn ? 1 : 0)));
        $engaged = $seconds >= 10 || $s['pages'] >= 2 || $s['clicks'] > 0 || $s['scrolled'];
        if ($s['form']) $outcome = 'Contacted';
        elseif ($s['social']) $outcome = 'Email or social';
        elseif ($s['resume']) $outcome = 'Resume';
        elseif ($s['demo']) $outcome = 'Opened a demo';
        elseif ($s['asked']) $outcome = 'Asked SyncBot';
        elseif ($s['case_end']) $outcome = 'Read a case study';
        elseif ($explored) $outcome = 'Explored';
        elseif ($readOn) $outcome = 'Read on';
        elseif ($engaged) $outcome = 'Glanced';
        else $outcome = 'Bounced';

        list($channel, $host) = self::channel($s['referrer'], $s['utm_source'], $this->ownHosts);
        $path = $s['path'] ?: array(self::pageLabel($s['entry']));
        if (count($path) > self::MAX_PATH) {
            $path = array_merge(array_slice($path, 0, self::MAX_PATH - 2), array('…'), array_slice($path, -1));
        }
        $json = json_encode(array_values($path), JSON_UNESCAPED_UNICODE);
        while (strlen($json) > 1000 && count($path) > 2) {
            array_splice($path, -2, 1);
            $json = json_encode(array_values($path), JSON_UNESCAPED_UNICODE);
        }
        $campaign = $s['utm_campaign'] !== '' ? $s['utm_campaign'] : $s['utm_source'];
        return array(
            $this->profile, $day, self::clip($key, 100), $s['fp'], $s['first'], $seconds,
            min(65535, $s['pages']), min(65535, $s['events']), self::clip($s['entry'], 40), self::clip($s['exit'], 40), $json,
            $channel, self::clip($host, 120), self::clip($campaign, 120), self::clip($s['country'], 100), self::clip($s['device'], 40),
            $returning ? 1 : 0, $engaged ? 1 : 0, $stage, $s['asked'] ? 1 : 0, $s['demo'] ? 1 : 0, $s['resume'] ? 1 : 0,
            $s['social'] ? 1 : 0, $s['form'] ? 1 : 0, $outcome, self::visitorKey($s['fp']),
        );
    }

    /** Fingerprints among $fingerprints that were seen on an earlier day. */
    private function knownBefore(string $day, array $fingerprints): array
    {
        $known = array();
        foreach (array_chunk(array_values($fingerprints), 500) as $chunk) {
            $marks = implode(', ', array_fill(0, count($chunk), '?'));
            foreach ($this->rows(
                "SELECT DISTINCT device_fingerprint FROM stats_visitor_days WHERE fk_profile_id = ? AND device_fingerprint IN ($marks) AND day < ?",
                str_repeat('s', count($chunk) + 2),
                array_merge(array($this->profile), $chunk, array($day))
            ) as $row) {
                $known[$row['device_fingerprint']] = true;
            }
        }
        return $known;
    }

    /* ======================================================== vocabulary */

    /** The project a page view, scroll or leave belongs to, or null for any other page. */
    private function caseSlug(string $page, string $action, string $path): ?string
    {
        if ($page === 'CASE_STUDY') {
            if ($action !== '' && $action !== 'VISIT' && preg_match('/^[a-z0-9-]+$/', $action)) return $action;
            if (preg_match('#^/work/([a-z0-9-]+)#', $path, $m)) return $m[1];
            return null;
        }
        if ($page === 'WORK_DETAILS' && strpos($action, 'WORK:') === 0) {
            $name = trim(preg_replace('/[\s\x{00A0}\x{2000}-\x{200B}\x{202F}]+/u', ' ', substr($action, 5)));
            if (isset($this->slugsByName[self::nameKey($name)])) return $this->slugsByName[self::nameKey($name)];
            // An old title that is now a different name ("Simba(CSA)" is simba-csa): its slug form.
            $slug = trim(preg_replace('/[^a-z0-9]+/', '-', strtolower($name)), '-');
            return isset($this->names[$slug]) ? $slug : self::clip($name, 100);
        }
        return null;
    }

    /** A project name as a lookup key: lower case, any kind of space as one. */
    private static function nameKey(string $name): string
    {
        return mb_strtolower(trim(preg_replace('/[\s\x{00A0}\x{2000}-\x{200B}\x{202F}]+/u', ' ', $name)));
    }

    /** One name per browser: the 1.06 parser said "Chrome" and "Firefox", the later one the full names. */
    private static function browserName(string $name): string
    {
        $same = array('Chrome' => 'Google Chrome', 'Firefox' => 'Mozilla Firefox', 'Edge' => 'Microsoft Edge', 'Opera' => 'Opera Browser');
        return $same[$name] ?? $name;
    }

    public static function pageLabel(string $tag): string
    {
        $labels = array(
            'HOME' => 'Home', 'WORK' => 'Work', 'WORKS' => 'Work', 'CASE_STUDY' => 'Case study', 'WORK_DETAILS' => 'Case study',
            'ABOUT' => 'About', 'HOBBIES' => 'Hobbies', 'SYNCBOT' => 'SyncBot', 'NOT_FOUND' => 'Not found',
            'EXPERTISE' => 'Expertise (old site)', 'GAMING' => 'Gaming (old site)', 'FORBIDDEN' => 'Forbidden', 'SERVER_ERROR' => 'Server error',
        );
        return $labels[$tag] ?? ucfirst(strtolower(str_replace('_', ' ', $tag)));
    }

    /**
     * [channel, referring host] from where a visit came from. $ownHosts: the
     * site's addresses besides the ones it has had (fzarnob.com, farhanzaman.dev,
     * fz.is-best.net), whose pages referring a visit only mean a reload or a second tab.
     */
    public static function channel(string $referrer, string $utmSource = '', array $ownHosts = array()): array
    {
        $host = '';
        if ($referrer !== '' && $referrer !== 'direct' && $referrer !== 'N/A') {
            $host = strtolower((string)parse_url($referrer, PHP_URL_HOST));
            $host = preg_replace('/^(www|m|l|lm|mobile)\./', '', $host);
        }
        $own = in_array($host, $ownHosts, true)
            || preg_match('/(^|\.)(localhost|127\.0\.0\.1|fzarnob\.com|farhanzaman\.dev|fz\.is-best\.net)$/', $host);
        if ($own) {
            $host = ''; // the site's own pages: a reload or a second tab
        }
        if (trim($utmSource) !== '') return array('Campaigns', $host);
        if ($host === '') return array('Direct', '');
        if (preg_match('/(^|\.)(linkedin\.com|lnkd\.in)$/', $host)) return array('LinkedIn', $host);
        if (preg_match('/(^|\.)github\.(com|io)$/', $host)) return array('GitHub', $host);
        if (preg_match('/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.[a-z.]+|yandex\.[a-z.]+|baidu\.com|ecosia\.org|search\.brave\.com|startpage\.com|qwant\.com)$/', $host)) return array('Search', $host);
        if (preg_match('/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com|instagram\.com|t\.co|x\.com|twitter\.com|reddit\.com|youtube\.com|youtu\.be|discord\.com|discord\.gg|whatsapp\.com|wa\.me|threads\.net|tiktok\.com|pinterest\.com|medium\.com|dev\.to)$/', $host)) return array('Other social', $host);
        return array('Other sites', $host);
    }

    private function topic(string $question): string
    {
        $q = ' ' . mb_strtolower($question) . ' ';
        foreach ($this->topicWords as $topic => $words) {
            foreach ($words as $word) {
                if (mb_strpos($q, $word) !== false) return $topic;
            }
        }
        return 'Something else';
    }

    /** Topic => words; the first topic with a match wins, so the order matters. */
    private static function topicWords(array $projectWords): array
    {
        return array(
            'Hiring and availability' => array('hire', 'hiring', 'available', 'availability', 'open to', 'freelance', 'contract', 'salary', 'rate ', 'relocat', 'remote', 'interview', 'job offer', 'contact', 'reach him', 'email', 'phone', 'work with'),
            'SyncBot itself' => array('syncbot', 'this bot', 'are you', 'who are you', 'your model', 'which model', 'chatbot', 'how do you work'),
            'Projects' => array_merge(array_filter($projectWords, function ($w) {
                return mb_strlen($w) >= 3;
            }), array('project', 'built', ' build', ' app', 'demo', 'case study', 'portfolio', 'product')),
            'Skills and stack' => array('stack', 'skill', 'tech', 'language', 'framework', 'react', 'php', 'python', 'typescript', 'javascript', 'laravel', 'node', ' ai ', 'llm', 'machine learning', 'database', 'sql', 'cloud', 'aws', 'docker', 'kubernetes', 'backend', 'frontend'),
            'Career and experience' => array('experience', 'career', 'worked', 'company', 'role', 'bjit', 'years', 'education', 'degree', 'university', 'resume', ' cv', 'certif', 'background'),
            'Personal and hobbies' => array('hobby', 'hobbies', 'art', 'gaming', 'game', 'youtube', 'draw', 'paint', 'personal', 'free time', 'where is he', 'where does he live'),
        );
    }

    /** The fingerprint as a 60-bit number, for fast distinct counts. */
    private static function visitorKey(string $fp): int
    {
        return (int)hexdec(substr(md5($fp), 0, 15));
    }

    private static function legacySeconds(string $action): int
    {
        if (preg_match('/(\d+)S$/', $action, $m)) return (int)$m[1];
        $buckets = array('<10s' => 5, '10-30s' => 20, '30-60s' => 45, '1-3m' => 120, '3m+' => 300);
        return $buckets[$action] ?? 0;
    }

    private static function screenClass(string $resolution): string
    {
        if (!preg_match('/^(\d+)x\d+$/', $resolution, $m)) return 'Unknown';
        $w = (int)$m[1];
        if ($w < 768) return 'Phone';
        if ($w < 1024) return 'Tablet';
        if ($w < 1440) return 'Laptop';
        return 'Wide desktop';
    }

    /** "1-14": Monday, 14:00, in the visitor's own time (timezone_offset is minutes behind UTC). */
    private static function heatCell(int $ts, int $tzo): string
    {
        $local = $ts - $tzo * 60;
        return gmdate('N', $local) . '-' . gmdate('G', $local);
    }

    private static function hourOf(int $localTs): int
    {
        return (int)gmdate('G', $localTs);
    }

    /* ============================================================ helpers */

    private static function dim(string $value): string
    {
        return self::clip(trim($value), 191);
    }

    private static function clip(string $text, int $length): string
    {
        if (!mb_check_encoding($text, 'UTF-8')) $text = mb_convert_encoding($text, 'UTF-8', 'UTF-8');
        return mb_strlen($text, 'UTF-8') > $length ? mb_substr($text, 0, $length, 'UTF-8') : $text;
    }

    public static function addDays(string $day, int $n): string
    {
        $date = new DateTimeImmutable($day, new DateTimeZone('UTC'));
        return $date->modify(($n >= 0 ? '+' : '') . $n . ' day')->format('Y-m-d');
    }

    public static function daysBetween(string $a, string $b): int
    {
        $utc = new DateTimeZone('UTC');
        return (int)round(((new DateTimeImmutable($b, $utc))->getTimestamp() - (new DateTimeImmutable($a, $utc))->getTimestamp()) / 86400);
    }

    /**
     * Multi-row INSERT in chunks. $wrap: column => SQL around its placeholder;
     * $onDuplicate: an ON DUPLICATE KEY UPDATE clause (for parts adding to a day).
     */
    private function insert(string $table, array $columns, string $types, array $rows, array $wrap = array(), string $onDuplicate = ''): void
    {
        $holders = array();
        foreach ($columns as $column) {
            $holders[] = $wrap[$column] ?? '?';
        }
        $tuple = '(' . implode(', ', $holders) . ')';
        foreach (array_chunk($rows, 400) as $chunk) {
            $params = array();
            foreach ($chunk as $row) {
                array_push($params, ...$row);
            }
            $this->exec(
                "INSERT INTO $table (" . implode(', ', $columns) . ') VALUES ' . implode(', ', array_fill(0, count($chunk), $tuple))
                    . ($onDuplicate !== '' ? ' ON DUPLICATE KEY UPDATE ' . $onDuplicate : ''),
                str_repeat($types, count($chunk)),
                $params
            );
        }
    }

    private function exec(string $sql, string $types = '', array $params = array()): void
    {
        $stmt = $this->db->prepare($sql);
        if (!$stmt) throw new RuntimeException('Prepare failed: ' . $this->db->error);
        if ($types !== '') $stmt->bind_param($types, ...$params);
        if (!$stmt->execute()) {
            $error = $stmt->error;
            $stmt->close();
            throw new RuntimeException('Write failed: ' . $error);
        }
        $stmt->close();
    }

    private function rows(string $sql, string $types = '', array $params = array()): array
    {
        $stmt = $this->db->prepare($sql);
        if (!$stmt) throw new RuntimeException('Prepare failed: ' . $this->db->error);
        if ($types !== '') $stmt->bind_param($types, ...$params);
        if (!$stmt->execute()) {
            $error = $stmt->error;
            $stmt->close();
            throw new RuntimeException('Query failed: ' . $error);
        }
        $result = $stmt->get_result();
        $rows = $result ? $result->fetch_all(MYSQLI_ASSOC) : array();
        $stmt->close();
        return $rows;
    }

    private function scalar(string $sql, string $types = '', array $params = array())
    {
        $rows = $this->rows($sql, $types, $params);
        return $rows ? array_values($rows[0])[0] : null;
    }
}
