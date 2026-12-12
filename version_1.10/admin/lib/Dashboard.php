<?php
require_once __DIR__ . '/Rollup.php';

/**
 * Everything the Overview shows, read from the daily summaries (see Rollup).
 * Every query is bounded by the profile and a range of days and runs on a
 * primary key or index of a summary table, never on the raw events, so the
 * page costs the same with a month of history or ten years.
 *
 * Each period is compared with the same number of days just before it.
 */
class Dashboard
{
    /** @var mysqli */
    private $db;
    private $profile;
    private $days;
    private $names;
    private $today;
    private $from;
    private $prevFrom;
    private $prevTo;

    public function __construct(mysqli $db, string $profile, int $days, array $names)
    {
        $this->db = $db;
        $this->profile = $profile;
        $this->days = $days;
        $this->names = $names;
        $this->today = (string)$this->scalar('SELECT CURDATE()');
        $this->from = Rollup::addDays($this->today, -($days - 1));
        $this->prevTo = Rollup::addDays($this->from, -1);
        $this->prevFrom = Rollup::addDays($this->from, -$days);
    }

    public function all(): array
    {
        return array(
            'range' => array('from' => $this->from, 'to' => $this->today, 'days' => $this->days, 'prev_from' => $this->prevFrom, 'prev_to' => $this->prevTo),
            'kpis' => $this->kpis(),
            'trend' => $this->days === 1 ? $this->hourly() : $this->trend(),
            'funnel' => $this->funnel(),
            'goals' => $this->goals(),
            'channels' => $this->channels(),
            'pages' => $this->pages(),
            'cases' => $this->cases(),
            'sections' => $this->sections(),
            'heat' => $this->heat(),
            'bot' => $this->bot(),
            'audience' => $this->audience(),
            'recent' => $this->recent(),
        );
    }

    /* ------------------------------------------------------------- numbers */

    private function kpis(): array
    {
        $out = array();
        foreach (array('now' => array($this->from, $this->today), 'before' => array($this->prevFrom, $this->prevTo)) as $when => $range) {
            // Distinct visitors cannot be added up by day: one row per visitor per day, read along the primary key.
            $v = $this->rows(
                'SELECT COUNT(DISTINCT visitor) AS visitors, COUNT(DISTINCT IF(is_new = 1, visitor, NULL)) AS new_visitors
                 FROM stats_visitor_days FORCE INDEX (PRIMARY) WHERE fk_profile_id = ? AND day BETWEEN ? AND ?',
                'sss',
                array($this->profile, $range[0], $range[1])
            )[0];
            $m = $this->dims(array('sessions', 'engaged', 'engaged_sec', 'stage', 'contact'), $range[0], $range[1]);
            $sessions = $m['sessions'][''] ?? 0;
            $engaged = $m['engaged'][''] ?? 0;
            $out[$when] = array(
                'visitors' => (int)$v['visitors'],
                'new' => (int)$v['new_visitors'],
                'sessions' => $sessions,
                'per_visitor' => $v['visitors'] ? round($sessions / $v['visitors'], 2) : 0,
                'engaged_rate' => $sessions ? round(100 * $engaged / $sessions) : 0,
                'engaged_time' => $engaged ? (int)round(($m['engaged_sec'][''] ?? 0) / $engaged) : 0,
                'reached' => $m['stage']['4'] ?? 0,
                'contact' => $m['contact'][''] ?? 0,
            );
        }
        return $out;
    }

    /** Visitors and page views per day, and visitors over the period before. */
    private function trend(): array
    {
        $visitors = $this->perDay('SELECT day, COUNT(*) AS n FROM stats_visitor_days FORCE INDEX (PRIMARY) WHERE fk_profile_id = ? AND day BETWEEN ? AND ? GROUP BY day', $this->from, $this->today);
        $views = $this->perDay("SELECT day, SUM(value) AS n FROM stats_daily WHERE fk_profile_id = ? AND metric = 'views' AND day BETWEEN ? AND ? GROUP BY day", $this->from, $this->today);
        $before = $this->perDay('SELECT day, COUNT(*) AS n FROM stats_visitor_days FORCE INDEX (PRIMARY) WHERE fk_profile_id = ? AND day BETWEEN ? AND ? GROUP BY day', $this->prevFrom, $this->prevTo);
        $out = array();
        for ($i = 0; $i < $this->days; $i++) {
            $day = Rollup::addDays($this->from, $i);
            $prev = Rollup::addDays($this->prevFrom, $i);
            $out[] = array('label' => $day, 'visitors' => $visitors[$day] ?? 0, 'views' => $views[$day] ?? 0, 'prev' => $before[$prev] ?? 0);
        }
        return array('unit' => 'day', 'series' => array('Visitors', 'Page views', 'Visitors, previous period'), 'points' => $out);
    }

