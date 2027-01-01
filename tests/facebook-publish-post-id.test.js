const test = require("node:test");
const assert = require("node:assert/strict");

const { __testUtils } = require("../api/index.js");

test("Facebook photo publish uses Page post_id instead of photo id", () => {
  assert.equal(
    __testUtils.resolveFacebookPublishedPostId({
      id: "photo-id",
      post_id: "page-id_post-id",
    }),
    "page-id_post-id",
  );
});

test("Facebook feed publish falls back to the returned post id", () => {
  assert.equal(
    __testUtils.resolveFacebookPublishedPostId({ id: "page-id_post-id" }),
    "page-id_post-id",
  );
});

test("Facebook publish explicitly marks immediate posts as published", () => {
  assert.deepEqual(__testUtils.getFacebookPublishParameters(null), { published: "true" });
  assert.deepEqual(__testUtils.getFacebookPublishParameters("1799999999"), { published: "false", scheduled_publish_time: "1799999999" });
});
test("Facebook AI label is sent only when enabled", () => {
  assert.deepEqual(__testUtils.getFacebookPublishParameters(null, true), { published: "true", is_ai_generated: "true" });
  assert.deepEqual(__testUtils.getFacebookAttachedMediaParameters("photo-id", "", "page-token", null, true), {
    access_token: "page-token",
    "attached_media[0]": JSON.stringify({ media_fbid: "photo-id" }),
    published: "true",
    is_ai_generated: "true",
  });
});

test("Facebook multi-photo parameters attach every uploaded photo", () => {
  assert.deepEqual(__testUtils.getFacebookAttachedMediaParameters(["photo-1", "photo-2"], "hello", "page-token", null), {
    message: "hello",
    access_token: "page-token",
    "attached_media[0]": JSON.stringify({ media_fbid: "photo-1" }),
    "attached_media[1]": JSON.stringify({ media_fbid: "photo-2" }),
    published: "true",
  });
});

test("Facebook access tasks default to content moderation and analytics", () => {
  assert.deepEqual(__testUtils.normalizeFacebookAccessTasks(), ["CREATE_CONTENT", "MODERATE", "ANALYZE"]);
  assert.deepEqual(__testUtils.normalizeFacebookAccessTasks(["CREATE_CONTENT", "MANAGE", "UNKNOWN", "MANAGE"]), ["CREATE_CONTENT", "MANAGE"]);
});

test("Facebook invite email validation rejects malformed addresses", () => {
  assert.equal(__testUtils.isValidFacebookInviteEmail("manager@example.com"), true);
  assert.equal(__testUtils.isValidFacebookInviteEmail("not-an-email"), false);
  assert.equal(__testUtils.isValidFacebookInviteEmail(""), false);
});
test("Facebook photo media is attached to a real Page Feed post", () => {
  assert.deepEqual(__testUtils.getFacebookAttachedMediaParameters("photo-id", "hello", "page-token", null), {
    message: "hello",
    access_token: "page-token",
    "attached_media[0]": JSON.stringify({ media_fbid: "photo-id" }),
    published: "true",
  });
});

test('Facebook Publisher R2 keys are scoped to the authenticated user', () => {
  const key = __testUtils.buildFacebookPublisherR2ObjectKey('74', 'clip.mp4', 'video/mp4');
  assert.equal(key.includes("/facebook-publisher/74/"), true);
  assert.equal(__testUtils.isFacebookPublisherR2KeyForUser(key, '74'), true);
  assert.equal(__testUtils.isFacebookPublisherR2KeyForUser(key, '75'), false);
});

test("Facebook post feed keeps only public published posts", () => {
  assert.equal(__testUtils.isFacebookPublicFeedPost({ is_published: true, is_hidden: false }), true);
  assert.equal(__testUtils.isFacebookPublicFeedPost({ is_published: false, is_hidden: false }), false);
  assert.equal(__testUtils.isFacebookPublicFeedPost({ is_published: true, is_hidden: true }), false);
});

