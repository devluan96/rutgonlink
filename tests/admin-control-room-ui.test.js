const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");
const appCss = fs.readFileSync(path.join(root, "public", "app.css"), "utf8");
const appJs = fs.readFileSync(path.join(root, "public", "app.js"), "utf8");

test("admin control room exposes four task-focused workspaces", () => {
  const adminPage =
    indexHtml.match(/<!-- ADMIN PAGE -->([\s\S]*?)<!-- LINKS -->/)?.[1] || "";

  assert.match(adminPage, /class="page admin-control-room" id="page-admin"/);
  assert.equal((adminPage.match(/data-admin-section="/g) || []).length, 4);
  assert.equal((adminPage.match(/data-admin-panel="/g) || []).length, 4);
  assert.match(adminPage, /class="admin-signal-strip"/);
  assert.match(adminPage, /id="adminOverviewActionList"/);
  assert.doesNotMatch(adminPage, /Click raw \/ unique|Click unique|adHealthClicksToday/);
  assert.doesNotMatch(adminPage, /id="adminOverviewPlanList"/);
  assert.doesNotMatch(adminPage, /id="adminOverviewTopLinks"/);
  assert.doesNotMatch(adminPage, /class="admin-user-geo-grid"/);
  assert.match(adminPage, /class="admin-payment-summary"/);
  assert.match(adminPage, /class="admin-system-layout"/);
  assert.match(appJs, /class="admin-domain-actions"/);
  assert.match(appCss, /#page-admin \.admin-domain-actions\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2,/);
  assert.doesNotMatch(adminPage, /data-admin-section="logs"/);
  assert.doesNotMatch(adminPage, /id="adminPanelLogs"/);
  assert.doesNotMatch(appJs, /sectionsToFetch\.includes\("logs"\)/);
  const overviewRenderer = appJs.slice(
    appJs.indexOf("function renderAdminOverview(payload = {})"),
    appJs.indexOf("function renderAdminUsers()"),
  );
  assert.doesNotMatch(overviewRenderer, /trend\.clicks|clickSeries|adHealthClicksToday/);
  assert.doesNotMatch(appCss, /admin-log-|adminPanelLogs/);
});

test("admin workspaces adapt to narrow screens and reduced motion", () => {
  assert.match(appCss, /\/\* Admin operations control room v24 \*\//);
  assert.match(appCss, /#page-admin \.admin-tabs\s*\{[\s\S]*?grid-template-columns:\s*repeat\(4,/);
  assert.match(appCss, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?#page-admin \.admin-panel\.active/);
});

test("admin overview and payment summaries use live payload data", () => {
  assert.doesNotMatch(appJs, /fetch\("\/api\/admin\/users\/location-analytics"\)/);
  assert.match(appJs, /const paymentSummary = adminPayments\.reduce\(/);
  assert.match(indexHtml, /app\.css\?v=20261202-sidebar-alignment-v35/);
  assert.match(indexHtml, /app\.js\?v=20261201-admin-four-tabs-v32/);
});
