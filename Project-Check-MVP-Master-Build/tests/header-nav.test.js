'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const PAGES = { 'index.html': 'home', 'pricing.html': 'pricing', 'stage-2.html': 'stage-2', 'terms.html': null, 'privacy.html': null };
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const between = (html, open, close) => {
  const a = html.indexOf(open);
  assert.ok(a >= 0, `missing ${open}`);
  const b = html.indexOf(close, a);
  assert.ok(b > a, `missing ${close}`);
  return html.slice(a, b + close.length);
};

for (const [file, current] of Object.entries(PAGES)) {
  test(`${file}: top header navigation`, () => {
    const html = read(file);
    const header = between(html, '<header class="topbar">', '</header>');
    const nav = between(header, '<nav class="topbar-nav"', '</nav>');
    assert.match(nav, /aria-label="Primary navigation"/);
    assert.match(nav, /<a href="\/" data-route="home"[^>]*>Home<\/a>/);
    assert.match(nav, /<a href="\/pricing" data-route="pricing"[^>]*>Pricing<\/a>/);
    assert.match(nav, /<a href="\/stage-2"(?! data-route)[^>]*>Stage 2<\/a>/);
    assert.match(nav, /<button type="button" id="topbarSignIn">Sign in<\/button>/);
    assert.match(nav, /<button type="button" id="topbarSignOut" hidden>Sign out<\/button>/);
    assert.ok(!/nofollow|href="#|\/terms|\/privacy/.test(header), 'no hash, nofollow, terms or privacy in header');
    assert.ok(nav.indexOf('id="topbarSignOut"') < header.indexOf('id="quickActionBtn"'), 'nav sits before the green button');
    assert.match(header, /id="menuBtn"/);
    assert.match(header, /<a href="\/" class="brand" data-route="home" aria-label="Project Check — Home">\s*<img class="brand-logo"/);
    assert.ok(!/<h1/.test(header));
    assert.ok(!/<header class="seo-header"/.test(html), 'only one header');
  });

  test(`${file}: drawer menu`, () => {
    const html = read(file);
    const drawer = between(html, '<nav class="drawer-nav"', '</nav>');
    assert.match(drawer, /aria-label="Site menu"/);
    assert.match(drawer, /<a href="\/stage-2" id="drawerStage2" data-drawer-route="stage-2"[^>]*>Stage 2<\/a>/);
    assert.ok(drawer.indexOf('id="drawerPricing"') < drawer.indexOf('id="drawerStage2"'), 'Stage 2 follows Pricing');
    assert.ok(!/\/terms|\/privacy/.test(drawer));
  });

  test(`${file}: static aria-current`, () => {
    const html = read(file);
    const nav = between(html, '<nav class="topbar-nav"', '</nav>');
    const drawer = between(html, '<nav class="drawer-nav"', '</nav>');
    const label = { home: 'Home', pricing: 'Pricing', 'stage-2': 'Stage 2' };
    for (const [key, text] of Object.entries(label)) {
      const re = new RegExp(`<a [^>]*aria-current="page"[^>]*>${text}</a>`);
      assert.equal(re.test(nav), current === key, `${file} desktop ${text}`);
      assert.equal(re.test(drawer), current === key, `${file} drawer ${text}`);
    }
    if (!current) {
      assert.ok(!/aria-current/.test(nav) && !/aria-current/.test(drawer));
    }
  });
}

test('footers keep their Footer navigation label', () => {
  assert.match(read('index.html'), /aria-label="Footer navigation"/);
  assert.match(read('stage-2.html'), /aria-label="Footer navigation"/);
});

test('stage-2.html loads the shell scripts and keeps static content', () => {
  const html = read('stage-2.html');
  assert.match(html, /<body data-page="stage-2"/);
  assert.ok(!/id="app"/.test(html));
  assert.match(html, /<main id="main">/);
  assert.match(html, /<script src="app\.js/);
  assert.match(html, /id="siteDrawer"/);
});