test("Facebook post insights parser returns media views and null when unavailable", () => {
  assert.equal(__testUtils.extractFacebookPostMediaViews({ data: [{ name: "post_media_view", values: [{ value: 12 }] }] }), 12);
  assert.equal(__testUtils.extractFacebookPostMediaViews({ data: [{ name: "post_media_view", values: [{ value: "34" }] }] }), 34);
  assert.equal(__testUtils.extractFacebookPostMediaViews({ data: [] }), null);
  assert.equal(__testUtils.extractFacebookPostMediaViews({ error: { message: "not available" } }), null);
});


test("Scheduled Facebook comments are queued once per published Page post", () => {
  const rows = __testUtils.buildFacebookScheduledCommentRows({
    userId: 7,
    scheduledFor: "2026-12-14T11:00:00.000Z",
    commentLines: ["https://example.com/a", "https://example.com/b"],
    results: [
      { ok: true, pageId: "page-1", pageName: "Page One", postId: "page-1_post-1" },
      { ok: false, pageId: "page-2", pageName: "Page Two", postId: null },
    ],
  });
  assert.deepEqual(rows, [
    {
      user_id: 7,
      page_id: "page-1",
      page_name: "Page One",
      post_id: "page-1_post-1",
      comment_text: "https://example.com/a",
      scheduled_for: "2026-12-14T11:00:00.000Z",
    },
    {
      user_id: 7,
      page_id: "page-1",
      page_name: "Page One",
      post_id: "page-1_post-1",
      comment_text: "https://example.com/b",
      scheduled_for: "2026-12-14T11:00:00.000Z",
    },
  ]);
});


test("Facebook scheduled comment duplicate guard matches exact existing text", () => {
  assert.equal(__testUtils.hasFacebookCommentWithText([{ id: "1", message: "https://example.com/a" }], "https://example.com/a"), true);
  assert.equal(__testUtils.hasFacebookCommentWithText([{ id: "1", message: "https://example.com/a" }], "https://example.com/b"), false);
});

const fs = require("node:fs");
const path = require("node:path");

test("Facebook Publisher exposes worker status, retry, and token status surfaces", () => {
  const apiSource = fs.readFileSync(path.join(__dirname, "..", "api", "index.js"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
  const appSource = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  assert.match(apiSource, /\/api\/facebook\/scheduled-comments/);
  assert.match(apiSource, /\/api\/facebook\/token-status/);
  assert.match(html, /facebookTokenWarning/);
  assert.match(appSource, /retryFacebookScheduledComment/);
  assert.match(appSource, /loadFacebookLocalHistory/);
});

test("Facebook OAuth uses the mobile endpoint and avoids the Facebook in-app browser", () => {
  const apiSource = fs.readFileSync(path.join(__dirname, "..", "api", "index.js"), "utf8");
  const appSource = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  assert.match(apiSource, /https:\/\/m\.facebook\.com\//);
  assert.match(appSource, /FBAN\|FBAV\|FB_IAB\|FBIOS\|FB4A/);
  assert.match(appSource, /mở trang này bằng Safari/i);
});
test("Facebook Publisher requires a review before multi-Page publishing and warns about duplicates", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
  const appSource = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  assert.match(html, /facebookPublishReviewModal/);
  assert.match(appSource, /Page cần kết nối lại Facebook/);
  assert.match(appSource, /showFacebookPublishReview/);
  assert.match(appSource, /findFacebookPublisherDuplicates/);
  assert.match(html, /facebookPublishReviewConfirm/);
  assert.match(html, /facebookReviewPreview/);
  assert.doesNotMatch(html, /facebookPublishReviewContent/);
  assert.doesNotMatch(html, /facebookPublishReviewComments/);
  assert.doesNotMatch(html, /facebookPublishReviewPages/);
  assert.doesNotMatch(appSource, /facebookPublishReviewPages/);
  assert.doesNotMatch(appSource, /facebookPublishReviewContent|facebookPublishReviewComments/);
  assert.doesNotMatch(html, /facebook-live-preview-card/);
  assert.match(html, /facebook-live-preview-action/);
  assert.match(html, /aria-label="Thích bài viết"/);
  assert.match(appSource, /renderFacebookReviewPreview/);
  assert.match(appSource, /is-warning/);
  assert.match(html, /facebookSummaryStatus/);
  assert.match(html, /facebookComposeIdentity/);
  assert.match(html, /facebookComposeToolbar/);
});
