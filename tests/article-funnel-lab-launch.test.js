const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

test("admin article funnel lab keeps TikTok popup 20s on direct launch instead of route-first handling", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(
    templateHtml,
    /function shouldUseOverlayLaunchRoute\(stageKey, targetUrl, routeLaunchUrl\) \{\s+return false;\s+\}/s,
  );
  assert.match(
    templateHtml,
    /const routeLaunchUrl = String\(\s+getOverlayLaunchUrl\(stageKey\) \|\| "",\s+\)\.trim\(\);\s+if \(\s+shouldUseOverlayLaunchRoute\(\s+stageKey,\s+targetUrl,\s+routeLaunchUrl,\s+\)\s+\) \{\s+closeOverlay\(stageKey\);\s+window\.location\.href = routeLaunchUrl;\s+return;\s+\}/s,
  );
  assert.match(
    templateHtml,
    /function navigateWindowLocation\(targetUrl, options = \{\}\)/,
  );
  assert.match(
    templateHtml,
    /function getTikTokInAppDirectAppTarget\(launchConfig\) \{\s+const directAppTarget = String\(\s+launchConfig\?\.direct_ios_url \|\| launchConfig\?\.direct_app_url \|\| "",\s+\)\.trim\(\);/s,
  );
  assert.match(
    templateHtml,
    /const directAppTarget =\s+isInApp &&\s+!\(isPopup20s && isTikTokOneLinkUrl\(launchConfig\.direct_ios_fb_url\)\)\s+\? getTikTokInAppDirectAppTarget\(launchConfig\)\s+: "";/s,
  );
});

