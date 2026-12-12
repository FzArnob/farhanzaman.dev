<?php
/**
 * @var array|null $overview  Dashboard::all(), or null without a database
 * @var string|null $dbError
 * @var int $days
 * @var string $self
 */
$ranges = array(1 => 'Today', 7 => '7 days', 30 => '30 days', 90 => '90 days', 365 => 'Year');
// Today is still going: it is set against the whole of yesterday, and says so.
$period = $days === 1 ? 'all of yesterday' : 'previous ' . $days . ' days';
?>
<header class="head">
  <div>
    <h1>Overview</h1>
    <p class="muted">Who came, how they found the site, what they read, and what they did next.</p>
  </div>
</header>

<div class="filters">
  <div class="range" role="tablist" aria-label="Period">
    <?php foreach ($ranges as $value => $label): ?>
      <a role="tab" aria-selected="<?= $days === $value ? 'true' : 'false' ?>" class="<?= $days === $value ? 'is-on' : '' ?>" href="<?= e($self) ?>?view=overview&amp;days=<?= $value ?>"><?= e($label) ?></a>
    <?php endforeach; ?>
  </div>
  <?php if ($overview): ?>
    <span class="fresh"><i></i><?= e(date('j M', strtotime($overview['range']['from']))) ?> – <?= e(date('j M Y', strtotime($overview['range']['to']))) ?> · compared with <?= e(date('j M', strtotime($overview['range']['prev_from']))) ?> – <?= e(date('j M', strtotime($overview['range']['prev_to']))) ?></span>
  <?php endif; ?>
</div>

<?php if ($dbError): ?>
  <div class="banner error"><?= e($dbError) ?></div>
<?php elseif ($summary && !$summary['ready']): ?>
  <div class="empty card">The overview appears here as soon as the summaries are built.</div>
