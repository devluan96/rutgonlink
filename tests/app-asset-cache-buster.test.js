const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

test("dashboard HTML uses a fresh app.js cache-buster after a frontend deployment", () => {
  const indexHtml = fs.readFileSync(
    path.join(__dirname, "..", "public", "index.html"),
    "utf8",
  );

  assert.match(
    indexHtml,
    /<script src="\/app\.js\?v=20261219-[^"]+"><\/script>/,
  );
  assert.doesNotMatch(
    indexHtml,
    /<script src="\/app\.js\?v=20261218-facebook-publisher-v67"><\/script>/,
  );
});
