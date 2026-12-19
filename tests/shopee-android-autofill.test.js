const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Shopee Android autofill derives the intent from opaanlp tracking', () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, '..', 'api', 'templates', 'admin-article-funnel-lab.html'),
    'utf8',
  );

  assert.match(
    templateHtml,
    /const shopeeAndroidTarget =\s+buildShopeeIosInAppWebUrl\(shopeeProductUrl\) \|\| shopeeProductUrl/s,
  );
  assert.match(
    templateHtml,
    /buildAndroidIntentUrl\(\s+shopeeAndroidTarget,/s,
  );
});

test('Shopee Android autofill upgrades the stale generated product intent', () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, '..', 'api', 'templates', 'admin-article-funnel-lab.html'),
    'utf8',
  );

  assert.match(
    templateHtml,
    /currentShopeeAndroidLink = String\(\s*state\.popup3sAndroidUrl \|\| ''\s*,?\s*\)\.trim\(\)/s,
  );
  assert.match(templateHtml, /shouldHydrateShopeeAndroid &&/);
  assert.ok(
    templateHtml.includes(
      String.raw`/^intent:\/\/shopee\.vn\/product\//i.test(currentShopeeAndroidLink)`,
    ),
  );
});
