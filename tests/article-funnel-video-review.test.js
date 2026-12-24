const test = require("node:test");
const assert = require("node:assert/strict");

const { __testUtils } = require("../api/index");

test("review lab converts YouTube links to an iframe embed URL", () => {
  assert.equal(
    __testUtils.normalizeArticleFunnelVideoEmbedUrl(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    ),
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
  );
});

test("review lab converts Facebook video links to the Facebook iframe plugin", () => {
  const sourceUrl = "https://www.facebook.com/watch/?v=123456789";
  const result = __testUtils.normalizeArticleFunnelVideoEmbedUrl(sourceUrl);

  assert.match(result, /^https:\/\/www\.facebook\.com\/plugins\/video\.php\?/);
  assert.match(result, /href=https%3A%2F%2Fwww\.facebook\.com%2Fwatch%2F%3Fv%3D123456789/);
  assert.match(result, /show_text=false/);
});

test("review lab config keeps the selected type and normalized iframe block", () => {
  const config = __testUtils.normalizeArticleFunnelPreviewConfig({
    lab_type: "movie_review",
    is_pinned: true,
    review_video_url: "https://youtu.be/abc123XYZ89",
    blocks: [
      {
        type: "video-embed",
        src: "https://youtu.be/abc123XYZ89",
        caption: "Trailer",
      },
    ],
  });

  assert.equal(config.lab_type, "movie_review");
  assert.equal(config.is_pinned, true);
  assert.equal(config.review_video_url, "https://www.youtube.com/embed/abc123XYZ89");
  assert.equal(config.blocks[0].src, "https://www.youtube.com/embed/abc123XYZ89");
});

test("legacy lab config defaults to news without changing existing blocks", () => {
  const config = __testUtils.normalizeArticleFunnelPreviewConfig({
    blocks: [{ type: "video", src: "https://cdn.example.com/trailer.mp4" }],
  });

  assert.equal(config.lab_type, "news");
  assert.equal(config.blocks[0].src, "https://cdn.example.com/trailer.mp4");
});