test("embedded article funnel lab exposes a copyable public preview link without publishing", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.doesNotMatch(
    templateHtml,
    /body\.embed-mode #generatePreviewLinkBtn,\s*\r?\n\s*body\.embed-mode #publishShortLinkBtn/,
  );
  assert.match(
    templateHtml,
    /document\s*\.getElementById\("generatePreviewLinkBtn"\)\s*\.addEventListener\("click", async \(\) => \{[\s\S]*?createPublicPreviewLink\(\)[\s\S]*?navigator\.clipboard\.writeText\(generatedPreviewUrl\)/,
  );
});

test("admin article funnel lab supports saved popup 3s opaanlp overrides and share preview uploads", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(templateHtml, /id="popup3sIosFbInput"/);
  assert.match(templateHtml, /id="popup3sAndroidInput"/);
  assert.match(templateHtml, /id="popup20sAndroidInput"/);
  assert.match(templateHtml, /popup_20s_android_url: state.popup20sAndroidUrl.trim()/);
  assert.match(templateHtml, /data-asset-upload-trigger="shareImage"/);
  assert.match(templateHtml, /data-asset-upload-input="shareImage"/);
  assert.match(
    templateHtml,
    /<label for="descriptionInput">[\s\S]*?<label for="shareImageInput">/s,
  );
  assert.doesNotMatch(templateHtml, /applyValue\("shareImage"\)/);
  assert.match(
    templateHtml,
    /popup3sIosFbUrl:\s*String\(\s*source\.popup3sIosFbUrl \|\|/s,
  );
  assert.match(
    templateHtml,
    /popup_3s_ios_fb_url:\s*state\.popup3sIosFbUrl\.trim\(\)/,
  );
  assert.match(
    templateHtml,
    /const stage3sIosFbFallback =\s+stage3sDirectPlatform === "shopee"\s+&&\s+stage3sDirectIosFbUrl\s+&&\s+stage3sDirectIosFbUrl !== stage3sTarget/s,
  );
  assert.match(
    templateHtml,
    /normalizedStageKey === "3s"\s+&&\s+String\(launchConfig\.direct_platform \|\| ""\)\.trim\(\) === "shopee"/s,
  );
  assert.match(
    templateHtml,
    /direct_ios_fb_url:\s*(?:iosInAppOverride|effectiveIosTrackingUrl)/,
  );
});

test("admin article funnel lab only restores popup 3s iOS FB override from Shopee stage data", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(
    templateHtml,
    /const stage3sDirectPlatform = String\(\s+stage3s\.direct_platform \|\| detectTargetPlatform\(stage3sTarget\),\s+\)\s+\.trim\(\)\s+\.toLowerCase\(\);/s,
  );
  assert.match(
    templateHtml,
    /popup3sIosFbUrl:\s*String\(\s*source\.popup3sIosFbUrl \|\|\s*source\.popup_3s_ios_fb_url \|\|\s*overlay\.popup_3s_ios_fb_url \|\|\s*stage3sIosFbFallback \|\|\s*base\.popup3sIosFbUrl,/s,
  );
});

test("admin article funnel lab keeps Shopee popup 3s web-first on iPhone in-app", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(
    templateHtml,
    /function buildShopeeIosInAppWebUrl\(targetUrl\) \{/,
  );
  assert.match(
    templateHtml,
    /const shopeeIosFbUrl =\s+platform === "shopee"\s+\? buildShopeeIosInAppWebUrl\(targetUrl\) \|\| targetUrl\s+: targetUrl;/s,
  );
  assert.match(
    templateHtml,
    /const shouldForceShopeeWebFirst =\s+isInApp &&\s+String\(launchConfig\.stage_key \|\| ""\)\.trim\(\) === "3s";/s,
  );
  assert.match(
    templateHtml,
    /const shopeeInAppWebTarget =\s+launchConfig\.direct_ios_browser_url \|\|\s+launchConfig\.direct_web_url \|\|\s+launchConfig\.target_url \|\|\s+"";/s,
  );
  assert.match(
    templateHtml,
    /const shopeeDirectAppTarget =\s+!shouldForceShopeeWebFirst && isInApp\s+\? String\(\s+launchConfig\.direct_ios_url \|\|\s+launchConfig\.direct_app_url \|\|\s+"",\s+\)\.trim\(\)\s+: "";/s,
  );
  assert.match(
    templateHtml,
    /const iosTarget = shouldForceShopeeWebFirst\s+\? isFacebook\s+\? launchConfig\.direct_ios_fb_url \|\|\s+shopeeInAppWebTarget \|\|\s+launchConfig\.direct_ios_url\s+: shopeeInAppWebTarget \|\|\s+launchConfig\.direct_ios_fb_url \|\|\s+launchConfig\.direct_ios_url\s+: isInApp/s,
  );
  assert.match(
    templateHtml,
    /if \(isInApp\) \{\s+navigateWindowLocation\(iosTarget, \{\s+preferTopLevel: true,\s+\}\);/s,
  );
  assert.match(
    templateHtml,
    /const shouldSuppressShopeeInAppFallback =\s+shouldForceShopeeWebFirst && isInApp;/s,
  );
  assert.match(
    templateHtml,
    /if \(!shouldSuppressShopeeInAppFallback\) \{\s+scheduleLaunchFallback\(\s+launchConfig\.direct_web_url \|\| targetUrl,\s+isInApp \? 1500 : 1600,\s+\{ preferTopLevel: isInApp \},\s+\);\s+\}/s,
  );
  assert.match(
    templateHtml,
    /let blurTimer = null;/,
  );
  assert.match(
    templateHtml,
    /const onBlur = \(\) => \{\s+clearBlurTimer\(\);\s+blurTimer = setTimeout\(\(\) => \{\s+blurTimer = null;\s+if \(document\.hidden \|\| !document\.hasFocus\(\)\) \{\s+markLeft\(\);/s,
  );
  assert.match(
    templateHtml,
    /window\.addEventListener\("blur", onBlur, true\);/,
  );
  assert.match(
    templateHtml,
    /window\.addEventListener\("focus", onFocus, true\);/,
  );
});

test("admin article funnel lab can copy the derived TikTok app deeplink from popup 20s links", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(
    templateHtml,
    /data-copy-derived-deeplink="popup20sInput"/,
  );
  assert.match(
    templateHtml,
    /async function copyDerivedTikTokDeepLink\(fieldKey\) \{/,
  );
  assert.match(
    templateHtml,
    /const deeplink = String\(\s+launchConfig\?\.direct_ios_url \|\|\s+launchConfig\?\.direct_app_url \|\|\s+"",\s+\)\.trim\(\);/s,
  );
  assert.match(
    templateHtml,
    /await navigator\.clipboard\.writeText\(deeplink\);/,
  );
  assert.ok(
    templateHtml.replace(/\r\n/g, "\n").includes(
      "url.pathname.match(\n              /\\/(?:view\\/product|(?:[a-z]{2}(?:-[a-z]{2})?\\/)?pdp)\\/(\\d+)/i,\n            )",
    ),
  );
});

test("admin article funnel lab routes popup X button through the same launch flow", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(
    templateHtml,
    /function launchOverlayStage\(stageKey, targetUrl, fallbackUrl\)/,
  );
  assert.match(
    templateHtml,
    /const stageKey = closeButton\.dataset\.overlayClose \|\| "";\s+const targetUrl = getEffectiveTarget\(stageKey\);\s+const fallbackUrl = getOverlayLaunchUrl\(stageKey\) \|\| targetUrl;\s+launchOverlayStage\(stageKey, targetUrl, fallbackUrl\);/s,
  );
  assert.match(
    templateHtml,
    /const stageKey = launchButton\.dataset\.overlayLaunch \|\| "";\s+const targetUrl = getEffectiveTarget\(stageKey\);\s+const fallbackUrl =\s+launchButton\.getAttribute\("href"\) \|\|\s+getOverlayLaunchUrl\(stageKey\) \|\|\s+targetUrl;\s+launchOverlayStage\(stageKey, targetUrl, fallbackUrl\);/s,
  );
});

test("admin article funnel lab keeps TikTok popup 20s on direct launch urls instead of go helpers", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(
    templateHtml,
    /function shouldUseOverlayBridgeRoute\(stageKey, targetUrl\) \{/,
  );
  assert.match(
    templateHtml,
    /return false;/,
  );
  assert.match(
    templateHtml,
    /function shouldUseOverlayGoRoute\(stageKey, targetUrl\) \{\s+return false;\s+\}/s,
  );
  assert.match(
    templateHtml,
    /const targetUrl = getEffectiveTarget\(stageKey\);\s+const routePrefix = shouldUseOverlayGoRoute\(stageKey, targetUrl\)\s+\? "go"\s+:\s+shouldUseOverlayBridgeRoute\(stageKey, targetUrl\)\s+\? "bridge"\s+:\s+"launch";/s,
  );
  assert.match(
    templateHtml,
    /return `\$\{published\.origin\}\/\$\{slug\}\/\$\{routePrefix\}\/\$\{normalizedStageKey\}`;/,
  );
  assert.match(
    templateHtml,
    /return `\$\{preview\.origin\}\/_lab\/article-funnel-\$\{routePrefix\}\/\$\{slug\}\/\$\{token\}\/\$\{normalizedStageKey\}`;/,
  );
  assert.match(
    templateHtml,
    /function shouldUseOverlayLaunchRoute\(stageKey, targetUrl, routeLaunchUrl\) \{\s+return false;\s+\}/s,
  );
  assert.match(
    templateHtml,
    /const tiktokAndroidBrowserTarget =\s+launchConfig\.direct_android_browser_url \|\| tiktokBrowserTarget;[\s\S]*?const tiktokTarget = isPopup20s\s+\?\s+isIOS\s+\?\s+isInApp\s+\?\s+launchConfig\.direct_ios_fb_url \|\| tiktokBrowserTarget\s+:\s+tiktokBrowserTarget\s+:\s+isAndroid\s+\?\s+tiktokAndroidBrowserTarget \|\|\s+launchConfig\.direct_android_url \|\|\s+launchConfig\.direct_app_url\s+:\s+tiktokBrowserTarget/s,
  );
});

test("admin article funnel lab auto-wraps TikTok popup links with BAuo and fires the timer at 2 seconds", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(templateHtml, /function buildTikTokPopup20sOneLink\(targetUrl\) \{/);
  assert.match(templateHtml, /https:\/\/snssdk1180\.onelink\.me\/BAuo/);
  assert.match(
    templateHtml,
    /const autoWrappedOneLink = buildTikTokPopup20sOneLink\(/,
  );
  assert.match(
    templateHtml,
    /direct_ios_fb_url: (?:explicitIosOverride \|\|\s+)?buildTikTokIosFacebookRedirectUrl\(\s+iosInAppOverride \|\| launchConfig\.direct_web_url \|\| autoWrappedOneLink,\s+\),/s,
  );
  assert.match(
    templateHtml,
    /!\(isPopup20s && isTikTokOneLinkUrl\(launchConfig\.direct_ios_fb_url\)\)/,
  );
  assert.match(
    templateHtml,
    /timer20s = setTimeout\(\(\) => openOverlay\("20s"\), 2000\);/,
  );
});

test("admin article funnel lab schedules the Shopee popup after 15 seconds", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(
    templateHtml,
    /function shouldEnableStageOverlay\(stageKey\) \{\s+const targetUrl = getEffectiveTarget\(stageKey\);\s+if \(!targetUrl\) return false;\s+if \(stageKey === "3s"\) \{\s+return detectTargetPlatform\(targetUrl\) === "shopee";\s+\}\s+return true;\s+\}/s,
  );
  assert.match(
    templateHtml,
    /if \(shouldEnableStageOverlay\("3s"\)\) \{\s+timer3s = setTimeout\(\(\) => openOverlay\("3s"\), 15000\);\s+\}/s,
  );
  assert.match(
    templateHtml,
    /function openOverlay\(stageKey\) \{\s+if \(!shouldEnableStageOverlay\(stageKey\)\) return;/s,
  );
});

test("admin article funnel lab uploads sensitive video blocks through the video flow", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(templateHtml, /async function fetchLabVideoUploadSignature\(file\) \{/);
  assert.match(templateHtml, /\/api\/upload-video\/signature/);
  assert.match(
    templateHtml,
    /if \(isVideo\) \{\s+try \{\s+return await uploadVideoBlockDirect\(file\);/s,
  );

  assert.match(
    templateHtml,
    /function isVideoBlockType\(blockType\) \{\s+return blockType === "video" \|\| blockType === "sensitive-video";\s+\}/s,
  );
  assert.match(
    templateHtml,
    /async function uploadBlockAsset\(file, blockType\) \{\s+const isVideo = isVideoBlockType\(blockType\);/s,
  );
  assert.match(
    templateHtml,
    /setUploadStatus\(\s+blockId,\s+isVideoBlockType\(block\.type\)\s+\? "Đang upload video\.\.\."\s+: "Đang upload ảnh\.\.\.",\s+\);/s,
  );
  assert.match(
    templateHtml,
    /showToast\(\s+isVideoBlockType\(block\.type\) \? "Đã tải video lên" : "Đã tải ảnh lên",\s+\);/s,
  );
});

test("admin article funnel lab renders iframe embeds separately from direct video blocks", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(templateHtml, /block\.type === "video-embed"/);
  assert.match(templateHtml, /URL video embed/);
  assert.match(
    templateHtml,
    /<iframe[^>]*src="\$\{escapeAttr\(block\.src \|\| ""\)\}"[^>]*allow="autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media; web-share"[^>]*><\/iframe>/s,
  );
  assert.doesNotMatch(
    templateHtml,
    /function isVideoBlockType\(blockType\) \{\s+return blockType === "video" \|\| blockType === "sensitive-video" \|\| blockType === "video-embed";\s+\}/s,
  );
});

test("admin article funnel lab preserves video-embed blocks when reopening saved state", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(
    templateHtml,
    /const allowedTypes = new Set\(\[\s*"paragraph",\s*"image",\s*"sensitive-image",\s*"video",\s*"video-embed",\s*"sensitive-video",\s*\]\);/s,
  );
});

test("admin article funnel lab exposes a switch to disable popup 3s without deleting the saved link", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(templateHtml, /id="enablePopup3sInput"/);
  assert.match(templateHtml, /enablePopup3s:\s*true,/);
  assert.match(
    templateHtml,
    /if \(stageKey === "3s" && !state\.enablePopup3s\) \{\s+return "";\s+\}/s,
  );
  assert.match(templateHtml, /enablePopup3s:\s*state\.enablePopup3s,/);
  assert.match(templateHtml, /popup_3s_enabled:\s*state\.enablePopup3s,/);
});

test("admin article funnel lab preserves the selected lab id in embedded draft snapshots", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(
    templateHtml,
    /const shouldUseEmbeddedDraftState = !isEmbedListView;/,
  );
  assert.match(
    templateHtml,
    /const initialDraftSnapshot = shouldUseEmbeddedDraftState\s+\? loadDraftSnapshot\(\)\s+:\s+\{\s+state:\s*clone\(defaultState\),\s+meta:\s*\{\},\s+\};/s,
  );
  assert.match(
    templateHtml,
    /let selectedLabId = Number\(initialDraftSnapshot\.meta\?\.selectedLabId \|\| 0\);/,
  );
  assert.match(
    templateHtml,
    /function buildDraftSnapshot\(\) \{\s+return \{\s+config:\s*getExportPayload\(\),\s+__draft_meta:/s,
  );
});

test("embedded lab keeps a stable desktop workbench and content-sized mobile flow", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(
    templateHtml,
    /grid-template-columns: minmax\(520px, 0\.86fr\) minmax\(640px, 1\.14fr\)/,
  );
  assert.match(
    templateHtml,
    /@media \(min-width: 1181px\)[\s\S]*?body\.embed-mode \.editor,[\s\S]*?overflow-y: auto/,
  );
  assert.match(
    templateHtml,
    /const height = Math\.max\(document\.body\.scrollHeight, 0\)/,
  );
  assert.doesNotMatch(
    templateHtml,
    /id="linkSection" open/,
  );
  assert.doesNotMatch(
    templateHtml,
    /id="contentBlocksSection" open/,
  );
});
test("embedded lab keeps source-managed state quiet and action hierarchy clear", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(templateHtml, /Source sync and primary action polish v15/);
  assert.match(templateHtml, /class="source-managed-mark" aria-hidden="true"/);
  assert.match(templateHtml, /Đang đồng bộ với URL nguồn/);
  assert.match(
    templateHtml,
    /#generatePreviewLinkBtn \{[\s\S]*?background-color: var\(--studio-paper\) !important/,
  );
  assert.match(
    templateHtml,
    /@media \(max-width: 420px\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/,
  );
});
test("embedded article preview uses one visual card surface", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(templateHtml, /Keep a single visual surface around the article preview/);
  assert.match(
    templateHtml,
    /body\.embed-mode \.phone,[\s\S]*?padding: 0;[\s\S]*?border: 0;[\s\S]*?background: transparent;/,
  );
  assert.match(
    templateHtml,
    /body\.embed-mode \.phone-screen \{[\s\S]*?border-radius: 14px;/,
  );
});

test("lab editor explains the current Shopee 15s and TikTok 2s popup timing", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );

  assert.match(templateHtml, /Shopee 15 giây/);
  assert.match(templateHtml, /TikTok 2 giây/);
  assert.doesNotMatch(templateHtml, /Dùng 3 giây mặc định/);
  assert.doesNotMatch(templateHtml, /Link funnel 3 giây mặc định/);
  assert.doesNotMatch(templateHtml, /luồng 3 giây và 10 giây/);
});
test("loadDbLab hydrates affiliate defaults after applying saved state", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );
  assert.match(templateHtml, /Object\.assign\(state, nextState\);\s+hydrateAffiliateDefaults\(\);/);
});

test("hydrateAffiliateDefaults clears the legacy auto-filled TikTok iOS VT value", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );
  assert.match(templateHtml, /state\.popup20sIosFbUrl = ""/);
  assert.match(templateHtml, /state\.popup20sAndroidUrl = tiktokAndroidVtUrl/);
});
test("hydrateAffiliateDefaults migrates any legacy TikTok VT value out of iPhone field", () => {
  const templateHtml = fs.readFileSync(
    path.join(__dirname, "..", "api", "templates", "admin-article-funnel-lab.html"),
    "utf8",
  );
  assert.match(templateHtml, /isLegacyTikTokVtUrl/);
  assert.match(templateHtml, /state\.popup20sAndroidUrl = savedTikTokIosVtUrl/);
  assert.match(templateHtml, /state\.popup20sIosFbUrl = ""/);
});
