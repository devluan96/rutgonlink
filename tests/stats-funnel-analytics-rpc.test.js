const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const apiSource = fs.readFileSync(
  path.join(__dirname, "..", "api", "index.js"),
  "utf8",
);
const dbSource = fs.readFileSync(
  path.join(__dirname, "..", "api", "db.js"),
  "utf8",
);
const schemaSource = fs.readFileSync(
  path.join(__dirname, "..", "supabase", "schema.sql"),
  "utf8",
);
const migrationPath = path.join(
  __dirname,
  "..",
  "supabase",
  "migrations",
  "20261201_include_funnel_clicks_in_analytics_summary.sql",
);

test("click analytics RPC aggregates standard and published Funnel clicks together", () => {
  assert.equal(fs.existsSync(migrationPath), true);
  const migrationSource = fs.readFileSync(migrationPath, "utf8");

  for (const source of [schemaSource, migrationSource]) {
    assert.match(source, /standard_clicks AS \(/);
    assert.match(source, /funnel_clicks AS \(/);
    assert.match(source, /'includes_funnel_clicks',\s*TRUE/);
    assert.match(source, /FROM article_funnel_clicks fc/);
    assert.match(source, /INNER JOIN article_funnels af ON af\.id = fc\.article_funnel_id/);
    assert.match(source, /af\.created_by_user_id = p_user_id/);
    assert.match(source, /funnel:[\s\S]{0,160}?stage_key/);
    assert.match(source, /SELECT \* FROM standard_clicks\s+UNION ALL\s+SELECT \* FROM funnel_clicks/s);
  }
});

test("stats routes rely on the aggregate RPC instead of downloading every Funnel click row", () => {
  assert.match(
    dbSource,
    /includes_funnel_clicks:\s*payload\.includes_funnel_clicks === true/,
  );
  assert.match(
    apiSource,
    /async function getStatsAnalyticsWithFallback\([\s\S]{0,900}?database\.getClickAnalyticsSummary\([\s\S]{0,300}?if \(analytics\?\.includes_funnel_clicks\)[\s\S]{0,1200}?database\.getArticleFunnelClickAnalyticsRows\([\s\S]{0,500}?mapArticleFunnelClickRowsToAnalyticsRows\(funnelRows\)/,
  );
  const summaryRoute = apiSource.slice(
    apiSource.indexOf('app.get("/api/stats/summary"'),
    apiSource.indexOf('app.get("/api/stats"'),
  );
  const statsRoute = apiSource.slice(
    apiSource.indexOf('app.get("/api/stats"'),
    apiSource.indexOf("module.exports"),
  );

  for (const routeSource of [summaryRoute, statsRoute]) {
    assert.match(routeSource, /getStatsAnalyticsWithFallback\(/);
    assert.doesNotMatch(routeSource, /getArticleFunnelClickAnalyticsRows/);
    assert.doesNotMatch(routeSource, /labAnalyticsRows/);
    assert.doesNotMatch(routeSource, /funnelClicksFallback[\s\S]{0,200}?fallbackValue:\s*\[\]/);
  }
});

test("admin overview skips click analytics aggregation", () => {
  const adminRoute = apiSource.slice(
    apiSource.indexOf('app.get("/api/admin/stats"'),
    apiSource.indexOf('app.get("/api/domains"'),
  );

  assert.doesNotMatch(adminRoute, /getAdminClickAnalyticsSummary/);
  assert.doesNotMatch(adminRoute, /getAdminClickAnalytics\(/);
  assert.doesNotMatch(adminRoute, /getAdminArticleFunnelClickAnalyticsRows/);
  assert.doesNotMatch(adminRoute, /analyticsFallback|clickRows|analyticsSource/);
});
