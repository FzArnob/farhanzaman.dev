<?php
/**
 * @var array $list      Conversations::list(): chats, next
 * @var array|null $thread
 * @var int $range       days, 0 for all time
 * @var string $filter, $query, $before, $self
 * @var string|null $dbError
 */
$ranges = array(7 => '7 days', 30 => '30 days', 90 => '90 days', 0 => 'All');
$filters = array('all' => 'All', 'web' => 'Web search', 'error' => 'Had an error', 'returning' => 'Returning visitor');
$base = array('view' => 'conversations', 'days' => $range, 'filter' => $filter, 'q' => $query);
$url = function (array $change) use ($self, $base) {
    $params = array_filter(array_merge($base, $change), function ($v) {
        return $v !== '' && $v !== null && $v !== 'all';
    });
    return $self . '?' . http_build_query($params);
};
$selected = $thread['chat_id'] ?? null;
?>
<header class="head">
  <div>
    <h1>Conversations</h1>
    <p class="muted">Every SyncBot chat in full, newest first.</p>
  </div>
</header>

<form class="filters" method="get" action="<?= e($self) ?>">
  <input type="hidden" name="view" value="conversations" />
  <input type="hidden" name="days" value="<?= (int)$range ?>" />
  <?php if ($filter !== 'all'): ?><input type="hidden" name="filter" value="<?= e($filter) ?>" /><?php endif; ?>
  <div class="range" role="tablist" aria-label="Period">
    <?php foreach ($ranges as $value => $label): ?>
      <a role="tab" aria-selected="<?= $range === $value ? 'true' : 'false' ?>" class="<?= $range === $value ? 'is-on' : '' ?>" href="<?= e($url(array('days' => $value))) ?>"><?= e($label) ?></a>
    <?php endforeach; ?>
  </div>
  <input class="search" type="search" name="q" value="<?= e($query) ?>" placeholder="Search questions and answers" aria-label="Search questions and answers" />
  <div class="chips">
    <?php foreach ($filters as $value => $label): ?>
      <a class="chip<?= $filter === $value ? ' is-on' : '' ?>" href="<?= e($url(array('filter' => $value))) ?>"><?= e($label) ?></a>
    <?php endforeach; ?>
  </div>
</form>

<?php if ($dbError): ?>
  <div class="banner error"><?= e($dbError) ?></div>
<?php elseif (!$list['chats'] && $before === ''): ?>
  <div class="empty card"><?= $query !== '' || $filter !== 'all' ? 'No conversation matches.' : 'No conversations in this period. They appear here as visitors talk to SyncBot.' ?></div>
