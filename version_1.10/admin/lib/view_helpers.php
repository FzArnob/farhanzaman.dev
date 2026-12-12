<?php
/** Small pieces the analytics views share. Every value is escaped here. */

/** 154 -> "2m 34s". */
function admin_duration(?int $seconds): string
{
    if ($seconds === null) return '–';
    if ($seconds < 60) return $seconds . 's';
    if ($seconds < 3600) return floor($seconds / 60) . 'm ' . str_pad((string)($seconds % 60), 2, '0', STR_PAD_LEFT) . 's';
    return floor($seconds / 3600) . 'h ' . str_pad((string)floor(($seconds % 3600) / 60), 2, '0', STR_PAD_LEFT) . 'm';
}

function admin_num($n): string
{
    return number_format((float)$n, is_float($n) && floor($n) != $n ? 1 : 0);
}

/** The change against the period before, as a coloured arrow; $points for rates. */
function admin_delta(float $now, float $before, string $period, bool $points = false): string
{
    if ($points) {
        $diff = (int)round($now - $before);
        $text = ($diff > 0 ? '▲ ' : ($diff < 0 ? '▼ ' : '')) . abs($diff) . ' pts';
        $class = $diff > 0 ? 'up' : ($diff < 0 ? 'down' : '');
    } elseif ($before == 0) {
        $text = $now > 0 ? 'new' : 'no change';
        $class = $now > 0 ? 'up' : '';
    } else {
        $pct = (int)round(100 * ($now - $before) / $before);
        $text = ($pct > 0 ? '▲ ' : ($pct < 0 ? '▼ ' : '')) . abs($pct) . '%';
        $class = $pct > 0 ? 'up' : ($pct < 0 ? 'down' : '');
    }
    return '<small><span class="delta ' . $class . '">' . e($text) . '</span> vs ' . e($period) . '</small>';
}

/**
 * Ranked bars, one colour. $rows: [label, value, note?].
 * $of: the 100% mark (default: the largest); $pct: values are percentages.
 */
function admin_bars(array $rows, ?float $of = null, bool $pct = false): string
{
    if (!$rows || !array_sum(array_map(function ($r) { return $r[1]; }, $rows))) {
        return '<p class="bars-empty">Nothing in this period.</p>';
    }
    $max = $of ?: max(array_map(function ($r) { return $r[1]; }, $rows));
    $html = '<div class="bars">';
    foreach ($rows as $r) {
        $width = $max > 0 ? min(100, 100 * $r[1] / $max) : 0;
        $html .= '<div class="bar' . ($r[1] ? '' : ' is-zero') . '" tabindex="0"><span class="bar-label">' . e($r[0]) . '</span>'
            . '<span class="bar-value">' . ($pct ? (int)$r[1] . '%' : admin_num($r[1])) . (isset($r[2]) ? ' <small>' . e($r[2]) . '</small>' : '') . '</span>'
            . '<div class="bar-track"><div class="bar-fill" style="width:' . round($width, 2) . '%"></div></div></div>';
    }
    return $html . '</div>';
}

/**
 * One whole split into parts: a tall segmented bar and its legend.
 * $parts: label => value, in the order of $colors (series slots, or status colours).
 */
function admin_seg(array $parts, array $colors): string
{
    $total = array_sum($parts);
    if (!$total) return '<p class="bars-empty">Nothing in this period.</p>';
    $bar = '<div class="seg" role="img" aria-label="' . e(implode(', ', array_map(function ($label, $value) use ($total) {
        return $label . ' ' . round(100 * $value / $total) . '%';
    }, array_keys($parts), $parts))) . '">';
    $legend = '<div class="seg-legend">';
    $i = 0;
    foreach ($parts as $label => $value) {
        $color = $colors[$i++] ?? 'var(--faint)';
        if (!$value) continue;
        $share = (int)round(100 * $value / $total);
        $bar .= '<div tabindex="0" style="flex:' . (int)$value . ';background:' . $color . '" data-tip="' . e($label) . '" data-v="' . (int)$value . '" data-s="' . $share . '">' . ($share >= 12 ? $share . '%' : '') . '</div>';
        $legend .= '<span><i style="background:' . $color . '"></i>' . e($label) . '</span>';
    }
    return $bar . '</div>' . $legend . '</div>';
}

/**
 * A chat message as SyncBot showed it: the little Markdown it writes (bold,
 * italics, code, http(s) links, lists, headings), from text escaped first,
 * so nothing a visitor or a model wrote can become markup of its own.
 */
function admin_markdown(string $text): string
{
    $html = e($text);
    $html = preg_replace('/`([^`\n]+)`/', '<code>$1</code>', $html);
    $html = preg_replace('/\*\*([^*\n]+)\*\*/', '<b>$1</b>', $html);
    $html = preg_replace('/(?<![*\w])\*([^*\n]+)\*(?!\w)/', '<i>$1</i>', $html);
    $html = preg_replace('/(?<!\w)_([^_\n]+)_(?!\w)/', '<i>$1</i>', $html);
    // Links: only http(s); the URL was escaped with the rest, so it cannot break out of href.
    $html = preg_replace('/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/', '<a href="$2" target="_blank" rel="noopener noreferrer nofollow">$1</a>', $html);
    $html = preg_replace('/^#{1,4}\s+(.+)$/m', '<b>$1</b>', $html);
    $html = preg_replace('/^\s*[-*]\s+/m', '• ', $html);
    return nl2br($html);
}

/** "3 min ago", "2 h ago", "4 Dec": when, for a unix time. */
function admin_ago(int $at): string
{
    $s = time() - $at;
    if ($s < 60) return 'just now';
    if ($s < 3600) return floor($s / 60) . ' min ago';
    if ($s < 86400) return floor($s / 3600) . ' h ago';
    if ($s < 7 * 86400) return floor($s / 86400) . ' d ago';
    return date('j M Y', $at);
}

/** A visit's path as chips; goals (marked "#") stand out. */
function admin_path(array $path): string
{
    $out = array();
    foreach ($path as $step) {
        $step = (string)$step;
        $goal = $step !== '' && $step[0] === '#';
        $out[] = '<span' . ($goal ? ' class="goal"' : '') . '>' . e($goal ? substr($step, 1) : $step) . '</span>';
    }
    return '<div class="path">' . implode('<i>→</i>', $out) . '</div>';
}

function admin_outcome_class(string $outcome): string
{
    if (in_array($outcome, array('Contacted', 'Email or social', 'Resume', 'Opened a demo', 'Asked SyncBot', 'Read a case study'), true)) return 'good';
    if ($outcome === 'Bounced') return 'warn';
    return '';
}
