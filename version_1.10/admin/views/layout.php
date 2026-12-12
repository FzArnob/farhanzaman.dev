<?php
/**
 * The admin shell. Included by index.php with:
 * @var string $view, $self, $csrf, $content   current area, script URL, CSRF token, view file
 * @var array|null $flash                       one-time notice
 * @var array|null $summary                     Rollup::refresh() status, on the analytics views
 * @var array $counts                           sidebar counts: conversations (7 days), messages
 */
$nav = array(
    'Analytics' => array(
        'overview' => array('Overview', 'M4 19V9M10 19V5M16 19v-7M22 19H2', null),
        'conversations' => array('Conversations', 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z', $counts['conversations'] ?? null),
    ),
    'Site' => array(
        'content' => array('Content', 'M4 5h16M4 10h16M4 15h10M4 20h7', null),
        'messages' => array('Messages', 'M4 5h16v11H9l-5 4V5z', $counts['messages'] ?? null),
    ),
);
$titles = array('overview' => 'Overview', 'conversations' => 'Conversations', 'session' => 'Visit', 'content' => 'Content', 'messages' => 'Messages');
$building = $summary && !$summary['ready'];
?>
<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title><?= e($titles[$view] ?? 'Admin') ?> · Admin</title>
  <link rel="icon" href="./assets/favicon.svg" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="assets/admin.css" />
</head>

<body>
  <aside class="side">
    <a class="brand" href="<?= e($self) ?>"><img src="./assets/favicon.svg" alt="" /> <span>Admin</span></a>
    <nav>
      <?php foreach ($nav as $group => $items): ?>
        <p><?= e($group) ?></p>
        <?php foreach ($items as $id => $item): ?>
          <a href="<?= e($self) ?>?view=<?= e($id) ?>" class="<?= $view === $id || ($view === 'session' && $id === 'overview') ? 'is-on' : '' ?>">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="<?= e($item[1]) ?>" /></svg>
            <?= e($item[0]) ?>
            <?php if ($item[2]): ?><em title="<?= $id === 'conversations' ? 'Begun in the last 7 days' : 'In the inbox' ?>"><?= (int)$item[2] ?></em><?php endif; ?>
          </a>
        <?php endforeach; ?>
      <?php endforeach; ?>
    </nav>
    <div class="side-foot">
      <?php if ($summary && $summary['ready'] && $summary['today_at']): ?>
        <span title="Each visit to the admin summarises whatever arrived since the last one">Up to date at <?= e(date('H:i', strtotime($summary['today_at']))) ?></span>
      <?php endif; ?>
      <a href="../" target="_blank" rel="noopener">Open the site ↗</a>
      <a href="<?= e($self) ?>?logout=1">Sign out</a>
    </div>
  </aside>

  <main class="main">
    <?php if (!empty($flash)): ?>
      <div class="banner <?= e($flash['type']) ?>">
        <?= e($flash['message']) ?>
        <?php if (!empty($flash['list'])): ?>
          <ul><?php foreach ($flash['list'] as $line): ?><li><?= e($line) ?></li><?php endforeach; ?></ul>
        <?php endif; ?>
      </div>
    <?php endif; ?>
    <?php if ($building): ?>
      <!-- Filled and driven by admin.js: one build step after another, then the data. -->
      <div class="banner warn building" id="build" data-csrf="<?= e($csrf) ?>" data-url="<?= e($self) ?>" data-reload="<?= $view === 'overview' ? '1' : '0' ?>"
        data-status="<?= e(json_encode($summary)) ?>" role="status" aria-live="polite">
        <div class="build-head"><b id="build-title">Building the daily summaries</b><span id="build-percent"><?= (int)$summary['percent'] ?>%</span></div>
        <div class="progress"><i id="build-bar" style="width:<?= (int)$summary['percent'] ?>%"></i></div>
        <p id="build-text" class="muted">Starting…</p>
        <p class="build-note">This happens once, after an update. Each step stays well inside the server's time limit; the data appears when it is done.</p>
      </div>
    <?php endif; ?>
    <?php include $content; ?>
  </main>
  <script src="assets/admin.js"></script>
</body>

</html>