<?php else: ?>
  <div class="convo">
    <section class="card clist-card">
      <div class="clist">
        <?php $lastDay = ''; ?>
        <?php foreach ($list['chats'] as $c): ?>
          <?php
          $day = date('Y-m-d', strtotime($c['last_at']));
          $dayLabel = $day === date('Y-m-d') ? 'Today' : ($day === date('Y-m-d', strtotime('-1 day')) ? 'Yesterday' : date('j M Y', strtotime($day)));
          ?>
          <?php if ($day !== $lastDay): $lastDay = $day; ?><div class="cday"><?= e($dayLabel) ?></div><?php endif; ?>
          <a class="citem<?= $c['chat_id'] === $selected ? ' is-on' : '' ?>" href="<?= e($url(array('chat' => $c['chat_id'], 'before' => $before))) ?>">
            <b><?= e($c['title'] !== '' ? $c['title'] : 'Untitled chat') ?></b>
            <p><span class="mono"><?= e(substr($c['device_fingerprint'], -6)) ?></span><span><?= e(implode(' · ', array_filter(array($c['country'] ?: null, $c['device_type'] ?: null, $c['channel'])))) ?></span><span><?= e(date('H:i', strtotime($c['last_at']))) ?></span></p>
            <p>
              <span class="pill"><?= (int)$c['questions'] ?> question<?= (int)$c['questions'] === 1 ? '' : 's' ?></span>
              <?php if ($c['model']): ?><span class="pill"><?= e($c['model']) ?></span><?php endif; ?>
              <?php if ($c['web']): ?><span class="pill">web search</span><?php endif; ?>
              <?php if ($c['error']): ?><span class="pill bad">error</span><?php endif; ?>
              <?php if ($c['returning']): ?><span class="pill">returning</span><?php endif; ?>
            </p>
          </a>
        <?php endforeach; ?>
        <div class="clist-foot">
          <?php if ($before !== ''): ?><a class="button" href="<?= e($url(array('before' => ''))) ?>">Newest</a><?php endif; ?>
          <?php if ($list['next']): ?><a class="button" href="<?= e($url(array('before' => $list['next']))) ?>">Older →</a><?php endif; ?>
        </div>
      </div>
    </section>

    <section class="card thread-card">
      <?php if (!$thread): ?>
        <p class="bars-empty">Choose a conversation.</p>
      <?php else: ?>
        <div class="thread-head">
          <div>
            <h2><?= e($thread['title'] !== '' ? $thread['title'] : 'Untitled chat') ?></h2>
            <div class="facts">
              <span class="pill">visitor&nbsp;<span class="mono"><?= e(substr($thread['device_fingerprint'], -6)) ?></span></span>
              <?php $where = array_filter(array(trim($thread['city'] . ($thread['city'] && $thread['country'] ? ', ' : '') . $thread['country']), $thread['device_type'], $thread['browser_name'], $thread['channel'])); ?>
              <?php if ($where): ?><span class="pill"><?= e(implode(' · ', $where)) ?></span><?php endif; ?>
              <?php if ((int)$thread['returning_visitor']): ?><span class="pill">returning</span><?php endif; ?>
              <span class="pill"><?= count($thread['messages']) ?> messages</span>
              <span class="pill"><?= e(date('j M Y, H:i', strtotime($thread['started']))) ?></span>
            </div>
          </div>
          <?php if ($thread['session_id']): ?>
            <a class="link" href="<?= e($self) ?>?view=session&amp;key=<?= e(rawurlencode('s:' . $thread['session_id'])) ?>">See this visit →</a>
          <?php endif; ?>
        </div>
        <div class="thread">
          <?php $askedAt = null; ?>
          <?php foreach ($thread['messages'] as $m): ?>
            <?php
            $at = (float)$m['at'];
            // An answer's time: from the question just before it.
            $took = $m['role'] === 'bot' && $askedAt !== null ? max(0.0, $at - $askedAt) : null;
            $askedAt = $m['role'] === 'user' ? $at : null;
            $meta = $m['meta'];
            ?>
            <div class="msg <?= $m['role'] ?><?= $m['outcome'] === 'error' ? ' err' : '' ?>">
              <div class="bubble"><?= $m['role'] === 'bot' ? admin_markdown($m['body']) : nl2br(e($m['body'])) ?></div>
              <?php if (!empty($meta['sources'])): ?>
                <div class="sources">
                  <?php foreach ($meta['sources'] as $source): ?>
                    <a href="<?= e($source['url']) ?>" target="_blank" rel="noopener noreferrer nofollow" title="<?= e($source['url']) ?>"><?= e($source['title']) ?> ↗</a>
                  <?php endforeach; ?>
                </div>
              <?php endif; ?>
              <?php if (!empty($meta['followups'])): ?>
                <div class="follow"><?php foreach ($meta['followups'] as $f): ?><span><?= e($f) ?></span><?php endforeach; ?></div>
              <?php endif; ?>
              <div class="meta">
                <span><?= e(date('H:i:s', strtotime($m['created']))) ?></span>
                <?php if ($m['role'] === 'user' && $m['ask_kind'] && $m['ask_kind'] !== 'ASK'): ?><span class="pill"><?= $m['ask_kind'] === 'WEB' ? 'web search on' : 'suggested follow-up' ?></span><?php endif; ?>
                <?php if ($m['model']): ?><span>· <?= e($m['model']) ?></span><?php endif; ?>
                <?php if ($took !== null && $took < 600): ?><span>· <?= e(number_format($took, 1)) ?>s</span><?php endif; ?>
                <?php if ((int)$m['web']): ?><span class="pill">searched the web</span><?php endif; ?>
                <?php if ($m['outcome'] === 'error'): ?><span class="pill bad">error</span><?php elseif ($m['outcome'] === 'stopped'): ?><span class="pill warn">stopped by visitor</span><?php endif; ?>
              </div>
            </div>
          <?php endforeach; ?>
        </div>
      <?php endif; ?>
    </section>
  </div>
<?php endif; ?>