    /** Today, hour by hour: visits begun and page views, against yesterday's visits. */
    private function hourly(): array
    {
        $yesterday = Rollup::addDays($this->today, -1);
        $byHour = function (string $metric, string $day) {
            $out = array();
            foreach ($this->rows('SELECT dim, value FROM stats_daily WHERE fk_profile_id = ? AND metric = ? AND day = ?', 'sss', array($this->profile, $metric, $day)) as $row) {
                $out[(int)$row['dim']] = (int)$row['value'];
            }
            return $out;
        };
        $sessions = $byHour('hour', $this->today);
        $views = $byHour('hour_views', $this->today);
        $before = $byHour('hour', $yesterday);
        $last = (int)$this->scalar('SELECT HOUR(NOW())');
        $out = array();
        for ($h = 0; $h <= $last; $h++) {
            $out[] = array('label' => sprintf('%02d:00', $h), 'visitors' => $sessions[$h] ?? 0, 'views' => $views[$h] ?? 0, 'prev' => $before[$h] ?? 0);
        }
        return array('unit' => 'hour', 'series' => array('Visits', 'Page views', 'Visits, yesterday'), 'points' => $out);
    }

    private function funnel(): array
    {
        $m = $this->dims(array('sessions', 'stage'));
        $stage = $m['stage'] ?? array();
        return array(
            array('Arrived', 'every visit', $m['sessions'][''] ?? 0),
            array('Read on', 'scrolled past the first screen', $stage['1'] ?? 0),
            array('Explored', 'opened a project or a second page', $stage['2'] ?? 0),
            array('Engaged deeply', 'read a case study to the end, or asked SyncBot', $stage['3'] ?? 0),
            array('Reached out', 'contact form, email, social link or resume', $stage['4'] ?? 0),
        );
    }

    private function goals(): array
    {
        $g = $this->dims(array('goal'))['goal'] ?? array();
        return array(
            array('Asked SyncBot', $g['asked'] ?? 0),
            array('Opened a live demo or the source', $g['demo'] ?? 0),
            array('Downloaded the resume', $g['resume'] ?? 0),
            array('Clicked email or a social link', $g['social'] ?? 0),
            array('Sent the contact form', $g['form'] ?? 0),
        );
    }

    private function channels(): array
    {
        $m = $this->dims(array('ch_sessions', 'ch_engaged', 'ch_sec', 'ch_pages', 'ch_reached', 'host'));
        // Distinct visitors per channel: one pass over the visits, along the primary key.
        $sets = array();
        $stmt = $this->db->prepare('SELECT channel, visitor FROM stats_sessions FORCE INDEX (PRIMARY) WHERE fk_profile_id = ? AND day BETWEEN ? AND ?');
        $stmt->bind_param('sss', $this->profile, $this->from, $this->today);
        $stmt->execute();
        $stmt->bind_result($channelName, $visitor);
        while ($stmt->fetch()) {
            $sets[$channelName][$visitor] = true;
        }
        $stmt->close();
        $visitors = array_map('count', $sets);
        // The hosts (or campaigns) behind each channel, most visits first.
        $hosts = array();
        $byHost = $m['host'] ?? array();
        arsort($byHost);
        foreach ($byHost as $key => $n) {
            list($channel, $host) = array_pad(explode('|', $key, 2), 2, '');
            if ($host !== '' && count($hosts[$channel] ?? array()) < 3) {
                $hosts[$channel][] = $host;
            }
        }
        $out = array();
        foreach (($m['ch_sessions'] ?? array()) as $channel => $sessions) {
            $engaged = $m['ch_engaged'][$channel] ?? 0;
            $out[] = array(
                'channel' => $channel,
                'hosts' => $hosts[$channel] ?? array(),
                'visitors' => $visitors[$channel] ?? 0,
                'engaged_rate' => $sessions ? round(100 * $engaged / $sessions) : 0,
                'engaged_time' => $engaged ? (int)round(($m['ch_sec'][$channel] ?? 0) / $engaged) : 0,
                'pages' => $sessions ? round(($m['ch_pages'][$channel] ?? 0) / $sessions, 1) : 0,
                'reached' => $m['ch_reached'][$channel] ?? 0,
            );
        }
        usort($out, function ($a, $b) {
            return $b['visitors'] <=> $a['visitors'];
        });
        return $out;
    }

