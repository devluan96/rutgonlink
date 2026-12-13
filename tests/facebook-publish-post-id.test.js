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
