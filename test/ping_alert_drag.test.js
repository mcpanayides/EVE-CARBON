// The ping-alert popup is dragged by its whole body (-webkit-app-region: drag),
// with the buttons cut out as no-drag. Chromium hands Electron the regions in
// page order and each one is laid over the last, so anything that comes AFTER
// the buttons and inherits the body's drag covers them again. body::after did
// exactly that: Join, Dismiss, the close X and the comms and formup buttons all
// started a window drag instead of a click (measured with WM_NCHITTEST).
// Playwright cannot see this — its clicks skip Windows' hit test — so the rule
// is guarded here instead.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', 'ping-alert.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');

test('the ping alert body is still the drag handle', () => {
  const body = css.match(/(^|\n)\s*body\s*\{([^}]*)\}/);
  assert.ok(body, 'a body rule exists');
  assert.match(body[2], /-webkit-app-region:\s*drag/);
});

test('nothing painted as a body pseudo-element can cover the no-drag buttons', () => {
  const pseudo = css.match(/body::(before|after)\s*[,{][^}]*content\s*:/g) || [];
  assert.deepStrictEqual(pseudo, [], 'move decorative layers to html::before/::after');
});

test('every button in the popup is cut out of the drag area', () => {
  for (const cls of ['close-btn', 'dismiss-btn', 'join-btn', 'formup-nav-btn', 'comms-nav-btn']) {
    const rule = css.match(new RegExp(`\\.${cls}\\s*\\{([^}]*)\\}`));
    assert.ok(rule, `.${cls} has a rule`);
    assert.match(rule[1], /-webkit-app-region:\s*no-drag/, `.${cls} is no-drag`);
  }
});
