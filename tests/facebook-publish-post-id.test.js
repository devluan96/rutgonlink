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