    /** Pages: views, time on screen, how many read to the end, and where visits ended. */
    private function pages(): array
    {
        $by = array();
        foreach ($this->dims(array('views', 'time_sum', 'time_n', 'read_end', 'exit')) as $metric => $rows) {
            foreach ($rows as $dim => $n) {
                $label = $dim === 'CASE_STUDY' || $dim === 'WORK_DETAILS' ? 'Case studies (all)' : Rollup::pageLabel((string)$dim);
                $key = $metric === 'exit' ? 'exits' : $metric;
                $by[$label][$key] = ($by[$label][$key] ?? 0) + $n;
            }
        }
        $out = array();
        foreach ($by as $label => $m) {
            $views = $m['views'] ?? 0;
            if (!$views) continue;
            $out[] = array(
                'label' => $label,
                'views' => $views,
                'time' => !empty($m['time_n']) ? (int)round($m['time_sum'] / $m['time_n']) : null,
                'read_end' => in_array($label, array('SyncBot', 'Not found'), true) ? null : min(100, (int)round(100 * ($m['read_end'] ?? 0) / $views)),
                'exits' => min(100, (int)round(100 * ($m['exits'] ?? 0) / $views)),
            );
        }
        usort($out, function ($a, $b) {
            return $b['views'] <=> $a['views'];
        });
        return $out;
    }

    private function cases(): array
    {
        $m = $this->dims(array('case_view', 'case_time_sum', 'case_time_n', 'case_end', 'case_link'));
        $out = array();
        foreach (($m['case_view'] ?? array()) as $slug => $views) {
            $out[] = array(
                'slug' => $slug,
                'name' => $this->names[$slug] ?? $slug,
                'views' => $views,
                'time' => !empty($m['case_time_n'][$slug]) ? (int)round($m['case_time_sum'][$slug] / $m['case_time_n'][$slug]) : null,
                'read_end' => min(100, (int)round(100 * ($m['case_end'][$slug] ?? 0) / max(1, $views))),
                'links' => $m['case_link'][$slug] ?? 0,
            );
        }
        usort($out, function ($a, $b) {
            return $b['views'] <=> $a['views'];
        });
        return array_slice($out, 0, 12);
    }

    /** How far down the home page: each section's views as a share of home visits. */
    private function sections(): array
    {
        $home = $this->dims(array('views'))['views']['HOME'] ?? 0;
        $seen = $this->dims(array('section'))['section'] ?? array();
        $order = array('HERO' => 'Hero', 'THESIS' => 'Thesis', 'FOCUS' => 'Focus', 'CAREER' => 'Career', 'WORK' => 'Work', 'LOOP' => 'Loop', 'BEYOND' => 'Beyond', 'ASK' => 'Ask SyncBot', 'CONTACT' => 'Contact');
        $steps = array();
        foreach ($order as $id => $label) {
            $steps[] = array($label, $home ? min(100, (int)round(100 * ($seen[$id] ?? 0) / $home)) : 0);
        }
        return array('visits' => $home, 'steps' => $steps);
    }

    /** Visits begun, by weekday and hour in the visitor's own time: [weekday 1-7][hour 0-23]. */
    private function heat(): array
    {
        $grid = array();
        for ($d = 1; $d <= 7; $d++) {
            $grid[$d] = array_fill(0, 24, 0);
        }
        foreach (($this->dims(array('heat'))['heat'] ?? array()) as $cell => $n) {
            list($d, $h) = array_map('intval', explode('-', $cell) + array(0, 0));
            if ($d >= 1 && $d <= 7 && $h >= 0 && $h <= 23) $grid[$d][$h] += $n;
        }
        return $grid;
    }

    private function bot(): array
    {
        $m = $this->dims(array('bot_ask', 'bot_answer', 'bot_model', 'bot_topic', 'bot_chat', 'bot_user'));
        $asks = array_sum($m['bot_ask'] ?? array());
        $answers = $m['bot_answer'] ?? array();
        $answered = array_sum($answers);
        $chats = $m['bot_chat'][''] ?? 0;
        $userMessages = $m['bot_user'][''] ?? 0;
        $topics = $m['bot_topic'] ?? array();
        arsort($topics);
        $models = $m['bot_model'] ?? array();
        arsort($models);
        if (count($models) > 3) {
            $top = array_slice($models, 0, 3, true);
            $top['Others'] = array_sum(array_slice($models, 3));
            $models = $top;
        }

        // The questions asked most, with case and spacing ignored.
        $merged = array();
        foreach ($this->rows(
            "SELECT dim, SUM(value) AS n FROM stats_daily WHERE fk_profile_id = ? AND metric = 'bot_q' AND day BETWEEN ? AND ?
             GROUP BY dim ORDER BY n DESC LIMIT 300",
            'sss',
            array($this->profile, $this->from, $this->today)
        ) as $row) {
            $key = mb_strtolower(rtrim($row['dim'], " ?.!\t"));
            if (!isset($merged[$key])) $merged[$key] = array($row['dim'], 0);
            $merged[$key][1] += (int)$row['n'];
        }
        usort($merged, function ($a, $b) {
            return $b[1] <=> $a[1];
        });
        return array(
            'chats' => $chats,
            'questions' => $asks,
            'per_chat' => $chats ? round($userMessages / $chats, 1) : null,
            'answered_rate' => $answered ? (int)round(100 * ($answers['ok'] ?? 0) / $answered) : null,
            'web_rate' => $asks ? (int)round(100 * ($m['bot_ask']['WEB'] ?? 0) / $asks) : 0,
            'topics' => $topics,
            'top' => array_slice($merged, 0, 8),
            'models' => $models,
            'outcomes' => array('Answered' => $answers['ok'] ?? 0, 'Stopped by visitor' => $answers['stopped'] ?? 0, 'Error' => $answers['error'] ?? 0),
        );
    }