<?php elseif ($overview): ?>
  <?php
  $k = $overview['kpis'];
  $now = $k['now'];
  $before = $k['before'];
  $trend = $overview['trend'];
  ?>
  <script id="overview-data" type="application/json"><?= json_encode(array('trend' => $trend), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?></script>

  <section class="kpis">
    <div class="kpi hero">
      <span>Visitors</span>
      <b><?= admin_num($now['visitors']) ?></b>
      <?= admin_delta($now['visitors'], $before['visitors'], $period) ?>
      <span class="hint"><?= admin_num($now['new']) ?> new this period</span>
      <svg id="spark" viewBox="0 0 100 56" preserveAspectRatio="none" aria-hidden="true"></svg>
    </div>
    <div class="kpi">
      <span>Sessions</span>
      <b><?= admin_num($now['sessions']) ?></b>
      <?= admin_delta($now['sessions'], $before['sessions'], $period) ?>
      <span class="hint"><?= e(number_format($now['per_visitor'], 2)) ?> per visitor</span>
    </div>
    <div class="kpi">
      <span>Engaged sessions</span>
      <b><?= (int)$now['engaged_rate'] ?>%</b>
      <?= admin_delta($now['engaged_rate'], $before['engaged_rate'], $period, true) ?>
      <span class="hint">stayed 10s+, scrolled, clicked or opened a second page</span>
    </div>
    <div class="kpi">
      <span>Avg engaged time</span>
      <b><?= e(admin_duration($now['engaged_time'])) ?></b>
      <?= admin_delta($now['engaged_time'], $before['engaged_time'], $period) ?>
      <span class="hint">per engaged session</span>
    </div>
    <div class="kpi">
      <span>Reached out</span>
      <b><?= admin_num($now['reached']) ?></b>
      <?= admin_delta($now['reached'], $before['reached'], $period) ?>
      <span class="hint">form, email, social link or resume · <?= admin_num($now['contact']) ?> messages</span>
    </div>
  </section>

  <section class="card wide">
    <div class="card-head">
      <h2><?= $trend['unit'] === 'hour' ? 'Visits and page views per hour, today' : 'Visitors and page views per day' ?></h2>
      <div class="head-tools">
        <div class="legend">
          <span><i style="background:var(--s1)"></i><?= e($trend['series'][0]) ?></span>
          <span><i style="background:var(--s2)"></i><?= e($trend['series'][1]) ?></span>
          <span><i style="background:var(--faint)"></i><?= e($trend['series'][2]) ?></span>
        </div>
        <button type="button" class="toggle" id="trend-toggle" aria-pressed="false">Table</button>
      </div>
    </div>
    <div class="trend" id="trend"></div>
    <div class="table-wrap" id="trend-table" hidden>
      <table class="table">
        <thead><tr><th><?= $trend['unit'] === 'hour' ? 'Hour' : 'Day' ?></th><?php foreach ($trend['series'] as $name): ?><th class="r"><?= e($name) ?></th><?php endforeach; ?></tr></thead>
        <tbody>
          <?php foreach ($trend['points'] as $p): ?>
            <tr><td><?= e($trend['unit'] === 'hour' ? $p['label'] : date('D j M Y', strtotime($p['label']))) ?></td><td class="r"><?= admin_num($p['visitors']) ?></td><td class="r"><?= admin_num($p['views']) ?></td><td class="r"><?= admin_num($p['prev']) ?></td></tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    </div>
  </section>

  <div class="grid g-7-5">
    <section class="card">
      <?php $f = $overview['funnel']; $all = max(1, $f[0][2]); ?>
      <div class="card-head"><h2>From visit to contact</h2><span class="sub">share of <?= admin_num($f[0][2]) ?> sessions</span></div>
      <?php if (!$f[0][2]): ?>
        <p class="bars-empty">No sessions in this period.</p>
      <?php else: ?>
        <div class="funnel">
          <?php foreach ($f as $i => $step): ?>
            <?php
            $share = 100 * $step[2] / $all;
            $drop = $i && $f[$i - 1][2] ? (int)round(100 * (1 - $step[2] / $f[$i - 1][2])) : null;
            ?>
            <div class="step" tabindex="0">
              <div class="step-name"><?= e($step[0]) ?><small><?= e($step[1]) ?></small></div>
              <div class="step-track"><div class="step-fill" style="width:<?= round($share, 2) ?>%;background:var(--o<?= $i + 1 ?>)"></div></div>
              <div class="step-val"><b><?= $share < 10 && $share > 0 ? number_format($share, 1) : (int)round($share) ?>%</b><small><?= admin_num($step[2]) ?><?= $drop !== null ? ' · −' . $drop . '%' : '' ?></small></div>
            </div>
          <?php endforeach; ?>
        </div>
      <?php endif; ?>
    </section>
    <section class="card">
      <div class="card-head"><h2>Goals completed</h2><span class="sub">sessions that did it at least once</span></div>
      <?= admin_bars($overview['goals']) ?>
    </section>
  </div>

  <section class="card wide">
    <div class="card-head"><h2>Where visitors came from</h2><span class="sub">channels, ranked by visitors</span></div>
    <?php if (!$overview['channels']): ?>
      <p class="bars-empty">No sessions in this period.</p>
    <?php else: ?>
      <?php $top = max(1, $overview['channels'][0]['visitors']); ?>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Channel</th><th class="r">Visitors</th><th class="r">Engaged</th><th class="r">Avg engaged time</th><th class="r">Pages / session</th><th class="r">Reached out</th></tr></thead>
          <tbody>
            <?php foreach ($overview['channels'] as $c): ?>
              <tr>
                <td class="name"><?= e($c['channel']) ?><?php if ($c['hosts']): ?> <small class="muted"><?= e(implode(', ', $c['hosts'])) ?></small><?php endif; ?></td>
                <td class="r"><?= admin_num($c['visitors']) ?><span class="inbar" style="width:<?= round(70 * $c['visitors'] / $top) ?>px"></span></td>
                <td class="r"><?= (int)$c['engaged_rate'] ?>%</td>
                <td class="r"><?= e(admin_duration($c['engaged_time'])) ?></td>
                <td class="r"><?= e(number_format($c['pages'], 1)) ?></td>
                <td class="r"><?= admin_num($c['reached']) ?></td>
              </tr>
            <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    <?php endif; ?>
  </section>

  <div class="grid g2">
    <section class="card">
      <div class="card-head"><h2>Pages</h2><span class="sub">views, time on screen, how far people read</span></div>
      <?php if (!$overview['pages']): ?>
        <p class="bars-empty">No page views in this period.</p>
      <?php else: ?>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Page</th><th class="r">Views</th><th class="r">Avg time</th><th class="r">Read to end</th><th class="r">Left here</th></tr></thead>
            <tbody>
              <?php foreach ($overview['pages'] as $p): ?>
                <tr><td class="name"><?= e($p['label']) ?></td><td class="r"><?= admin_num($p['views']) ?></td><td class="r"><?= e(admin_duration($p['time'])) ?></td><td class="r"><?= $p['read_end'] === null ? '–' : (int)$p['read_end'] . '%' ?></td><td class="r"><?= (int)$p['exits'] ?>%</td></tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        </div>
      <?php endif; ?>
    </section>
    <section class="card">
      <div class="card-head"><h2>Case studies</h2><span class="sub">opened, read, acted on</span></div>
      <?php if (!$overview['cases']): ?>
        <p class="bars-empty">No case study was opened in this period.</p>
      <?php else: ?>
        <?php $top = max(1, $overview['cases'][0]['views']); ?>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Project</th><th class="r">Opened</th><th class="r">Avg time</th><th class="r">Read to end</th><th class="r">Demo / source</th></tr></thead>
            <tbody>
              <?php foreach ($overview['cases'] as $c): ?>
                <tr><td class="name" title="<?= e($c['slug']) ?>"><?= e($c['name']) ?></td><td class="r"><?= admin_num($c['views']) ?><span class="inbar" style="width:<?= round(50 * $c['views'] / $top) ?>px"></span></td><td class="r"><?= e(admin_duration($c['time'])) ?></td><td class="r"><?= (int)$c['read_end'] ?>%</td><td class="r"><?= admin_num($c['links']) ?></td></tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        </div>
      <?php endif; ?>
    </section>
  </div>

  <div class="grid g2">
    <section class="card">
      <div class="card-head"><h2>How far down the home page</h2><span class="sub">share of <?= admin_num($overview['sections']['visits']) ?> home visits</span></div>
      <?= $overview['sections']['visits'] ? admin_bars($overview['sections']['steps'], 100, true) : '<p class="bars-empty">No home visits in this period.</p>' ?>
    </section>
    <section class="card">
      <div class="card-head"><h2>When visitors come</h2><span class="sub">sessions by weekday and hour, visitor's own time</span></div>
      <?php
      $heat = $overview['heat'];
      $hmax = 0;
      foreach ($heat as $row) $hmax = max($hmax, max($row));
      $weekdays = array(1 => 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun');
      ?>
      <?php if (!$hmax): ?>
        <p class="bars-empty">No sessions in this period.</p>
      <?php else: ?>
        <div class="heat" id="heat" role="img" aria-label="Sessions by weekday and hour">
          <div></div>
          <?php for ($h = 0; $h < 24; $h++): ?><div class="hl"><?= $h % 6 === 0 ? $h : '' ?></div><?php endfor; ?>
          <?php foreach ($weekdays as $d => $name): ?>
            <div class="rl"><?= $name ?></div>
            <?php foreach ($heat[$d] as $h => $n): ?>
              <div class="c" tabindex="-1" data-tip="<?= $name ?> <?= sprintf('%02d:00', $h) ?>" data-v="<?= (int)$n ?>" style="background:color-mix(in oklab, var(--s1) <?= $n ? round(10 + 90 * $n / $hmax) : 4 ?>%, var(--surface))"></div>
            <?php endforeach; ?>
          <?php endforeach; ?>
        </div>
        <div class="scale"><span>Fewer</span><div></div><span>More (<?= admin_num($hmax) ?>)</span></div>
      <?php endif; ?>
    </section>
  </div>

  <?php $b = $overview['bot']; ?>
  <section class="card wide">
    <div class="card-head"><h2>SyncBot</h2><a class="link" href="<?= e($self) ?>?view=conversations&amp;days=<?= $days === 365 ? 0 : max(7, $days) ?>">Read the conversations →</a></div>
    <div class="stats">
      <div class="stat"><b><?= admin_num($b['chats']) ?></b><span>conversations</span></div>
      <div class="stat"><b><?= admin_num($b['questions']) ?></b><span>questions</span></div>
      <div class="stat"><b><?= $b['per_chat'] === null ? '–' : e(number_format($b['per_chat'], 1)) ?></b><span>questions per chat</span></div>
      <div class="stat"><b><?= $b['answered_rate'] === null ? '–' : (int)$b['answered_rate'] . '%' ?></b><span>answered</span></div>
      <div class="stat"><b><?= (int)$b['web_rate'] ?>%</b><span>used web search</span></div>
    </div>
    <div class="grid g3 flush">
      <div>
        <h3>What they ask about</h3>
        <?= admin_bars(array_map(function ($label, $n) { return array($label, $n); }, array_keys($b['topics']), $b['topics'])) ?>
      </div>
      <div>
        <h3>Most asked</h3>
        <?php if (!$b['top']): ?>
          <p class="bars-empty">No questions in this period.</p>
        <?php else: ?>
          <ol class="qlist">
            <?php foreach ($b['top'] as $q): ?>
              <li><span><?= e($q[0]) ?></span><em><?= admin_num($q[1]) ?></em></li>
            <?php endforeach; ?>
          </ol>
        <?php endif; ?>
      </div>
      <div>
        <h3>Answered by</h3>
        <?= admin_seg($b['models'], array('var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--faint)')) ?>
        <h3>How answers ended</h3>
        <?= admin_seg($b['outcomes'], array('var(--good)', 'var(--warn)', 'var(--danger)')) ?>
      </div>
    </div>
  </section>

  <?php $a = $overview['audience']; ?>
  <div class="grid g3">
    <section class="card">
      <div class="card-head"><h2>Visitors</h2></div>
      <h3 class="first">New and returning</h3>
      <?= admin_seg(array('New' => $a['new'], 'Returning' => $a['returning']), array('var(--s1)', 'var(--s2)')) ?>
      <h3>Device</h3>
      <?= admin_seg($a['devices'], array('var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--faint)')) ?>
    </section>
    <section class="card">
      <div class="card-head"><h2>Countries</h2><span class="sub">visitors</span></div>
      <?= admin_bars(array_map(function ($label, $n) { return array($label, $n); }, array_keys($a['countries']), $a['countries'])) ?>
    </section>
    <section class="card">
      <div class="card-head"><h2>Browsers and screens</h2><span class="sub">visitors</span></div>
      <?= admin_bars(array_map(function ($label, $n) { return array($label, $n); }, array_keys($a['browsers']), $a['browsers'])) ?>
      <h3>Screen widths</h3>
      <?= admin_bars(array_map(function ($label, $n) { return array($label, $n); }, array_keys($a['screens']), $a['screens'])) ?>
    </section>
  </div>

  <section class="card wide">
    <div class="card-head"><h2>Recent sessions</h2><span class="sub">each visit as a path through the site · open one for every step</span></div>
    <?php if (!$overview['recent']): ?>
      <p class="bars-empty">No sessions yet.</p>
    <?php else: ?>
      <div class="table-wrap">
        <table class="table sessions">
          <thead><tr><th>When</th><th>Visitor</th><th>From</th><th>Path</th><th class="r">Time</th><th>Outcome</th></tr></thead>
          <tbody>
            <?php foreach ($overview['recent'] as $s): ?>
              <tr class="row-link" data-href="<?= e($self) ?>?view=session&amp;key=<?= e(rawurlencode($s['session_key'])) ?>">
                <td class="muted"><a href="<?= e($self) ?>?view=session&amp;key=<?= e(rawurlencode($s['session_key'])) ?>"><?= e(admin_ago((int)$s['started_at'])) ?></a></td>
                <td><div class="who"><span class="mono"><?= e(substr($s['device_fingerprint'], -6)) ?><?= (int)$s['is_returning'] ? ' <span class="pill">returning</span>' : '' ?></span><small><?= e(trim(($s['country'] ?: 'Unknown') . ' · ' . ($s['device_type'] ?: 'Unknown'))) ?></small></div></td>
                <td><?= e($s['channel']) ?><?php if ($s['referrer_host']): ?><small class="muted block"><?= e($s['referrer_host']) ?></small><?php endif; ?></td>
                <td><?= admin_path($s['path']) ?></td>
                <td class="r"><?= e(admin_duration((int)$s['seconds'])) ?></td>
                <td><span class="pill <?= admin_outcome_class($s['outcome']) ?>"><?= e($s['outcome']) ?></span></td>
              </tr>
            <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    <?php endif; ?>
  </section>
<?php endif; ?>
