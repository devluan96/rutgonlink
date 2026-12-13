const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.join(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");
const appJs = fs.readFileSync(path.join(root, "public", "app.js"), "utf8");
const appCss = fs.readFileSync(path.join(root, "public", "app.css"), "utf8");
const apiIndex = fs.readFileSync(path.join(root, "api", "index.js"), "utf8");

test("billing uses one payment workspace and keeps direct and legacy URLs compatible", () => {
  const paymentPage = indexHtml.slice(indexHtml.indexOf('id="page-payment"'), indexHtml.indexOf('<!-- /content -->'));
  assert.doesNotMatch(indexHtml, /id="page-pricing"/);
  assert.match(paymentPage, /class="billing-summary"/);
  assert.match(paymentPage, /id="billingTierRoute"/);
  assert.match(paymentPage, /class="billing-ledger-grid"/);
  assert.match(paymentPage, /id="accountBillingHistoryBody"/);
  assert.ok(appJs.includes('if (raw === "pricing") return "payment";'));
  assert.ok(appJs.includes("const planDetails = {"));
  assert.ok(appJs.includes('card.classList.toggle("is-current", isCurrent)'));
  assert.ok(appCss.includes("Billing workspace v20"));
  assert.ok(apiIndex.includes('"/payment"'));
  assert.ok(indexHtml.includes("app.css?v=20261202-sidebar-alignment-v35"));
  assert.ok(indexHtml.includes("app.js?v=20261201-admin-four-tabs-v32"));
});

test("unfinished bio, QR, and team navigation are hidden", () => {
  assert.match(indexHtml, /id="bioNavItem"[^>]*hidden/);
  assert.match(indexHtml, /id="qrNavItem"[^>]*hidden/);
  assert.match(indexHtml, /id="teamNavItem"[^>]*hidden/);
  assert.match(appJs, /function syncWorkspaceNavigation\(\)/);
  assert.match(appJs, /if \(teamNav\) teamNav\.hidden = true;/);
});

test("primary sidebar navigation uses keyboard-accessible buttons", () => {
  const sidebar = indexHtml.match(/<nav class="snav">([\s\S]*?)<\/nav>/)?.[1] || "";
  assert.doesNotMatch(sidebar, /<div class="sitem/);
  assert.match(sidebar, /<button class="sitem active"/);
  assert.match(sidebar, /aria-label="Tổng quan"/);
  assert.match(sidebar, /aria-label="Liên kết"/);
});

test("app shell exposes accessible primary tabs and keeps them in sync", () => {
  const tabs = indexHtml.match(/<nav class="tb-tabs"([\s\S]*?)<\/nav>/)?.[1] || "";

  assert.match(tabs, /role="tablist"/);
  assert.match(tabs, /data-app-tab="dashboard"[^>]*aria-selected="true"/);
  assert.match(tabs, /data-app-tab="links"[^>]*aria-selected="false"/);
  assert.match(appJs, /function syncPrimaryNavigationState\(page\)/);
  assert.match(appJs, /syncPrimaryNavigationState\(page\);/);
  assert.match(appJs, /setAttribute\("aria-selected", isActive \? "true" : "false"\)/);
  assert.match(appJs, /function animatePageEntry\(pageElement\)/);
  assert.match(appJs, /animatePageEntry\(nextPage\);/);
});

test("topbar and account popup prioritize frequent, working actions", () => {
  const topbar = indexHtml.match(/<header class="topbar">([\s\S]*?)<\/header>/)?.[1] || "";
  const accountPopup = indexHtml.match(/id="userDropdown"([\s\S]*?)<div class="app-body">/)?.[1] || "";

  assert.match(topbar, /class="tb-search"/);
  assert.match(topbar, /class="tb-create-btn"/);
  assert.match(topbar, /id="tbUser"[\s\S]*?aria-expanded="false"/);
  assert.doesNotMatch(topbar, /tb-report-btn/);
  assert.doesNotMatch(topbar, /tb-theme-quick/);
  assert.match(accountPopup, /user-popup-preferences/);
  assert.match(accountPopup, /openAccountSection\('profile'\)/);
  assert.match(accountPopup, /openAccountSection\('security'\)/);
  assert.match(accountPopup, /openAccountSection\('settings'\)/);
  assert.match(accountPopup, /openPaymentPage\(\)/);
  assert.match(accountPopup, /id="popupAdminLabel"/);
  assert.doesNotMatch(accountPopup, /Trung tâm trợ giúp/);
  assert.match(appJs, /trigger\?\.setAttribute\("aria-expanded", willOpen \? "true" : "false"\)/);
  assert.match(appJs, /closeUserPopup\(\{ restoreFocus: true \}\)/);
  assert.match(appCss, /Topbar and account menu v30/);
});
test("new visitors start with the light product shell while saved theme choices persist", () => {
  assert.match(indexHtml, /<html lang="vi" data-theme="light">/);
  assert.match(appJs, /let appTheme = localStorage\.getItem\("rutgonlink-theme"\) \|\| "light";/);
  assert.match(appJs, /applyTheme\(localStorage\.getItem\("rutgonlink-theme"\) \|\| appTheme \|\| "light"\);/);
});

test("dashboard avoids repeated onboarding navigation blocks", () => {
  const dashboard = indexHtml.match(/id="page-dashboard"([\s\S]*?)id="page-create"/)?.[1] || "";
  assert.doesNotMatch(dashboard, /Lộ trình ngắn/);
  assert.doesNotMatch(dashboard, /Điều hướng nhanh/);
  assert.match(dashboard, /dashboard-reference-hero/);
  assert.match(dashboard, /dashboard-create-tile/);
  assert.match(dashboard, /id="dashboardDateLabel"/);
  assert.match(dashboard, /dashboard-action-dock/);
  assert.doesNotMatch(dashboard, /<b>V25<\/b>/);
  assert.equal((dashboard.match(/class="dashboard-action-card /g) || []).length, 3);
  assert.match(dashboard, /dashboard-lower-grid/);
  assert.match(dashboard, /id="dashboardCalendar"/);
  assert.doesNotMatch(dashboard, /dashboard-primary-actions/);
});

test("dashboard calendar is rendered for the current month", () => {
  assert.match(appJs, /function renderDashboardCalendar\(\)/);
  assert.match(appJs, /new Intl\.DateTimeFormat\("vi-VN"/);
  assert.match(appJs, /renderDashboardCalendar\(\);/);
});

test("dashboard keeps the data chart without ornamental pointer effects", () => {
  assert.doesNotMatch(appJs, /setupDashboardV25Interactions/);
  assert.doesNotMatch(appJs, /--spot-x/);
  assert.match(appJs, /const lineGradient = chartContext\.createLinearGradient/);
});

test("desktop app shell keeps the reference inset and floating navigation rail", () => {
  assert.match(appCss, /#appScreen \{[\s\S]*?--sidebar: 52px;[\s\S]*?padding: 10px;[\s\S]*?gap: 10px;/);
  assert.match(appCss, /#appScreen \.topbar \{[\s\S]*?height: 48px;[\s\S]*?border-radius: 14px;/);
  assert.match(appCss, /#appScreen \.sidebar \{[\s\S]*?border-radius: 16px;/);
  assert.match(appCss, /#appScreen \.content \{[\s\S]*?border-radius: 18px;/);
});

test("create tab presents one responsive studio for standard and lab links", () => {
  const createPage = indexHtml.match(/id="page-create"([\s\S]*?)id="page-qr"/)?.[1] || "";
  assert.match(createPage, /class="create-page-kicker"/);
  assert.match(createPage, /class="create-workspace-head"/);
  assert.match(createPage, /class="create-workflow-steps"/);
  assert.match(createPage, /Kết quả tạo link/);
  assert.match(createPage, /Trang bài viết chuyển đổi/);
  assert.match(appCss, /Creation Studio v14/);
  assert.match(appCss, /#page-create \.create-mode-switch[\s\S]*?grid-template-columns:/);
  assert.match(appCss, /#page-create \.create-preview:has\(\.res-card\.show\)/);
  assert.match(appCss, /Compact result empty state v16/);
  assert.match(appCss, /Affiliate preset row polish v17/);
  assert.match(appJs, /Đang kiểm tra\.\.\./);
  assert.match(appJs, /pending \? "Đang kiểm tra\.\.\." : "Kiểm tra"/);
  assert.match(appCss, /min-height: 112px;/);
  assert.match(indexHtml, /app\.css\?v=20261202-sidebar-alignment-v35/);
});
test("created-link result keeps long source URLs compact and inspectable", () => {
  const resultCss = appCss.slice(appCss.indexOf("Compact created-link result v18"));

  assert.ok(resultCss.includes("#page-create .res-meta {"));
  assert.ok(resultCss.includes("white-space: nowrap;"));
  assert.ok(resultCss.includes("text-overflow: ellipsis;"));
  assert.ok(resultCss.includes("#page-create .res-url {"));
  assert.ok(resultCss.includes("-webkit-line-clamp: 2;"));
  assert.ok(appJs.includes("resultMetaEl.title = data.original_url;"));
});
test("account workspace focuses each task and hides inactive panels", () => {
  const accountPage = indexHtml.match(/id="page-account"([\s\S]*?)id="page-payment"/)?.[1] || "";
  assert.match(indexHtml, /id="page-account" data-account-view="profile"/);
  assert.equal((accountPage.match(/data-account-section="/g) || []).length, 4);
  assert.match(accountPage, /id="accountPrimaryGrid"/);
  assert.match(accountPage, /id="accountDangerGrid"/);
  assert.match(appJs, /function syncAccountSectionView\(section = "profile"\)/);
  assert.match(appJs, /panel\.hidden = !visibleSections\.has\(id\)/);
  assert.match(appJs, /account-affiliate-source-head/);
  assert.match(appJs, /account-affiliate-source-links/);
  assert.match(appCss, /Affiliate settings workspace v23/);
  assert.match(appCss, /#page-account \[hidden\] \{[\s\S]*?display: none !important;/);
  assert.match(indexHtml, /app\.css\?v=20261202-sidebar-alignment-v35/);
  assert.match(indexHtml, /app\.js\?v=20261201-admin-four-tabs-v32/);
});
test("QR creation exposes one primary create action", () => {
  const qrPage = indexHtml.match(/id="page-qr"([\s\S]*?)id="page-bio"/)?.[1] || "";
  const createActions = qrPage.match(/onclick="generateQr\(\)"/g) || [];
  assert.equal(createActions.length, 1);
  assert.doesNotMatch(qrPage, /QR 3D/);
});

test("team workspace separates members and shared templates into task tabs", () => {
  const teamPage = indexHtml.match(/id="page-team"([\s\S]*?)id="page-admin"/)?.[1] || "";
  assert.match(teamPage, /data-team-section="members"/);
  assert.match(teamPage, /data-team-section="templates"/);
  assert.match(teamPage, /data-team-panel="members"/);
  assert.match(teamPage, /data-team-panel="templates"/);
  assert.doesNotMatch(teamPage, /Quy trình giao việc/);
  assert.doesNotMatch(teamPage, /Quick action/);
  assert.match(appJs, /function setTeamSection\(section, trigger\)/);
  assert.match(teamPage, /class="team-command-header"/);
  assert.match(teamPage, /class="team-members-layout"/);
  assert.match(teamPage, /class="team-template-composer"/);
  assert.match(appCss, /Team collaboration workspace v28/);
  assert.match(appCss, /team-member-table th:nth-child\(4\)[\s\S]*?display:\s*none !important/);
});

test("link command center keeps inventory compact and copy dominant", () => {
  assert.match(indexHtml, /class="links-command-summary"/);
  assert.match(indexHtml, /class="links-command-toolbar"/);
  assert.doesNotMatch(indexHtml, /id="linksClickSummary"/);
  assert.match(appJs, /class="btn-cp link-copy-primary"/);
  assert.doesNotMatch(appJs, /linksClickSummary/);
  assert.doesNotMatch(appJs, /Copy link test 20s/);
  assert.doesNotMatch(appJs, /syncLabLinkPublishButtons/);
  assert.match(appCss, /Links command center v13/);
  assert.match(
    appCss,
    /#page-links\.active\s*\{[\s\S]*?display:\s*grid;[\s\S]*?gap:\s*16px;/,
  );
  assert.match(appCss, /\.link-copy-primary::after \{[\s\S]*?content: "Sao chép";/);
  assert.match(appCss, /\.links-unified-card thead \{[\s\S]*?position: sticky;/);
});

test("stats summary omits the all-time link total card", () => {
  assert.doesNotMatch(indexHtml, /id="stTotalLinks"/);
  assert.doesNotMatch(appJs, /getElementById\("stTotalLinks"\)/);
  assert.match(
    appCss,
    /#page-stats \.stats-summary-grid \{[\s\S]*?repeat\(2, minmax\(170px, 1fr\)\)/,
  );
});

test("mobile app shell uses a persistent four-tab navigation", () => {
  const sidebar = indexHtml.match(/<nav class="snav">([\s\S]*?)<\/nav>/)?.[1] || "";
  const mobileTabs = [...sidebar.matchAll(/<button[^>]*data-mobile-tab="([^"]+)"[^>]*>/g)]
    .filter((match) => !/\shidden(?:\s|>)/.test(match[0]))
    .map((match) => 'data-mobile-tab="' + match[1] + '"');
  assert.deepEqual(mobileTabs, [
    'data-mobile-tab="dashboard"',
    'data-mobile-tab="stats"',
    'data-mobile-tab="links"',
    'data-mobile-tab="create"',
  ]);
  assert.match(appCss, /Mobile workspace navigation and content distillation v11/);
  assert.match(appCss, /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(appCss, /#appScreen \.tb-menu-btn,[\s\S]*?#appScreen \.sidebar-backdrop \{[\s\S]*?display: none !important;/);
  assert.match(appCss, /padding-bottom: calc\(98px \+ env\(safe-area-inset-bottom\)\)/);
});

test("mobile content removes only redundant or empty surfaces", () => {
  assert.match(appCss, /#page-dashboard \.dashboard-action-dock,[\s\S]*?display: none;/);
  assert.match(appCss, /#page-links \.links-summary-filter \{[\s\S]*?display: none;/);
  assert.match(appCss, /#page-create \.create-preview:has\(\.res-card\.show\)/);
  assert.match(appCss, /Compact result empty state v16/);
  assert.match(appCss, /Affiliate preset row polish v17/);
  assert.match(appJs, /Đang kiểm tra\.\.\./);
  assert.match(appJs, /pending \? "Đang kiểm tra\.\.\." : "Kiểm tra"/);
  assert.match(appCss, /min-height: 112px;/);
  assert.match(appCss, /#page-qr \.tool-preview:has\(\.qr-placeholder\)/);
  assert.match(appCss, /#page-stats \.stats-summary-grid \{[\s\S]*?repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(appJs, /function setNavigationLinkCount\(value\)/);
  assert.match(appJs, /badge\.hidden = count === 0;/);
});

test("mobile navigation renders as individually floating buttons", () => {
  assert.match(indexHtml, /app\.css\?v=20261202-sidebar-alignment-v35/);
  assert.match(appCss, /Individually floating mobile navigation buttons v12/);
  assert.match(appCss, /#appScreen \.sidebar,[\s\S]*?background: transparent;[\s\S]*?box-shadow: none;/);
  assert.match(appCss, /#appScreen \.sidebar \.sitem\[data-mobile-tab\] \{[\s\S]*?height: 58px;[\s\S]*?box-shadow:/);
  assert.match(appCss, /data-mobile-tab="create"[\s\S]*?transform: translateY\(-8px\)/);
});

test("app shell exposes one main landmark and accessible account trigger", () => {
  assert.match(indexHtml, /<main class="content">/);
  assert.match(indexHtml, /<\/main>\s*<!-- \/content -->/);
  assert.match(appJs, /function setTranslatedAttribute\(element, attribute, value\)/);
  assert.match(appJs, /setTranslatedAttribute\(accountTrigger, "aria-label", accountLabel\)/);
  assert.ok(appJs.includes("Tài khoản — mở menu tài khoản"));
  assert.match(appCss, /Desktop accessibility contrast v31/);
  assert.match(appCss, /\.tb-logo span \{[\s\S]*?color: var\(--brand-d\);/);
  assert.match(appCss, /#page-dashboard \.signal-core small \{[\s\S]*?opacity: 1;/);
});
test("facebook publisher has a dedicated workspace and preserves mobile navigation", () => {
  const facebookPage = indexHtml.match(/id="page-facebook"([\s\S]*?)id="page-qr"/)?.[1] || "";
  assert.match(indexHtml, /onclick="navigate\('facebook', this\)"/);
  assert.match(indexHtml, /id="facebookPublisherNavItem"/);
  assert.match(facebookPage, /id="facebookPagePicker"/);
  assert.match(facebookPage, /id="facebookPostContent"/);
  assert.match(facebookPage, /id="facebookCommentLink"/);
  assert.match(facebookPage, /onclick="submitFacebookPublisher\(\)"/);
  assert.match(appJs, /"facebook"/);
  assert.match(appCss, /Facebook publisher workspace v1/);
  assert.match(apiIndex, /"\/facebook"/);
  assert.deepEqual(
    (indexHtml.match(/data-mobile-tab="[^"]+"/g) || []).slice(-5),
    [
      'data-mobile-tab="dashboard"',
      'data-mobile-tab="stats"',
      'data-mobile-tab="links"',
      'data-mobile-tab="create"',
      'data-mobile-tab="qr"',
    ],
  );
});