    /**
     * Who the visitors were. One pass over the period's visitor-days (one row
     * per visitor per day, read along the primary key), counted here: grouping
     * the same rows five times in SQL costs several times more. Each visitor
     * counts once, as they were on their first day in the period.
     */
    private function audience(): array
    {
        $seen = array();
        $groups = array('devices' => array(), 'countries' => array(), 'browsers' => array(), 'screens' => array());
        $fresh = 0;
        $stmt = $this->db->prepare(
            'SELECT visitor, is_new, country, device_type, browser_name, screen_class
             FROM stats_visitor_days FORCE INDEX (PRIMARY) WHERE fk_profile_id = ? AND day BETWEEN ? AND ?'
        );
        $stmt->bind_param('sss', $this->profile, $this->from, $this->today);
        $stmt->execute();
        $stmt->bind_result($visitor, $isNew, $country, $device, $browser, $screen);
        while ($stmt->fetch()) {
            if (isset($seen[$visitor])) {
                if ($isNew && !$seen[$visitor]) {
                    $seen[$visitor] = true;
                    $fresh++;
                }
                continue;
            }
            $seen[$visitor] = (bool)$isNew;
            if ($isNew) $fresh++;
            foreach (array('devices' => $device, 'countries' => $country, 'browsers' => $browser, 'screens' => $screen) as $group => $label) {
                $label = $label === '' ? 'Unknown' : $label;
                $groups[$group][$label] = ($groups[$group][$label] ?? 0) + 1;
            }
        }
        $stmt->close();
        $top = function (array $counts, int $limit) {
            arsort($counts);
            $out = array_slice($counts, 0, $limit, true);
            $rest = array_sum(array_slice($counts, $limit));
            if ($rest) $out['Other'] = ($out['Other'] ?? 0) + $rest;
            return $out;
        };
        return array(
            'new' => $fresh,
            'returning' => max(0, count($seen) - $fresh),
            'devices' => $top($groups['devices'], 3),
            'countries' => $top($groups['countries'], 7),
            'browsers' => $top($groups['browsers'], 5),
            'screens' => $top($groups['screens'], 5),
        );
    }

    private function recent(): array
    {
        $rows = $this->rows(
            // Ordered by the column itself (not an alias of it), so the index gives the newest 12 at once.
            'SELECT session_key, device_fingerprint, UNIX_TIMESTAMP(started) AS started_at, seconds, path, channel, referrer_host,
                    country, device_type, is_returning, stage, outcome
             FROM stats_sessions WHERE fk_profile_id = ? ORDER BY stats_sessions.started DESC LIMIT 12',
            's',
            array($this->profile)
        );
        foreach ($rows as &$row) {
            $row['path'] = json_decode($row['path'], true) ?: array();
        }
        return $rows;
    }

    /* ------------------------------------------------------------- helpers */

    /**
     * metric => [dim => sum over the period] (the current one unless $from/$to
     * are given). Reads the primary key (profile, metric, day, dim) by ranges.
     */
    private function dims(array $metrics, ?string $from = null, ?string $to = null): array
    {
        $marks = implode(', ', array_fill(0, count($metrics), '?'));
        $out = array();
        foreach ($this->rows(
            "SELECT metric, dim, SUM(value) AS n FROM stats_daily
             WHERE fk_profile_id = ? AND metric IN ($marks) AND day BETWEEN ? AND ? GROUP BY metric, dim",
            str_repeat('s', count($metrics) + 3),
            array_merge(array($this->profile), $metrics, array($from ?? $this->from, $to ?? $this->today))
        ) as $row) {
            $out[$row['metric']][$row['dim']] = (int)$row['n'];
        }
        return $out;
    }

    private function perDay(string $sql, string $from, string $to): array
    {
        $out = array();
        foreach ($this->rows($sql, 'sss', array($this->profile, $from, $to)) as $row) {
            $out[$row['day']] = (int)$row['n'];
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

    private function scalar(string $sql, string $types = '', array $params = array())
    {
        $rows = $this->rows($sql, $types, $params);
        return $rows ? array_values($rows[0])[0] : null;
    }
}
