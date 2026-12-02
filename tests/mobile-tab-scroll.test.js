const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const puppeteer = require("puppeteer");

const root = path.join(__dirname, "..");
const appCss = fs.readFileSync(path.join(root, "public", "app.css"), "utf8");

test("mobile tab content remains vertically scrollable inside the fixed app shell", async (t) => {
  const browser = await puppeteer.launch({ headless: true });
  t.after(() => browser.close());

  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.setContent(`
    <style>${appCss}</style>
    <div id="appScreen" class="show">
      <header class="topbar"></header>
      <div class="app-body">
        <aside class="sidebar"></aside>
        <main class="content">
          <section class="page active">
            <div style="height: 2000px">Mobile tab content</div>
          </section>
        </main>
      </div>
    </div>
  `);

  const result = await page.evaluate(() => {
    const content = document.querySelector("#appScreen .content");
    content.scrollTop = 320;
    return {
      clientHeight: content.clientHeight,
      scrollHeight: content.scrollHeight,
      scrollTop: content.scrollTop,
    };
  });

  assert.ok(result.scrollHeight > result.clientHeight, result);
  assert.ok(result.scrollTop > 0, result);
});
