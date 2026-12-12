/*
 * Writes src/site/styles/cursors.css from cursors.cjs.
 *
 *   npm run cursors
 *
 * Each look gets a --cur-<name> variable per cursor; the site's rules use
 * `cursor: var(--cur-pointer)` and so on, so switching the look switches
 * every cursor with it. Edit the shapes in cursors.cjs, then run this again.
 */
const fs = require('fs');
const path = require('path');
const { NAMES, css } = require('./cursors.cjs');

// The three base looks, then the looks built on them (after, so they win).
const LOOKS = [
  ['dark', ':root'],
  ['classic', "html[data-theme='classic']"],
  ['retro', "html[data-theme='retro']"],
  ...['blueprint', 'neon', 'pcb', 'bauhaus', 'aurora', 'anime', 'brutal'].map((look) => [look, `html[data-skin='${look}']`]),
];

// Only the cursors the site's styles use (cursor: var(--cur-...)), to keep the file small;
// add a name here when a rule starts using it.
const USED = ['default', 'pointer', 'text', 'progress', 'not-allowed', 'grab', 'grabbing', 'move', 'zoom-in'];
for (const name of USED) if (!NAMES.includes(name)) throw new Error(`no cursor named ${name}`);

const blocks = LOOKS.map(
  ([look, selector]) => `${selector} {\n${USED.map((name) => `  --cur-${name}: ${css(look, name)};`).join('\n')}\n}`
);

const out = `/*
 * Themed cursors, one set per look. Generated from scripts/cursors/cursors.cjs:
 * change the shapes there and run \`npm run cursors\`. Don't edit this file by hand.
 */

${blocks.join('\n\n')}

/* ------------------------------------------------- where each one shows */

html {
  cursor: var(--cur-default);
}
a[href],
button,
summary,
select,
label[for],
[role='button'],
[role='tab'],
input:is([type='checkbox'], [type='radio'], [type='range'], [type='submit'], [type='button'], [type='reset'], [type='file'], [type='color']) {
  cursor: var(--cur-pointer);
}
textarea,
[contenteditable='true'],
input:not([type='checkbox'], [type='radio'], [type='range'], [type='submit'], [type='button'], [type='reset'], [type='file'], [type='color'], [type='hidden']) {
  cursor: var(--cur-text);
}
:is(button, input, select, textarea):disabled {
  cursor: var(--cur-not-allowed);
}
[aria-busy='true'] {
  cursor: var(--cur-progress);
}
`;

const target = path.join(__dirname, '..', '..', 'src', 'site', 'styles', 'cursors.css');
fs.writeFileSync(target, out);
console.log(`wrote ${path.relative(process.cwd(), target)} (${(out.length / 1024).toFixed(1)} KB)`);
