const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appSource = fs.readFileSync(
  path.join(__dirname, "..", "public", "app.js"),
  "utf8",
);

function sliceFunction(name, nextName) {
  const start = appSource.indexOf(`function ${name}`);
  const end = appSource.indexOf(`\nfunction ${nextName}`, start + 1);
  return appSource.slice(start, end === -1 ? appSource.length : end);
}

test("domains are loaded only when the create tab is opened", () => {
  const bootstrap = appSource.slice(appSource.indexOf("(async () => {"));
  assert.doesNotMatch(bootstrap, /await loadAvailableDomains\(\)/);
  const navigate = sliceFunction("navigate(page, el)", "toggleSidebar");
  assert.match(navigate, /if \(page === "create"\)[\s\S]{0,260}loadAvailableDomains\(\)/);
});

test("Facebook page requests are deduplicated and scoped to its workspace", () => {
  assert.match(appSource, /let facebookPagesPromise = null;/);
  assert.match(
    appSource,
    /async function loadFacebookPages\(\{ force = false \} = \{\}\)[\s\S]{0,260}if \(facebookPagesPromise && !force\)/,
  );
  const navigate = sliceFunction("navigate(page, el)", "toggleSidebar");
  assert.doesNotMatch(navigate, /void loadFacebookPages\(\)/);
  const windowLoad = appSource.slice(
    appSource.indexOf('window.addEventListener("load",'),
    appSource.indexOf('window.addEventListener("hashchange",'),
  );
  assert.doesNotMatch(windowLoad, /void loadFacebookPages\(\)/);
});