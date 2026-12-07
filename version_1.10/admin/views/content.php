<?php
/**
 * @var array|null $portfolio
 * @var string $loadError
 * @var array $sections   name => purpose
 * @var string $section   the open section
 * @var string|null $draft JSON kept from a rejected save
 */
$value = $portfolio[$section] ?? null;
$isList = is_array($value) && ($value === array() || array_keys($value) === range(0, count($value) - 1));
$json = $draft ?? $store->sectionJson($section);
?>
<header class="head">
  <div>
    <h1>Content</h1>
    <p class="muted">Everything the site shows comes from <code>data/portfolio.json</code>. Every save keeps a backup of the previous version.</p>
  </div>
  <a class="button" href="../data/portfolio.json" target="_blank" rel="noopener">View the file ↗</a>
</header>

<?php if ($loadError): ?>
  <div class="banner error"><?= e($loadError) ?></div>
<?php else: ?>
  <div class="content">
    <nav class="sections" aria-label="Sections">
      <?php foreach ($sections as $name => $purpose): ?>
        <?php if (!array_key_exists($name, $portfolio)) continue; ?>
        <?php $v = $portfolio[$name]; $count = is_array($v) && array_keys($v) === range(0, count($v) - 1) ? count($v) : null; ?>
        <a href="<?= e($self) ?>?view=content&amp;section=<?= e($name) ?>" class="<?= $name === $section ? 'is-on' : '' ?>">
          <b><?= e(ucfirst(str_replace('_', ' ', $name))) ?></b>
          <?php if ($count !== null): ?><small><?= $count ?></small><?php endif; ?>
        </a>
      <?php endforeach; ?>
    </nav>

    <form class="editor card" method="post" id="editor" data-list="<?= $isList ? '1' : '0' ?>">
      <input type="hidden" name="action" value="save_section" />
      <input type="hidden" name="csrf" value="<?= e($csrf) ?>" />
      <input type="hidden" name="section" value="<?= e($section) ?>" />

      <div class="card-head">
        <div>
          <h2><?= e(ucfirst(str_replace('_', ' ', $section))) ?></h2>
          <p class="muted"><?= e($sections[$section]) ?></p>
        </div>
        <div class="editor-actions">
          <span class="status" id="status" aria-live="polite"></span>
          <button type="submit" class="button primary">Save</button>
        </div>
      </div>

      <?php if ($draft !== null): ?>
        <p class="banner warn">This is the text you tried to save. Fix it and save again, or <a href="<?= e($self) ?>?view=content&amp;section=<?= e($section) ?>">reload the saved version</a>.</p>
      <?php endif; ?>

      <?php if ($isList): ?>
        <div class="items" id="items"></div>
        <div class="items-foot">
          <button type="button" class="button" id="add-item">+ Add an item</button>
          <span class="muted">New items start as a copy of the first one, with the text cleared.</span>
        </div>
      <?php endif; ?>

      <textarea name="json" id="json" class="code <?= $isList ? 'hidden' : '' ?>" spellcheck="false" rows="28"><?= e($json) ?></textarea>
    </form>
  </div>
<?php endif; ?>
