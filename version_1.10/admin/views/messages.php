<?php
/**
 * @var array $messages
 * @var string|null $dbError
 */
?>
<header class="head">
  <div>
    <h1>Messages</h1>
    <p class="muted">Sent through the contact form, newest first.</p>
  </div>
</header>
<?php if ($dbError): ?>
  <div class="banner error"><?= e($dbError) ?></div>
<?php elseif (!$messages): ?>
  <div class="empty card">No messages yet. They appear here as soon as someone writes.</div>
<?php else: ?>
  <div class="messages">
    <?php foreach ($messages as $m): ?>
      <article class="card message">
        <header>
          <div>
            <h2><?= e($m['name']) ?></h2>
            <a href="mailto:<?= e($m['email']) ?>?subject=<?= rawurlencode('Re: ' . $m['subject']) ?>"><?= e($m['email']) ?></a>
          </div>
          <time class="muted"><?= e(date('j M Y, H:i', strtotime($m['created']))) ?></time>
        </header>
        <p class="subject"><?= e($m['subject']) ?></p>
        <p class="body"><?= nl2br(e($m['message'])) ?></p>
        <footer>
          <a class="button primary" href="mailto:<?= e($m['email']) ?>?subject=<?= rawurlencode('Re: ' . $m['subject']) ?>">Reply</a>
          <form method="post" onsubmit="return confirm('Archive this message?');">
            <input type="hidden" name="action" value="archive_message" />
            <input type="hidden" name="csrf" value="<?= e($csrf) ?>" />
            <input type="hidden" name="id" value="<?= (int)$m['id'] ?>" />
            <button type="submit" class="button">Archive</button>
          </form>
        </footer>
      </article>
    <?php endforeach; ?>
  </div>
<?php endif; ?>
