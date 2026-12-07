<?php
/**
 * @var array|null $insights  everything from Insights::all(), or null without a database
 * @var string|null $dbError
 * @var int $days
 * @var array|null $portfolio  for project names
 */
$names = array();
foreach (($portfolio['projects'] ?? array()) as $project) {
    $names[$project['slug']] = $project['name'];
}
$ranges = array(1 => 'Today', 7 => '7 days', 30 => '30 days', 90 => '90 days', 365 => 'Year');
?>
<header class="head">
  <div>
    <h1>Insights</h1>
    <p class="muted">Who visits, what they read, what they ask SyncBot, and where they leave.</p>
  </div>
  <div class="range" role="tablist" aria-label="Period">
    <?php foreach ($ranges as $value => $label): ?>
      <a role="tab" aria-selected="<?= $days === $value ? 'true' : 'false' ?>" class="<?= $days === $value ? 'is-on' : '' ?>" href="<?= e($self) ?>?view=insights&amp;days=<?= $value ?>"><?= e($label) ?></a>
    <?php endforeach; ?>
  </div>
</header>

<?php if ($dbError): ?>
  <div class="banner error"><?= e($dbError) ?></div>
<?php elseif ($insights): ?>
  <script id="insights-data" type="application/json"><?= json_encode(array('data' => $insights, 'names' => $names, 'days' => $days), JSON_HEX_TAG | JSON_HEX_AMP) ?></script>

  <section class="kpis" id="kpis"></section>

  <section class="card wide">
    <div class="card-head">
      <h2><?= $days === 1 ? 'Visitors and page views, per hour today' : 'Visitors and page views, per day' ?></h2>
      <div class="legend" id="trend-legend"></div>
    </div>
    <div class="trend" id="trend"></div>
  </section>

  <div class="grid">
    <section class="card">
      <div class="card-head"><h2>Pages</h2><span class="muted">page views</span></div>
      <div class="bars" id="pages"></div>
    </section>
    <section class="card">
      <div class="card-head"><h2>Case studies opened</h2><span class="muted">views</span></div>
      <div class="bars" id="projects"></div>
    </section>

    <section class="card">
      <div class="card-head"><h2>How far down the home page</h2><span class="muted" id="home-visits"></span></div>
      <div class="bars" id="sections"></div>
    </section>
    <section class="card">
      <div class="card-head"><h2>Scroll depth and time on page</h2></div>
      <div class="pair">
        <div><h3>Reached</h3><div class="bars" id="scroll"></div></div>
        <div><h3>Stayed</h3><div class="bars" id="time"></div></div>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h2>SyncBot</h2><span class="muted" id="agent-total"></span></div>
      <div class="agent-kinds" id="agent-kinds"></div>
      <h3>Most asked</h3>
      <ol class="questions" id="questions"></ol>
    </section>
    <section class="card">
      <div class="card-head"><h2>Models picked and agent actions</h2></div>
      <div class="pair">
        <div><h3>Models</h3><div class="bars" id="models"></div></div>
        <div><h3>Actions</h3><div class="bars" id="agent-actions"></div></div>
      </div>
      <h3>Looks switched to</h3>
      <div class="themes" id="themes"></div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Buttons and links</h2><span class="muted">clicks</span></div>
      <div class="bars" id="ctas"></div>
    </section>
    <section class="card">
      <div class="card-head"><h2>Where visitors came from</h2><span class="muted">visitors</span></div>
      <div class="bars" id="referrers"></div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Countries and cities</h2><span class="muted">visitors</span></div>
      <div class="pair">
        <div><div class="bars" id="countries"></div></div>
        <div><div class="bars" id="cities"></div></div>
      </div>
    </section>
    <section class="card">
      <div class="card-head"><h2>Devices</h2><span class="muted">visitors</span></div>
      <div class="pair three">
        <div><h3>Type</h3><div class="bars" id="devices"></div></div>
        <div><h3>Browser</h3><div class="bars" id="browsers"></div></div>
        <div><h3>System</h3><div class="bars" id="systems"></div></div>
      </div>
    </section>
  </div>

  <section class="card wide">
    <div class="card-head"><h2>Live activity</h2><span class="muted">latest 60 events</span></div>
    <div class="table-wrap">
      <table class="feed" id="recent">
        <thead><tr><th>When</th><th>Visitor</th><th>Page</th><th>What</th><th>Detail</th><th>From</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
  </section>
<?php endif; ?>
