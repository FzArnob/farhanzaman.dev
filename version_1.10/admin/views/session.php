<?php
/**
 * One visit, step by step.
 * @var array|null $visit   Conversations::session(): key, summary, events, chats
 * @var array $names        project slug => name
 * @var string $self
 * @var string|null $dbError
 */
$what = function (array $e) use ($names): string {
    $f = $e['feature_tag'];
    $a = $e['activity_tag'];
    $x = (string)$e['action_tag'];
    if ($a === 'PAGE_VIEW') return 'Opened the page';
    if ($f === 'SECTION') return 'Saw section ' . ucfirst(strtolower(str_replace('_', ' ', $x)));
    if ($a === 'SCROLL') return 'Scrolled to ' . ($e['event_value'] ?? preg_replace('/\D+/', '', $x)) . '%';
    if ($a === 'LEAVE') return 'Left or hid the page after ' . admin_duration($e['event_value'] !== null ? (int)$e['event_value'] : null);
    if ($a === 'ASK') return 'Asked SyncBot';
    if ($f === 'PROJECT_LINK') return 'Opened a project link';
    if ($f === 'RESUME') return 'Opened the resume';
    if ($f === 'CONTACT_FORM') return $x === 'SENT' ? 'Sent the contact form' : 'Contact form failed';
    $things = array(
        'NAV' => 'the menu', 'CTA' => 'a button', 'PROJECT' => 'a project', 'SOCIAL' => 'a contact or social link',
        'THEME' => 'the look picker', 'AGENT' => 'SyncBot', 'FILTER' => 'a filter', 'ART_ITEM' => 'an artwork',
        'GAMING_VIDEO' => 'a video',
    );
    if ($a === 'CLICK' && isset($things[$f])) return 'Clicked ' . $things[$f];
    return ucfirst(strtolower(str_replace('_', ' ', $f))) . ' · ' . strtolower($a);
};
?>
<header class="head">
  <div>
    <h1>Visit</h1>
    <p class="muted">Every step of one visit, in order. <a href="<?= e($self) ?>?view=overview">← Overview</a></p>
  </div>
</header>

<?php if ($dbError): ?>
  <div class="banner error"><?= e($dbError) ?></div>
<?php elseif (!$visit): ?>
  <div class="empty card">This visit is not in the records.</div>
<?php else: ?>
  <?php
  $s = $visit['summary'];
  $first = $visit['events'][0] ?? null;
  ?>
  <section class="card wide">
    <div class="facts big">
      <?php if ($first): ?>
        <span class="pill">visitor&nbsp;<span class="mono"><?= e(substr($first['device_fingerprint'], -6)) ?></span></span>
        <?php $where = trim($first['city'] . ($first['city'] && $first['country'] ? ', ' : '') . $first['country']); ?>
        <?php if ($where): ?><span class="pill"><?= e($where) ?></span><?php endif; ?>
        <span class="pill"><?= e(implode(' · ', array_filter(array($first['device_type'], $first['browser_name'], $first['operating_system'], $first['screen_resolution'], $first['language'])))) ?></span>
      <?php endif; ?>
      <?php if ($s): ?>
        <span class="pill"><?= e($s['channel']) ?><?= $s['referrer_host'] ? ' · ' . e($s['referrer_host']) : '' ?><?= $s['campaign'] ? ' · ' . e($s['campaign']) : '' ?></span>
        <span class="pill"><?= e(date('j M Y, H:i', (int)$s['started_unix'])) ?></span>
        <span class="pill"><?= e(admin_duration((int)$s['seconds'])) ?> · <?= (int)$s['pages'] ?> page<?= (int)$s['pages'] === 1 ? '' : 's' ?></span>
        <?php if ((int)$s['is_returning']): ?><span class="pill">returning</span><?php endif; ?>
        <span class="pill <?= admin_outcome_class($s['outcome']) ?>"><?= e($s['outcome']) ?></span>
      <?php else: ?>
        <span class="pill">not summarised yet: it joins the Overview on the next visit to the admin</span>
      <?php endif; ?>
    </div>
    <?php if ($s): ?><div class="session-path"><?= admin_path(json_decode($s['path'], true) ?: array()) ?></div><?php endif; ?>
    <?php if ($visit['chats']): ?>
      <p class="session-chats">SyncBot in this visit:
        <?php foreach ($visit['chats'] as $c): ?>
          <a href="<?= e($self) ?>?view=conversations&amp;days=0&amp;chat=<?= e(rawurlencode($c['chat_id'])) ?>"><?= e($c['title'] ?: 'Untitled chat') ?></a>
        <?php endforeach; ?>
      </p>
    <?php endif; ?>
  </section>

  <section class="card wide">
    <div class="card-head"><h2>Steps</h2><span class="sub"><?= count($visit['events']) ?> actions</span></div>
    <div class="table-wrap tall">
      <table class="table feed">
        <thead><tr><th>Time</th><th>Page</th><th>What</th><th>Detail</th></tr></thead>
        <tbody>
          <?php $start = $first ? (int)$first['at'] : 0; ?>
          <?php foreach ($visit['events'] as $e): ?>
            <?php
            $page = Rollup::pageLabel($e['page_tag']);
            if (($e['page_tag'] === 'CASE_STUDY') && preg_match('#^/work/([a-z0-9-]+)#', (string)$e['page_path'], $m)) $page = $names[$m[1]] ?? $m[1];
            $offset = (int)$e['at'] - $start;
            ?>
            <tr>
              <td class="mono muted"><?= e(date('H:i:s', (int)$e['at'])) ?> <small>+<?= e(admin_duration($offset)) ?></small></td>
              <td><?= e($page) ?></td>
              <td><?= e($what($e)) ?></td>
              <td class="detail" title="<?= e($e['action_tag']) ?>"><?= e($e['action_tag']) ?></td>
            </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    </div>
  </section>
<?php endif; ?>
