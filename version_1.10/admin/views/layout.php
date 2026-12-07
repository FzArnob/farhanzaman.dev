<?php
/**
 * The admin shell. Included by index.php with:
 * @var string $view, $self, $csrf, $content   current area, script URL, CSRF token, view file
 * @var array|null $flash                       one-time notice
 */
$nav = array(
    'insights' => array('Insights', 'M4 19V9M10 19V5M16 19v-7M22 19H2'),
    'content' => array('Content', 'M4 5h16M4 10h16M4 15h10M4 20h7'),
    'messages' => array('Messages', 'M4 5h16v11H9l-5 4V5z'),
);
?>
<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title><?= e($nav[$view][0]) ?> · Admin</title>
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
      <?php foreach ($nav as $id => $item): ?>
        <a href="<?= e($self) ?>?view=<?= e($id) ?>" class="<?= $view === $id ? 'is-on' : '' ?>">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="<?= e($item[1]) ?>" /></svg>
          <?= e($item[0]) ?>
        </a>
      <?php endforeach; ?>
    </nav>
    <div class="side-foot">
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
    <?php include $content; ?>
  </main>
  <script src="assets/admin.js"></script>
</body>

</html>
