const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const dbSource = fs.readFileSync(
  path.join(__dirname, "..", "api", "db.js"),
  "utf8",
);
const apiSource = fs.readFileSync(
  path.join(__dirname, "..", "api", "index.js"),
  "utf8",
);

test("dashboard total links include published article funnels without changing default link counts", () => {
  assert.match(
    dbSource,
    /async countPublishedArticleFunnels\(userId, options = \{\}\)[\s\S]{0,500}?countPublishedArticleFunnels\(\{[\s\S]{0,160}?userId,/s,
  );
  assert.match(
    apiSource,
    /database\.countLinks\(userId, guestSessionId\)[\s\S]{0,240}?database\.countPublishedArticleFunnels\(userId\)/s,
  );
});

test("dashboard links today include article funnels first published today", () => {
  assert.match(
    dbSource,
    /async function countPublishedArticleFunnels\([\s\S]{0,900}?\.from\('article_funnels'\)[\s\S]{0,500}?\.gte\('created_at', start\)[\s\S]{0,200}?\.lt\('created_at', end\)/s,
  );
  assert.match(
    dbSource,
    /async getTodayStats\(userId, guestSessionId\)[\s\S]{0,1800}?countPublishedArticleFunnels\(\{ userId, start, end \}\)[\s\S]{0,500}?linksToday: \(linksToday \|\| 0\) \+ publishedLinksToday/s,
  );
});
