const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const puppeteer = require("puppeteer");

const root = path.join(__dirname, "..");
const appCss = fs.readFileSync(path.join(root, "public", "app.css"), "utf8");

function relativeLuminance(color) {
  const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number);
  const linear = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

test("dark desktop sidebar uses a subdued rail and avoids a white active tile", async (t) => {
  const browser = await puppeteer.launch({ headless: true });
  t.after(() => browser.close());

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.setContent(`
    <html data-theme="dark">
      <head><style>${appCss}</style></head>
      <body>
        <div id="appScreen" class="show">
          <div class="app-body">
            <aside class="sidebar">
              <nav class="snav">
                <button class="sitem active" aria-label="Liên kết">
                  <svg viewBox="0 0 24 24"><path d="M4 12h16" /></svg>
                </button>
                <button class="sitem" aria-label="Thống kê">
                  <svg viewBox="0 0 24 24"><path d="M4 20V8" /></svg>
                </button>
              </nav>
            </aside>
            <main class="content"></main>
          </div>
        </div>
      </body>
    </html>
  `);

  const colors = await page.evaluate(() => ({
    rail: getComputedStyle(document.querySelector(".sidebar")).backgroundColor,
    active: getComputedStyle(document.querySelector(".sitem.active")).backgroundColor,
  }));

  assert.ok(relativeLuminance(colors.rail) < 0.1, colors);
  assert.ok(relativeLuminance(colors.active) < 0.3, colors);
});
