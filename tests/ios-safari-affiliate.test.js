const test = require('node:test');
const assert = require('node:assert/strict');
const { __testUtils } = require('../api/index');

test('Shopee Safari uses opaanlp tracking', () => {
  const config = __testUtils.buildOverlayLaunchConfig('https://shopee.vn/product/37251933/591989399');
  assert.match(config.direct_ios_browser_url, /opaanlp/);
});

test('Persisted Shopee stages upgrade Safari from product URL to opaanlp', () => {
  const config = __testUtils.normalizeArticleFunnelPreviewConfig({
    stages: [
      {
        stage_key: '3s',
        target_url: 'https://shopee.vn/product/37251933/591989399',
        direct_platform: 'shopee',
        direct_web_url: 'https://shopee.vn/product/37251933/591989399',
        direct_ios_fb_url:
          'https://shopee.vn/opaanlp/37251933/591989399?__mobile__=1',
        direct_ios_browser_url:
          'https://shopee.vn/product/37251933/591989399',
      },
    ],
  });
  assert.match(config.stages[0].direct_ios_browser_url, /opaanlp/);
});

test('TikTok Safari uses saved VT affiliate', () => {
  const vtUrl = 'https://vt.tiktok.com/ZS9aPshNwWN8M-JAhc6/';
  const config = __testUtils.applyArticleFunnelStageDirectOverrides(
    { stage_key: '20s' },
    __testUtils.buildOverlayLaunchConfig(
      'https://www.tiktok.com/view/product/1731525078913942775?share_app_id=1180',
    ),
    { popup20sAndroidUrl: vtUrl },
  );
  assert.equal(config.direct_ios_browser_url, vtUrl);
});
