<?php
/**
 * @var array $messages
 * @var string|null $dbError
 * @var string $self, $csrf
 */
$discord = Notifier::configured();
?>
<header class="head">
  <div>
    <h1>Messages</h1>
    <p class="muted">Sent through the contact form, newest first.</p>
  </div>
  <form method="post" class="notify-test">
    <input type="hidden" name="action" value="test_notification" />
    <input type="hidden" name="csrf" value="<?= e($csrf) ?>" />
    <span class="pill <?= $discord ? 'good' : 'warn' ?>"><?= $discord ? 'Discord notifications on' : 'Discord notifications off' ?></span>
    <button type="submit" class="button">Send a test notification</button>
  </form>
</header>
<?php if (!$discord): ?>
  <div class="banner warn">New messages can notify you on Discord: create a webhook in a private channel (Channel settings › Integrations › Webhooks), then put its URL in <code>backend/config/configSecrets.php</code> (copy <code>configSecrets.example.php</code>).</div>
<?php endif; ?>
<?php if ($dbError): ?>
  <div class="banner error"><?= e($dbError) ?></div>
<?php elseif (!$messages): ?>
  <div class="empty card">No messages yet. They appear here as soon as someone writes.</div>
<?php else: ?>
  <div class="messages">
    <?php foreach ($messages as $m): ?>
      <?php
      $state = (int)($m['notified'] ?? 0);
      $note = $state === MessageModel::SENT ? array('good', 'Notified on Discord')
          : ($state === MessageModel::COVERED ? array('good', 'In a busy hour’s Discord note')
          : (strtotime($m['created']) > time() - 86400 ? array('warn', 'Discord notification waiting') : array('', 'Not notified')));
      ?>
      <article class="card message">
        <header>
          <div>
            <h2><?= e($m['name']) ?></h2>
            <a href="mailto:<?= e($m['email']) ?>?subject=<?= rawurlencode('Re: ' . $m['subject']) ?>"><?= e($m['email']) ?></a>
          </div>
          <div class="message-meta">
            <time class="muted"><?= e(date('j M Y, H:i', strtotime($m['created']))) ?></time>
            <?php if ($discord || $state !== MessageModel::PENDING): ?><span class="pill <?= $note[0] ?>"><?= e($note[1]) ?></span><?php endif; ?>
          </div>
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
