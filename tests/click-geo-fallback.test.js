const test = require("node:test");
const assert = require("node:assert/strict");

const { __testUtils: apiUtils } = require("../api/index");
const { __testUtils: dbUtils } = require("../api/db");

test("click geo decodes URL-encoded CDN city headers", () => {
  const geo = apiUtils.extractClickGeo({
    headers: {
      "x-vercel-ip-country": "VN",
      "x-vercel-ip-city": "R%E1%BA%A1ch%20Gi%C3%A1",
    },
  });

  assert.equal(geo.country_code, "VN");
  assert.equal(geo.city, "Rạch Giá");
});

test("click geo keeps malformed encoded headers usable", () => {
  const geo = apiUtils.extractClickGeo({
    headers: {
      "x-vercel-ip-country": "VN",
      "x-vercel-ip-city": "Bad%ZZCity",
    },
  });

  assert.equal(geo.city, "Bad%ZZCity");
});

test("funnel analytics fallback selects geographic fields", () => {
  const selectExpr = dbUtils.getArticleFunnelClickSelectExpr({
    fieldsMode: "analytics_min",
  });

  assert.match(selectExpr, /country_code/);
  assert.match(selectExpr, /country_name/);
  assert.match(selectExpr, /city/);
});

test("Node analytics fallback decodes stored geographic city values", () => {
  const summary = apiUtils.buildStatsAnalyticsWithRecentBuckets([
    {
      id: 1,
      link_id: 10,
      ip: "203.0.113.10",
      user_agent: "Example Browser",
      clicked_at: "2026-12-02T01:00:00.000Z",
      country_code: "VN",
      country_name: "Việt Nam",
      city: "R%E1%BA%A1ch%20Gi%C3%A1",
      link: { id: 10, original_url: "https://example.com" },
    },
  ]);

  assert.equal(summary.geo.top_countries[0].city, "Rạch Giá");
});
