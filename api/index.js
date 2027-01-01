try {
  require("dotenv").config({
    path: require("path").join(__dirname, "..", ".env"),
  });
} catch (_) {}

const express = require("express");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const zlib = require("zlib");
const { S3Client, PutObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { nanoid } = require("nanoid");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
const multer = require("multer");
const cloudinary = require("cloudinary").v2;
const { init: initDb, normalizeUserDeletionIds } = require("./db");
const {
  PASSWORD_RESET_TTL_MS,
  createPasswordResetToken,
  hashPasswordResetToken,
  resolvePasswordResetBaseUrl,
  sendPasswordResetEmail,
} = require("./passwordReset");
const { isAffiliateShortenUrl } = require("../affiliate");

const app = express();
function syncArticleFunnelLabSrcdocAsset() {
  const templatePath = path.join(
    __dirname,
    "templates",
    "admin-article-funnel-lab.html",
  );
  const assetPath = path.join(
    __dirname,
    "..",
    "public",
    "article-funnel-lab-srcdoc.js",
  );
  try {
    const templateHtml = fs.readFileSync(templatePath, "utf8");
    const assetContent = `window.__ARTICLE_FUNNEL_LAB_TEMPLATE_HTML__ = ${JSON.stringify(templateHtml)};\n`;
    fs.writeFileSync(assetPath, assetContent, "utf8");
  } catch (error) {
    console.error(
      "[article-funnel-lab/srcdoc-sync] Failed to sync lab template asset",
      error,
    );
  }
}
// This generated browser asset is committed to public/. Rebuilding it while a
// production Function cold-starts wastes CPU and does not affect its response.
if (process.env.NODE_ENV !== "production") {
  syncArticleFunnelLabSrcdocAsset();
}
const BASE_URL =
  (process.env.BASE_URL || "").replace(/\/$/, "") ||
  (process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : "http://localhost:3000");
function normalizeLocalCanonicalHost(rawHost = "localhost") {
  const trimmed = String(rawHost || "")
    .trim()
    .toLowerCase();
  if (!trimmed) return "localhost";
  try {
    return (
      new URL(trimmed.includes("://") ? trimmed : `http://${trimmed}`)
        .hostname || "localhost"
    );
  } catch (_) {
    return (
      trimmed
        .replace(/^https?:\/\//, "")
        .replace(/\/.*$/, "")
        .replace(/:\d+$/, "") || "localhost"
    );
  }
}
const LOCAL_CANONICAL_HOST = normalizeLocalCanonicalHost(
  process.env.LOCAL_CANONICAL_HOST || "localhost",
);
const JWT_SECRET =
  process.env.JWT_SECRET ||
  (process.env.NODE_ENV === "production"
    ? null
    : crypto.randomBytes(32).toString("hex"));
const TWO_FACTOR_ENCRYPTION_SECRET =
  process.env.TWO_FACTOR_ENCRYPTION_SECRET || JWT_SECRET;
const TWO_FACTOR_ISSUER =
  (process.env.TWO_FACTOR_ISSUER || "BocLink").trim() || "BocLink";
const TWO_FACTOR_PERIOD_SECONDS = 30;
const TWO_FACTOR_DIGITS = 6;
const TWO_FACTOR_WINDOW_STEPS = 1;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is required in production");
}
const ADMIN_EMAIL = process.env.ADMIN_EMAIL
  ? process.env.ADMIN_EMAIL.toLowerCase()
  : null;
const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || "").trim();
const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim();
const SUPABASE_SERVICE_ROLE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY || ""
).trim();
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || "").trim();
const RESEND_API_KEY = (process.env.RESEND_API_KEY || "").trim();
const PASSWORD_RESET_FROM = (
  process.env.PASSWORD_RESET_FROM || "BocLink <no-reply@boclink.click>"
).trim();
const PASSWORD_RESET_BASE_URL = (
  process.env.PASSWORD_RESET_BASE_URL || BASE_URL
).trim();
const GUEST_SESSION_COOKIE = "guest_session";
const GUEST_SESSION_MAX_AGE = 30 * 24 * 3600 * 1000;
const AUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
const ANALYTICS_TIME_ZONE = (
  process.env.APP_TIME_ZONE || "Asia/Ho_Chi_Minh"
).trim();
const regionNamesVi =
  typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["vi"], { type: "region" })
    : null;
const regionNamesEn =
  typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;
let redirectLogWriteQueue = Promise.resolve();
const STATS_RESPONSE_CACHE_TTL_MS = Math.max(
  Number(process.env.STATS_RESPONSE_CACHE_TTL_MS) || 30000,
  0,
);
const STATS_QUERY_TIMEOUT_MS = Math.max(
  Number(process.env.STATS_QUERY_TIMEOUT_MS) || 4000,
  1000,
);
const statsResponseCache = new Map();
const statsResponseInFlight = new Map();
const statsSummaryResponseCache = new Map();
const statsSummaryResponseInFlight = new Map();
const ADMIN_STATS_RESPONSE_CACHE_TTL_MS = Math.max(
  Number(process.env.ADMIN_STATS_RESPONSE_CACHE_TTL_MS) || 120000,
  0,
);
const adminStatsResponseCache = new Map();
const adminStatsResponseInFlight = new Map();
const USER_STATS_RECENT_DAYS = 7;
const DEFAULT_STATS_RANGE_DAYS = 1;
const ALLOWED_STATS_RANGE_DAYS = new Set([1, 7, 14]);
const STATS_RECENT_LINK_LIMIT = 12;
const STATS_FALLBACK_CLICK_LIMIT = 2500;
const SHOPEE_SHORT_URL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const SHOPEE_SHORT_URL_CACHE_MAX_ENTRIES = 500;
const shopeeShortUrlCache = new Map();
const shopeeShortUrlInFlight = new Map();

// ── Cloudinary config ────────────────────────────────────────────────────────
const CLOUDINARY_OK = !!(
  process.env.CLOUDINARY_CLOUD_NAME &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET
);
const R2_VIDEO_ACCOUNT_ID = (process.env.R2_VIDEO_ACCOUNT_ID || "").trim();
const R2_VIDEO_ACCESS_KEY_ID = (
  process.env.R2_VIDEO_ACCESS_KEY_ID || ""
).trim();
const R2_VIDEO_SECRET_ACCESS_KEY = (
  process.env.R2_VIDEO_SECRET_ACCESS_KEY || ""
).trim();
const R2_VIDEO_BUCKET = (process.env.R2_VIDEO_BUCKET || "").trim();
const R2_VIDEO_PUBLIC_BASE_URL = (process.env.R2_VIDEO_PUBLIC_BASE_URL || "")
  .trim()
  .replace(/\/+$/, "");
const R2_IMAGE_PUBLIC_BASE_URL = (
  process.env.R2_IMAGE_PUBLIC_BASE_URL || R2_VIDEO_PUBLIC_BASE_URL
)
  .trim()
  .replace(/\/+$/, "");
const R2_VIDEO_PREFIX = String(
  process.env.R2_VIDEO_PREFIX || "rutgonlink/videos",
)
  .trim()
  .replace(/^\/+|\/+$/g, "");
const R2_IMAGE_PREFIX = String(
  process.env.R2_IMAGE_PREFIX || "rutgonlink/images",
)
  .trim()
  .replace(/^\/+|\/+$/g, "");
const R2_FACEBOOK_PUBLISHER_PREFIX = `${R2_VIDEO_PREFIX}/facebook-publisher`;
const R2_VIDEO_OK = !!(
  R2_VIDEO_ACCOUNT_ID &&
  R2_VIDEO_ACCESS_KEY_ID &&
  R2_VIDEO_SECRET_ACCESS_KEY &&
  R2_VIDEO_BUCKET &&
  R2_VIDEO_PUBLIC_BASE_URL
);
const R2_IMAGE_OK = !!(
  R2_VIDEO_ACCOUNT_ID &&
  R2_VIDEO_ACCESS_KEY_ID &&
  R2_VIDEO_SECRET_ACCESS_KEY &&
  R2_VIDEO_BUCKET &&
  R2_IMAGE_PUBLIC_BASE_URL
);
let r2VideoClient = null;
if (R2_VIDEO_OK) {
  r2VideoClient = new S3Client({
    region: "auto",
    endpoint: `https://${R2_VIDEO_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: R2_VIDEO_ACCESS_KEY_ID,
      secretAccessKey: R2_VIDEO_SECRET_ACCESS_KEY,
    },
  });
  console.log("[r2-video] configured ✅");
} else {
  console.warn("[r2-video] NOT configured – using Cloudinary/local fallback");
}
if (CLOUDINARY_OK) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  console.log("[cloudinary] configured ✅");
} else {
  console.warn("[cloudinary] NOT configured – using local disk fallback");
}

const PLANS = {
  free: {
    dailyLimit: 10,
    deeplink: false,
    ogMeta: false,
    upload: false,
    videoLink: false,
  },
  pro: {
    dailyLimit: 500,
    deeplink: true,
    ogMeta: true,
    upload: true,
    videoLink: true,
  },
  business: {
    dailyLimit: 0,
    deeplink: true,
    ogMeta: true,
    upload: true,
    videoLink: true,
  },
  admin: {
    dailyLimit: 0,
    deeplink: true,
    ogMeta: true,
    upload: true,
    videoLink: true,
  },
};
const BILLING_PLANS = {
  pro: { code: "pro", label: "Pro", amount: 99000, period_months: 1 },
  business: {
    code: "business",
    label: "Business",
    amount: 299000,
    period_months: 1,
  },
};
const BILLING_PLAN_RANK = { free: 0, pro: 1, business: 2, admin: 3 };

function getEffectiveUserPlan(user, now = new Date()) {
  const plan = String(user?.plan || "free").trim().toLowerCase() || "free";
  if (plan === "admin" || !["pro", "business"].includes(plan)) return plan;
  if (!user?.plan_expires_at) return plan;
  const expiresAt = Date.parse(user.plan_expires_at);
  if (!Number.isFinite(expiresAt)) return plan;
  return expiresAt <= now.getTime() ? "free" : plan;
}

function canPurchaseBillingPlan(currentPlan, targetPlan) {
  const currentRank = BILLING_PLAN_RANK[String(currentPlan || "free")] ?? 0;
  const targetRank = BILLING_PLAN_RANK[String(targetPlan || "")] ?? -1;
  return targetRank > 0 && currentRank < BILLING_PLAN_RANK.admin && targetRank >= currentRank;
}
function readEnvValue(...names) {
  for (const name of names) {
    const value = String(process.env[name] || "").trim();
    if (value) return value;
  }
  return "";
}
const PAYMENT_BANK_ID = readEnvValue("PAYMENT_BANK_ID", "VITE_PAYMENT_BANK_ID");
const PAYMENT_BANK_NAME = readEnvValue(
  "PAYMENT_BANK_NAME",
  "VITE_PAYMENT_BANK_NAME",
);
const PAYMENT_BANK_ACCOUNT = readEnvValue(
  "PAYMENT_BANK_ACCOUNT",
  "PAYMENT_ACCOUNT_NO",
  "VITE_PAYMENT_ACCOUNT_NO",
);
const PAYMENT_ACCOUNT_HOLDER = readEnvValue(
  "PAYMENT_ACCOUNT_HOLDER",
  "PAYMENT_ACCOUNT_NAME",
  "VITE_PAYMENT_ACCOUNT_NAME",
);
const PAYMENT_QR_IMAGE_URL = readEnvValue(
  "PAYMENT_QR_IMAGE_URL",
  "VITE_PAYMENT_QR_IMAGE_URL",
);
const PAYMENT_CONTACT = (
  process.env.PAYMENT_CONTACT || "Zalo 0969.361.607"
).trim();
const OPENAI_API_KEY = (process.env.OPENAI_API_KEY || "").trim();
const OPENAI_VIDEO_METADATA_MODEL =
  (process.env.OPENAI_VIDEO_METADATA_MODEL || "gpt-5.5").trim() || "gpt-5.5";
const VIDEO_LINK_DOMAIN = (
  process.env.VIDEO_LINK_DOMAIN || "goc8.click"
).trim();
const AFFILIATE_PRESET_MAX_LENGTH = 6000;
const DEFAULT_OG_IMAGE_URL = `${BASE_URL}/og-card.png`;

app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true, limit: "5mb" }));
app.use(cookieParser());
app.use((req, res, next) => {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const protocol = forwardedProto || req.protocol || "http";
  const hostHeader = String(req.headers.host || "").trim();
  const hostname = String(req.hostname || "")
    .trim()
    .toLowerCase();
  const isLocalAliasRequest =
    hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";

  if (isLocalAliasRequest) {
    const portMatch = hostHeader.match(/:(\d+)$/);
    const portSuffix = portMatch ? `:${portMatch[1]}` : "";
    return res.redirect(
      302,
      `${protocol}://${LOCAL_CANONICAL_HOST}${portSuffix}${req.originalUrl || "/"}`,
    );
  }
  next();
});
app.use((req, res, next) => {
  const incomingRequestId = String(req.headers["x-request-id"] || "").trim();
  req.requestId = incomingRequestId || nanoid(12);
  res.setHeader("X-Request-Id", req.requestId);
  next();
});
function shouldAssignGuestSession(requestPath = "") {
  const normalizedPath = String(requestPath || "");
  return (
    normalizedPath.startsWith("/api/") ||
    /^\/(?:dashboard|links|create|qr|bio|integrations|team|pricing|payment|stats|account|admin|app)(?:\/|$)/.test(
      normalizedPath,
    )
  );
}

app.use((req, res, next) => {
  if (!shouldAssignGuestSession(req.path)) return next();
  if (req.cookies?.token) return next();

  const guestSessionId = req.cookies?.[GUEST_SESSION_COOKIE];
  if (guestSessionId) {
    req.guestSessionId = guestSessionId;
    return next();
  }

  req.guestSessionId = nanoid(24);
  res.cookie(GUEST_SESSION_COOKIE, req.guestSessionId, {
    ...AUTH_COOKIE_OPTIONS,
    maxAge: GUEST_SESSION_MAX_AGE,
  });
  next();
});

function renderHtmlTemplate(templatePath, replacements = {}) {
  let html = fs.readFileSync(templatePath, "utf8");
  for (const [token, value] of Object.entries(replacements)) {
    html = html.replaceAll(token, String(value ?? ""));
  }
  return html;
}

function escapeXml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function serveLanding(_req, res) {
  res.set("Cache-Control", "public, max-age=300, s-maxage=3600");
  const html = renderHtmlTemplate(
    path.join(__dirname, "..", "public", "landing.html"),
    {
      __BASE_URL__: BASE_URL,
      __OG_IMAGE_URL__: DEFAULT_OG_IMAGE_URL,
    },
  );
  res.type("html").send(html);
}

function servePublicTemplate(templatePath, replacements = {}, options = {}) {
  return (_req, res) => {
    res.set(
      "Cache-Control",
      options.cacheControl || "public, max-age=300, s-maxage=3600",
    );
    const html = renderHtmlTemplate(templatePath, replacements);
    res.type("html").send(html);
  };
}

function serveAppShell(_req, res) {
  res.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
}

function requireAppShellSession(req, res, next) {
  const token = parseToken(req);
  if (req.guestSessionId) {
    return next();
  }
  if (!token) {
    return res.redirect(
      302,
      `/login?next=${encodeURIComponent(req.originalUrl || "/dashboard")}`,
    );
  }
  try {
    jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.redirect(
      302,
      `/login?next=${encodeURIComponent(req.originalUrl || "/dashboard")}`,
    );
  }
}

function redirectToCanonical(pathname) {
  return (req, res) => {
    const queryIndex = req.originalUrl.indexOf("?");
    const search = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : "";
    res.redirect(302, `${pathname}${search}`);
  };
}

const appShellRoutes = [
  "/dashboard",
  "/dashboard/",
  "/links",
  "/links/",
  "/create",
  "/create/",
  "/qr",
  "/qr/",
  "/bio",
  "/bio/",
  "/integrations",
  "/integrations/",
  "/team",
  "/team/",
  "/pricing",
  "/pricing/",
  "/payment",
  "/payment/",
  "/stats",
  "/stats/",
  "/facebook",
  "/facebook/",
  "/account",
  "/account/",
  "/admin",
  "/admin/",
  "/app",
  "/app/",
  "/app/:page",
  "/app/:page/",
  "/index.html",
];
const publicResourcePages = [
  {
    pathname: "/resources",
    templatePath: path.join(__dirname, "..", "public", "resources-index.html"),
    title:
      "Tài nguyên BocLink cho short link, bio link và QR code | BocLink.click",
    description:
      "Trung tâm tài nguyên của BocLink về rút gọn link, bio link, QR code và tracking cho Shopee, TikTok, creator và social commerce.",
    changefreq: "weekly",
    priority: "0.9",
  },
  {
    pathname: "/resources/rut-gon-link-shopee-tiktok",
    templatePath: path.join(
      __dirname,
      "..",
      "public",
      "resource-shopee-tiktok-guide.html",
    ),
    title:
      "Hướng dẫn rút gọn link Shopee và TikTok hiệu quả hơn | BocLink.click",
    description:
      "Hướng dẫn rút gọn link Shopee và TikTok hiệu quả hơn với short link, QR code, bio link và cách đọc click cho social commerce.",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    pathname: "/resources/bio-link-social-commerce",
    templatePath: path.join(
      __dirname,
      "..",
      "public",
      "resource-bio-link-social-commerce.html",
    ),
    title:
      "Bio link là gì và khi nào nên dùng cho social commerce? | BocLink.click",
    description:
      "Tìm hiểu bio link là gì, khi nào nên dùng bio link cho social commerce, creator, affiliate và cách gom nhiều CTA về một trang gọn hơn.",
    changefreq: "monthly",
    priority: "0.8",
  },
  {
    pathname: "/resources/qr-code-ban-hang-social-commerce",
    templatePath: path.join(
      __dirname,
      "..",
      "public",
      "resource-qr-code-social-commerce.html",
    ),
    title:
      "Cách dùng QR code cho bán hàng và social post hiệu quả hơn | BocLink.click",
    description:
      "Cách dùng QR code cho bán hàng, social post, livestream và bề mặt offline để kéo traffic về Shopee, TikTok hoặc bio link hiệu quả hơn.",
    changefreq: "monthly",
    priority: "0.8",
  },
];
app.get("/", serveLanding);
app.get(["/landing", "/landing/"], redirectToCanonical("/"));
app.get("/landing.html", redirectToCanonical("/"));
for (const page of publicResourcePages) {
  app.get(
    [page.pathname, `${page.pathname}/`],
    servePublicTemplate(
      page.templatePath,
      {
        __BASE_URL__: BASE_URL,
        __PAGE_URL__: `${BASE_URL}${page.pathname}`,
        __PAGE_TITLE__: page.title,
        __PAGE_DESCRIPTION__: page.description,
        __OG_IMAGE_URL__: DEFAULT_OG_IMAGE_URL,
      },
      { cacheControl: "public, max-age=300" },
    ),
  );
}
app.get(appShellRoutes, requireAppShellSession, serveAppShell);
function facebookRedirect(res, params = {}) {
  res.set("Cache-Control", "no-store, max-age=0, must-revalidate");
  const query = new URLSearchParams(params);
  return res.redirect("/facebook" + (query.toString() ? "?" + query.toString() : ""));
}

function getFacebookConnection(user) {
  const connection = user && user.lab_shared_settings_json && user.lab_shared_settings_json.facebook_publisher;
  return connection && Array.isArray(connection.pages) ? connection : null;
}
const FACEBOOK_ACCESS_TASKS = Object.freeze([
  "CREATE_CONTENT",
  "MODERATE",
  "ANALYZE",
  "MANAGE",
]);
const FACEBOOK_DEFAULT_ACCESS_TASKS = Object.freeze(["CREATE_CONTENT", "MODERATE", "ANALYZE"]);

function getFacebookUserAccessToken(user) {
  const connection = getFacebookConnection(user);
  const encryptedToken = connection?.user_access_token;
  return encryptedToken ? decryptSensitiveValue(encryptedToken) : "";
}

function normalizeFacebookAccessTasks(tasks) {
  const input = Array.isArray(tasks) ? tasks : FACEBOOK_DEFAULT_ACCESS_TASKS;
  const normalized = [...new Set(input.map((task) => String(task || "").trim().toUpperCase()))]
    .filter((task) => FACEBOOK_ACCESS_TASKS.includes(task));
  return normalized.length ? normalized : [...FACEBOOK_DEFAULT_ACCESS_TASKS];
}

function isValidFacebookInviteEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

async function getFacebookBusinessForUser(userToken, businessId) {
  const normalizedId = String(businessId || "").trim();
  if (!userToken || !/^\d+$/.test(normalizedId)) return null;
  const payload = await graphRequest("/me/businesses?fields=id,name&limit=100&access_token=" + encodeURIComponent(userToken));
  return (Array.isArray(payload?.data) ? payload.data : []).find(
    (business) => String(business?.id || "") === normalizedId,
  ) || null;
}

async function getFacebookBusinessUsers(userToken, businessId) {
  const payload = await graphRequest("/" + encodeURIComponent(businessId) + "/business_users?fields=id,name,email,role&limit=100&access_token=" + encodeURIComponent(userToken));
  return (Array.isArray(payload?.data) ? payload.data : []).map((user) => ({
    id: String(user?.id || ""),
    name: String(user?.name || ""),
    email: String(user?.email || user?.pending_email || ""),
    role: String(user?.role || ""),
  })).filter((user) => user.id);
}

async function graphRequest(pathname, options = {}) {
  const startedAt = Date.now();
  const controller = options.signal ? null : new AbortController();
  const timeoutId = controller ? setTimeout(() => controller.abort(), 45_000) : null;
  const requestOptions = controller ? { ...options, signal: controller.signal } : options;
  try {
    const response = await fetch("https://graph.facebook.com/" + FACEBOOK_GRAPH_VERSION + pathname, requestOptions);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error) {
      const apiError = payload.error || {};
      const error = new Error(apiError.message || "Facebook API error (" + response.status + ")");
      error.code = apiError.code || response.status;
      error.fbtraceId = apiError.fbtrace_id || null;
      error.retryable = ![10, 190, 200, 368].includes(Number(apiError.code));
      error.httpStatus = response.status;
      throw error;
    }
    return payload;
  } catch (error) {
    if (error?.name === "AbortError") {
      const timeoutError = new Error("Facebook API request timed out after 45 seconds.");
      timeoutError.code = "FACEBOOK_GRAPH_TIMEOUT";
      timeoutError.retryable = true;
      throw timeoutError;
    }
    throw error;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    console.info("[facebook/graph]", JSON.stringify({
      path: pathname.split("?")[0],
      durationMs: Date.now() - startedAt,
    }));
  }
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const output = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      output[index] = await mapper(items[index], index);
    }
  }
  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return output;
}

async function postFacebookCommentsWithRetry(postId, commentLines, pageToken, attempts = 3) {
  let lastError = null;
  const commentIds = [];
  let nextIndex = 0;
  for (let attempt = 0; attempt < attempts && nextIndex < commentLines.length; attempt += 1) {
    try {
      while (nextIndex < commentLines.length) {
        const comment = await graphRequest("/" + postId + "/comments", {
          method: "POST",
          body: new URLSearchParams({ message: commentLines[nextIndex], access_token: pageToken }),
        });
        if (comment?.id) commentIds.push(String(comment.id));
        nextIndex += 1;
      }
      return { posted: nextIndex, error: null, commentIds };
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
  return { posted: nextIndex, error: lastError, commentIds };
}

function buildFacebookScheduledCommentRows({ userId, scheduledFor, commentLines, results }) {
  const normalizedComments = Array.isArray(commentLines)
    ? commentLines.map((line) => String(line || "").trim()).filter(Boolean)
    : [];
  const normalizedResults = Array.isArray(results) ? results : [];
  const scheduledIso = new Date(scheduledFor).toISOString();
  return normalizedResults.flatMap((result) => {
    if (!result?.ok || !result.postId || !normalizedComments.length) return [];
    return normalizedComments.map((commentText) => ({
      user_id: Number(userId),
      page_id: String(result.pageId || ""),
      page_name: String(result.pageName || ""),
      post_id: String(result.postId),
      comment_text: commentText,
      scheduled_for: scheduledIso,
    }));
  });
}

function resolveFacebookPublishedPostId(post) {
  if (!post || typeof post !== "object") return null;
  return String(post.post_id || post.id || "").trim() || null;
}

function getFacebookPublishParameters(scheduledPublishTime, isAiGenerated = false) {
  const params = { published: scheduledPublishTime ? "false" : "true" };
  if (scheduledPublishTime) params.scheduled_publish_time = scheduledPublishTime;
  if (isAiGenerated) params.is_ai_generated = "true";
  return params;
}

function getFacebookAttachedMediaParameters(photoIds, content, pageToken, scheduledPublishTime, isAiGenerated = false) {
  const ids = Array.isArray(photoIds) ? photoIds : [photoIds];
  return {
    ...(content ? { message: content } : {}),
    access_token: pageToken,
    ...ids.reduce((params, photoId, index) => {
      params[`attached_media[${index}]`] = JSON.stringify({ media_fbid: photoId });
      return params;
    }, {}),
    ...getFacebookPublishParameters(scheduledPublishTime, isAiGenerated),
  };
}

app.get("/api/facebook/oauth/start", requireFacebookPublisher, (req, res) => {
  if (!FACEBOOK_APP_ID || !FACEBOOK_APP_SECRET || !FACEBOOK_REDIRECT_URI) {
    return res.status(503).json({ code: "FACEBOOK_OAUTH_NOT_CONFIGURED", message: "Thiếu cấu hình Facebook OAuth trên server." });
  }
  const state = jwt.sign({ purpose: "facebook-oauth", userId: req.currentUser.id }, JWT_SECRET, { expiresIn: "10m" });
  const oauthUrl = new URL("https://m.facebook.com/" + FACEBOOK_GRAPH_VERSION + "/dialog/oauth");
  oauthUrl.searchParams.set("client_id", FACEBOOK_APP_ID);
  oauthUrl.searchParams.set("redirect_uri", FACEBOOK_REDIRECT_URI);
  oauthUrl.searchParams.set("state", state);
  oauthUrl.searchParams.set("scope", FACEBOOK_OAUTH_SCOPES);
  return res.redirect(oauthUrl.toString());
});

app.get("/api/facebook/oauth/callback", async (req, res) => {
  if (req.query.error) return facebookRedirect(res, { facebook_error: String(req.query.error_description || req.query.error) });
  try {
    const state = jwt.verify(String(req.query.state || ""), JWT_SECRET);
    if (state.purpose !== "facebook-oauth") throw new Error("OAuth state không hợp lệ.");
    const user = await resolveUser(req);
    if (!user || Number(user.id) !== Number(state.userId)) throw new Error("Phiên đăng nhập BocLink đã hết hạn.");
    if (!canUseFacebookPublisher(user)) throw new Error("Facebook Publisher access has not been granted by an admin.");
    const code = String(req.query.code || "").trim();
    if (!code) throw new Error("Facebook không trả về authorization code.");
    const tokenParams = new URLSearchParams({ client_id: FACEBOOK_APP_ID, client_secret: FACEBOOK_APP_SECRET, redirect_uri: FACEBOOK_REDIRECT_URI, code });
    const tokenPayload = await graphRequest("/oauth/access_token?" + tokenParams.toString());
    const pagesParams = new URLSearchParams({ fields: "id,name,category,access_token,tasks", access_token: tokenPayload.access_token, limit: "100" });
    const pageRows = [];
    let pagesPayload = await graphRequest("/me/accounts?" + pagesParams.toString());
    for (let pageRequest = 0; pageRequest < 20; pageRequest += 1) {
      if (Array.isArray(pagesPayload.data)) pageRows.push(...pagesPayload.data);
      const nextUrl = pagesPayload?.paging?.next;
      if (!nextUrl) break;
      try {
        const parsedNext = new URL(nextUrl);
        const nextPath = parsedNext.pathname.replace(/^\/v\d+\.\d+/, "") + parsedNext.search;
        pagesPayload = await graphRequest(nextPath);
      } catch (paginationError) {
        console.warn("[facebook/oauth/callback] Page pagination stopped", paginationError.message);
        break;
      }
    }
    const pages = pageRows.filter((page) => page && page.id && page.access_token).map((page) => ({
      id: String(page.id),
      name: String(page.name || "Facebook Page"),
      category: String(page.category || "Page"),
      tasks: Array.isArray(page.tasks) ? page.tasks : [],
      access_token: encryptSensitiveValue(page.access_token),
    }));
    const database = await getDb();
    await database.updateUserProfile(user.id, {
      lab_shared_settings_json: {
        ...(user.lab_shared_settings_json || {}),
        facebook_publisher: { connected_at: new Date().toISOString(), user_access_token: encryptSensitiveValue(tokenPayload.access_token), pages },
      },
    });
    return facebookRedirect(res);
  } catch (error) {
    console.error("[facebook/oauth/callback]", error.message);
    return facebookRedirect(res, { facebook_error: error.message || "Không thể kết nối Facebook." });
  }
});

app.get("/api/facebook/pages", requireFacebookPublisher, async (req, res) => {
  res.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  const connection = getFacebookConnection(req.currentUser);
  return res.json({
    connected: Boolean(connection),
    pages: (connection && connection.pages || []).map(({ id, name, category, tasks }) => ({ id, name, category, tasks })),
  });
});
app.get("/api/facebook/access/businesses", requireFacebookPublisher, async (req, res) => {
  try {
    const userToken = getFacebookUserAccessToken(req.currentUser);
    if (!userToken) {
      return res.status(409).json({
        code: "FACEBOOK_BUSINESS_RECONNECT_REQUIRED",
        message: "Hãy kết nối lại Facebook để cấp quyền Business Manager.",
      });
    }
    const payload = await graphRequest("/me/businesses?fields=id,name&limit=100&access_token=" + encodeURIComponent(userToken));
    const businesses = await mapWithConcurrency(
      Array.isArray(payload?.data) ? payload.data : [],
      3,
      async (business) => ({
        id: String(business?.id || ""),
        name: String(business?.name || "Business Manager"),
        users: await getFacebookBusinessUsers(userToken, business?.id),
      }),
    );
    return res.json({ businesses: businesses.filter((business) => business.id) });
  } catch (error) {
    console.error("[facebook/access/businesses]", error.message);
    return res.status(502).json({
      code: "FACEBOOK_BUSINESS_ACCESS_FAILED",
      message: error.message || "Không tải được Business Manager.",
    });
  }
});

app.post("/api/facebook/access/invite", requireFacebookPublisher, async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const businessId = String(req.body?.businessId || "").trim();
    if (!isValidFacebookInviteEmail(email)) {
      return res.status(400).json({ code: "INVALID_INVITE_EMAIL", message: "Email mời không hợp lệ." });
    }
    const userToken = getFacebookUserAccessToken(req.currentUser);
    if (!userToken) {
      return res.status(409).json({
        code: "FACEBOOK_BUSINESS_RECONNECT_REQUIRED",
        message: "Hãy kết nối lại Facebook để cấp quyền Business Manager.",
      });
    }
    const business = await getFacebookBusinessForUser(userToken, businessId);
    if (!business) return res.status(403).json({ code: "FACEBOOK_BUSINESS_NOT_ALLOWED", message: "Business Manager không thuộc tài khoản Facebook đã kết nối." });
    const invitation = await graphRequest("/" + encodeURIComponent(businessId) + "/business_users", {
      method: "POST",
      body: new URLSearchParams({
        email,
        role: "EMPLOYEE",
        access_token: userToken,
      }),
    });
    return res.status(201).json({
      business: { id: String(business.id), name: String(business.name || "") },
      invitationId: String(invitation?.id || ""),
      email,
      message: "Đã gửi lời mời. Người nhận cần chấp nhận email trước khi được gán quyền Page.",
    });
  } catch (error) {
    console.error("[facebook/access/invite]", error.message);
    return res.status(502).json({
      code: "FACEBOOK_BUSINESS_INVITE_FAILED",
      message: error.message || "Không gửi được lời mời Business Manager.",
    });
  }
});

app.post("/api/facebook/access/assign", requireFacebookPublisher, async (req, res) => {
  try {
    const businessId = String(req.body?.businessId || "").trim();
    const businessUserId = String(req.body?.businessUserId || "").trim();
    const pageIds = [...new Set((Array.isArray(req.body?.pageIds) ? req.body.pageIds : []).map((id) => String(id || "").trim()).filter(Boolean))];
    const tasks = normalizeFacebookAccessTasks(req.body?.tasks);
    if (!/^\d+$/.test(businessId) || !/^\d+$/.test(businessUserId) || !pageIds.length) {
      return res.status(400).json({ code: "INVALID_FACEBOOK_ACCESS_REQUEST", message: "Cần chọn Business user và ít nhất một Page." });
    }
    const userToken = getFacebookUserAccessToken(req.currentUser);
    if (!userToken) {
      return res.status(409).json({
        code: "FACEBOOK_BUSINESS_RECONNECT_REQUIRED",
        message: "Hãy kết nối lại Facebook để cấp quyền Business Manager.",
      });
    }
    const business = await getFacebookBusinessForUser(userToken, businessId);
    if (!business) return res.status(403).json({ code: "FACEBOOK_BUSINESS_NOT_ALLOWED", message: "Business Manager không thuộc tài khoản Facebook đã kết nối." });
    const connection = getFacebookConnection(req.currentUser);
    const selected = (connection?.pages || []).filter((page) => pageIds.includes(String(page.id)));
    if (selected.length !== pageIds.length) return res.status(400).json({ code: "INVALID_FACEBOOK_PAGE_SELECTION", message: "Có Page không thuộc danh sách Page đã kết nối." });
    const results = await mapWithConcurrency(selected, 4, async (page) => {
      try {
        const pageToken = getFacebookPageToken(page);
        const response = await graphRequest("/" + encodeURIComponent(page.id) + "/assigned_users", {
          method: "POST",
          body: new URLSearchParams({
            user_id: businessUserId,
            tasks: JSON.stringify(tasks),
            access_token: pageToken,
          }),
        });
        return { ok: true, pageId: String(page.id), pageName: page.name, response };
      } catch (error) {
        return { ok: false, pageId: String(page.id), pageName: page.name, error: error.message || "Không cấp được quyền cho Page." };
      }
    });
    const succeeded = results.filter((result) => result.ok).length;
    return res.status(succeeded ? 200 : 502).json({
      business: { id: String(business.id), name: String(business.name || "") },
      businessUserId,
      tasks,
      results,
      succeeded,
      failed: results.length - succeeded,
    });
  } catch (error) {
    console.error("[facebook/access/assign]", error.message);
    return res.status(502).json({
      code: "FACEBOOK_PAGE_ACCESS_ASSIGN_FAILED",
      message: error.message || "Không cấp được quyền Page.",
    });
  }
});
app.get("/api/facebook/token-status", requireFacebookPublisher, async (req, res) => {
  const connection = getFacebookConnection(req.currentUser);
  if (!connection) return res.json({ connected: false, pages: [] });
  const pages = await mapWithConcurrency(connection.pages, 4, async (page) => {
    try {
      const payload = await graphRequest("/" + encodeURIComponent(page.id) + "?fields=id,name&access_token=" + encodeURIComponent(getFacebookPageToken(page)));
      return { id: page.id, name: page.name, status: "valid", facebookName: payload.name || page.name };
    } catch (error) {
      return {
        id: page.id,
        name: page.name,
        status: "invalid",
        error: error.message || "Facebook Page token is invalid.",
        code: error.code || null,
      };
    }
  });
  return res.json({ connected: true, pages });
});

app.get("/api/facebook/scheduled-comments", requireFacebookPublisher, async (req, res) => {
  try {
    const database = await getDb();
    const comments = await database.listFacebookScheduledCommentsForUser(req.currentUser.id, req.query.limit);
    return res.json({ comments });
  } catch (error) {
    console.error("[facebook/scheduled-comments]", error.message);
    return res.status(500).json({ message: error.message || "Could not load scheduled comments." });
  }
});

app.post("/api/facebook/scheduled-comments/:id/retry", requireFacebookPublisher, async (req, res) => {
  try {
    const database = await getDb();
    const comment = await database.retryFacebookScheduledComment(req.params.id, req.currentUser.id);
    if (!comment) return res.status(404).json({ message: "Comment job is not retryable or was not found." });
    return res.json({ comment });
  } catch (error) {
    console.error("[facebook/scheduled-comments/retry]", error.message);
    return res.status(500).json({ message: error.message || "Could not retry scheduled comment." });
  }
});

function getFacebookPageForUser(user, pageId) {
  const connection = getFacebookConnection(user);
  if (!connection) return { connection: null, page: null };
  const page = connection.pages.find((item) => String(item.id) === String(pageId));
  return { connection, page: page || null };
}

function getFacebookPageToken(page) {
  const token = page ? decryptSensitiveValue(page.access_token) : "";
  if (!token) throw new Error("Could not read the selected Page token.");
  return token;
}

function isFacebookPublicFeedPost(post) {
  return Boolean(post) && post.is_published !== false && post.is_hidden !== true;
}

function extractFacebookPostMediaViews(payload) {
  const metric = Array.isArray(payload?.data)
    ? payload.data.find((item) => ["post_media_view"].includes(item?.name))
    : null;
  const value = metric?.values?.[0]?.value ?? metric?.value;
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

async function getFacebookPostMediaViews(postId, pageToken) {
  if (!postId || !pageToken) return null;
  const encodedPostId = encodeURIComponent(postId);
  const encodedToken = encodeURIComponent(pageToken);
  const insightPaths = [
    "/" + encodedPostId + "/insights/post_media_view?period=lifetime&access_token=" + encodedToken,
    "/" + encodedPostId + "/insights?metric=post_media_view&period=lifetime&access_token=" + encodedToken,
  ];
  let lastError = null;
  for (const insightPath of insightPaths) {
    try {
      const views = extractFacebookPostMediaViews(await graphRequest(insightPath));
      if (views !== null) return views;
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError) {
    console.warn("[facebook/posts] insights unavailable", JSON.stringify({
      postId,
      code: lastError.code || null,
      message: lastError.message || "",
    }));
  }
  return null;
}
app.get("/api/facebook/posts", requireFacebookPublisher, async (req, res) => {
  try {
    const { page } = getFacebookPageForUser(req.currentUser, req.query.pageId);
    if (!page) return res.status(404).json({ message: "Không tìm thấy Page đã kết nối." });
    const limit = Math.min(Math.max(Number(req.query.limit || 10), 1), 100);
    const queryParams = {
      fields: "id,message,created_time,permalink_url,is_published,is_hidden,attachments,story",
      limit: String(limit),
      access_token: getFacebookPageToken(page),
    };
    const after = String(req.query.after || "").trim();
    const before = String(req.query.before || "").trim();
    const includeViews = String(req.query.includeViews || "1") !== "0";
    if (after) queryParams.after = after;
    if (before) queryParams.before = before;
    const query = new URLSearchParams(queryParams);
    const payload = await graphRequest("/" + page.id + "/feed?" + query.toString());
    const feedPosts = (Array.isArray(payload.data) ? payload.data : []).filter(isFacebookPublicFeedPost);
    const posts = includeViews
      ? await mapWithConcurrency(feedPosts, 3, async (post) => ({
          ...post,
          views: await getFacebookPostMediaViews(post.id, getFacebookPageToken(page)),
        }))
      : feedPosts;
    return res.json({ page: { id: page.id, name: page.name }, posts, paging: payload.paging || null });
  } catch (error) {
    console.error("[facebook/posts]", error.message);
    return res.status(502).json({ message: error.message || "Không tải được danh sách bài Facebook." });
  }
});

app.get("/api/facebook/posts/comments", requireFacebookPublisher, async (req, res) => {
  try {
    const { page } = getFacebookPageForUser(req.currentUser, req.query.pageId);
    const postId = String(req.query.postId || "").trim();
    if (!page || !postId) return res.status(400).json({ message: "Missing Page or post for comments." });
    const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 100);
    const query = new URLSearchParams({ fields: "id,message,created_time,from,permalink_url,is_hidden", limit: String(limit), access_token: getFacebookPageToken(page) });
    const payload = await graphRequest("/" + encodeURIComponent(postId) + "/comments?" + query.toString());
    return res.json({ page: { id: page.id, name: page.name }, comments: Array.isArray(payload.data) ? payload.data : [], paging: payload.paging || null });
  } catch (error) { console.error("[facebook/post-comments]", error.message); return res.status(502).json({ message: error.message || "Could not load Facebook comments." }); }
});

app.post("/api/facebook/posts/comments", requireFacebookPublisher, async (req, res) => {
  try {
    const { page } = getFacebookPageForUser(req.currentUser, req.body?.pageId);
    const postId = String(req.body?.postId || "").trim();
    const comments = Array.isArray(req.body?.comments)
      ? req.body.comments.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 20)
      : [];
    if (!page || !postId) return res.status(400).json({ message: "Missing Page or post for comments." });
    if (!comments.length) return res.status(400).json({ message: "Add at least one comment." });
    if (comments.some((comment) => comment.length > 8000)) return res.status(422).json({ message: "Each comment must be 8000 characters or fewer." });
    const result = await postFacebookCommentsWithRetry(postId, comments, getFacebookPageToken(page), 2);
    const ok = result.posted > 0 && !result.error;
    return res.status(ok ? 200 : 502).json({ message: ok ? "Comments added." : "Some comments could not be added.", pageId: page.id, pageName: page.name, postId, posted: result.posted, commentIds: result.commentIds, error: result.error?.message || null });
  } catch (error) {
    console.error("[facebook/post-comments/add]", error.message);
    return res.status(502).json({ message: error.message || "Could not add Facebook comments." });
  }
});

app.post("/api/facebook/posts/comments/add-many", requireFacebookPublisher, async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
  const comments = Array.isArray(req.body?.comments)
    ? req.body.comments.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 20)
    : [];
  if (!items.length) return res.status(400).json({ message: "No posts selected." });
  if (!comments.length) return res.status(400).json({ message: "Add at least one comment." });
  if (comments.some((comment) => comment.length > 8000)) return res.status(422).json({ message: "Each comment must be 8000 characters or fewer." });
  const results = await mapWithConcurrency(items, 3, async (item) => {
    const { page } = getFacebookPageForUser(req.currentUser, item.pageId);
    const postId = String(item.postId || "").trim();
    if (!page || !postId) return { pageId: item.pageId || null, postId, ok: false, posted: 0, error: "Invalid Page or post_id." };
    try {
      const result = await postFacebookCommentsWithRetry(postId, comments, getFacebookPageToken(page), 2);
      return { pageId: page.id, pageName: page.name, postId, ok: result.posted > 0 && !result.error, posted: result.posted, commentIds: result.commentIds, error: result.error?.message || null };
    } catch (error) { return { pageId: page.id, pageName: page.name, postId, ok: false, posted: 0, error: error.message }; }
  });
  const succeeded = results.filter((item) => item.ok);
  return res.status(succeeded.length ? 200 : 502).json({ message: succeeded.length === results.length ? "Comments added on all selected Pages." : "Comments added on some Pages.", results });
});
app.delete("/api/facebook/comments", requireFacebookPublisher, async (req, res) => {
  try {
    const { page } = getFacebookPageForUser(req.currentUser, req.body?.pageId || req.query.pageId);
    const commentId = String(req.body?.commentId || req.query.commentId || "").trim();
    if (!page || !commentId) return res.status(400).json({ message: "Missing Page or comment to delete." });
    await graphRequest("/" + encodeURIComponent(commentId) + "?access_token=" + encodeURIComponent(getFacebookPageToken(page)), { method: "DELETE" });
    return res.json({ message: "Comment deleted.", pageId: page.id, commentId });
  } catch (error) { console.error("[facebook/comments/delete]", error.message); return res.status(502).json({ message: error.message || "Could not delete Facebook comment." }); }
});

app.post("/api/facebook/comments/delete-many", requireFacebookPublisher, async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
  if (!items.length) return res.status(400).json({ message: "No comments to delete." });
  const results = [];
  for (const item of items) {
    const { page } = getFacebookPageForUser(req.currentUser, item.pageId);
    const commentId = String(item.commentId || "").trim();
    if (!page || !commentId) { results.push({ pageId: item.pageId || null, commentId, ok: false, error: "Invalid Page or comment_id." }); continue; }
    try { await graphRequest("/" + encodeURIComponent(commentId) + "?access_token=" + encodeURIComponent(getFacebookPageToken(page)), { method: "DELETE" }); results.push({ pageId: page.id, pageName: page.name, commentId, ok: true }); }
    catch (error) { results.push({ pageId: page.id, pageName: page.name, commentId, ok: false, error: error.message }); }
  }
  const failed = results.filter((item) => !item.ok);
  return res.status(failed.length === results.length ? 502 : 200).json({ message: failed.length ? "Some comments were deleted." : "Comments deleted on the selected Pages.", results });
});
app.post("/api/facebook/posts/update", requireFacebookPublisher, handleFacebookMediaUpload, async (req, res) => {
  try {
    const { page } = getFacebookPageForUser(req.currentUser, req.body?.pageId);
    const postId = String(req.body?.postId || "").trim();
    const message = String(req.body?.message || "").trim();
    if (!page || !postId) return res.status(400).json({ message: "Missing Page or post." });
    if (!message) return res.status(400).json({ message: "Post content cannot be empty." });
    const pageToken = getFacebookPageToken(page);
    const params = { message, access_token: pageToken };
    if (req.file) {
      const mediaBlob = new Blob([req.file.buffer], { type: req.file.mimetype });
      const form = new FormData();
      form.append("source", mediaBlob, req.file.originalname);
      form.append("published", "false");
      form.append(req.file.mimetype.startsWith("video/") ? "description" : "message", message);
      form.append("access_token", pageToken);
      const uploaded = req.file.mimetype.startsWith("video/")
        ? await graphRequest("/" + page.id + "/videos", { method: "POST", body: form })
        : await graphRequest("/" + page.id + "/photos", { method: "POST", body: form });
      if (!uploaded.id) throw new Error("Facebook did not return a media id.");
      params["attached_media[0]"] = JSON.stringify({ media_fbid: uploaded.id });
    }
    await graphRequest("/" + encodeURIComponent(postId), { method: "POST", body: new URLSearchParams(params) });
    return res.json({ message: "Post updated.", pageId: page.id, postId, mediaUpdated: Boolean(req.file) });
  } catch (error) {
    console.error("[facebook/posts/update]", error.message);
    return res.status(502).json({ message: error.message || "Could not update Facebook post." });
  }
});
app.delete("/api/facebook/posts", requireFacebookPublisher, async (req, res) => {
  try {
    const { page } = getFacebookPageForUser(req.currentUser, req.body?.pageId || req.query.pageId);
    const postId = String(req.body?.postId || req.query.postId || "").trim();
    if (!page || !postId) return res.status(400).json({ message: "Thiếu Page hoặc bài đăng cần xóa." });
    await graphRequest("/" + encodeURIComponent(postId) + "?access_token=" + encodeURIComponent(getFacebookPageToken(page)), { method: "DELETE" });
    return res.json({ message: "Đã xóa bài đăng.", pageId: page.id, postId });
  } catch (error) {
    console.error("[facebook/posts/delete]", error.message);
    return res.status(502).json({ message: error.message || "Không xóa được bài đăng Facebook." });
  }
});
app.post("/api/facebook/posts/delete-many", requireFacebookPublisher, async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
  if (!items.length) return res.status(400).json({ message: "Chưa có bài đăng cần xóa." });
  const results = [];
  for (const item of items) {
    const { page } = getFacebookPageForUser(req.currentUser, item.pageId);
    const postId = String(item.postId || "").trim();
    if (!page || !postId) {
      results.push({ pageId: item.pageId || null, postId, ok: false, error: "Page hoặc post_id không hợp lệ." });
      continue;
    }
    try {
      await graphRequest("/" + encodeURIComponent(postId) + "?access_token=" + encodeURIComponent(getFacebookPageToken(page)), { method: "DELETE" });
      results.push({ pageId: page.id, pageName: page.name, postId, ok: true });
    } catch (error) {
      results.push({ pageId: page.id, pageName: page.name, postId, ok: false, error: error.message });
    }
  }
  const failed = results.filter((item) => !item.ok);
  return res.status(failed.length === results.length ? 502 : 200).json({ message: failed.length ? "Đã xóa một phần chiến dịch." : "Đã xóa chiến dịch trên các Page.", results });
});
const serveAuthHtml = (templatePath) => (_req, res) => {
  res.set("Cache-Control", "private, max-age=60, must-revalidate");
  res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  const html = renderHtmlTemplate(templatePath, {
    __GOOGLE_CLIENT_ID__: GOOGLE_CLIENT_ID,
    __SUPABASE_URL__: SUPABASE_URL,
    __SUPABASE_ANON_KEY__: SUPABASE_ANON_KEY,
    __BASE_URL__: BASE_URL,
  });
  res.type("html").send(html);
};
app.get(
  ["/login", "/login/"],
  serveAuthHtml(
    path.join(__dirname, "..", "public", "user", "login", "index.html"),
  ),
);
app.get(
  ["/register", "/register/"],
  serveAuthHtml(
    path.join(__dirname, "..", "public", "user", "register", "index.html"),
  ),
);
const serveNoIndexPage = (filePath) => (_req, res) => {
  res.set("Cache-Control", "private, max-age=60, must-revalidate");
  res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  res.sendFile(filePath);
};
app.get(
  ["/forgot-password", "/forgot-password/"],
  serveNoIndexPage(
    path.join(__dirname, "..", "public", "user", "forgot-password", "index.html"),
  ),
);
app.get(
  ["/reset-password", "/reset-password/"],
  serveNoIndexPage(
    path.join(__dirname, "..", "public", "user", "reset-password", "index.html"),
  ),
);
app.get(
  ["/terms", "/terms/"],
  serveNoIndexPage(path.join(__dirname, "..", "public", "terms.html")),
);
app.get(
  ["/privacy", "/privacy/"],
  serveNoIndexPage(path.join(__dirname, "..", "public", "privacy.html")),
);
app.get(
  ["/account/delete", "/account/delete/"],
  serveNoIndexPage(path.join(__dirname, "..", "public", "account-delete.html")),
);
app.get(["/user/login", "/user/login/"], redirectToCanonical("/login"));
app.get("/user/login/index.html", redirectToCanonical("/login"));
app.get(
  ["/user/register", "/user/register/"],
  redirectToCanonical("/register"),
);
app.get("/user/register/index.html", redirectToCanonical("/register"));
app.post(
  "/api/admin/article-funnel-lab/resolve-target",
  requireArticleFunnelLab,
  async (req, res) => {
    try {
      const inputUrl = String(req.body?.url || "").trim();
      const iosInAppOverride = String(
        req.body?.popup20sIosFbUrl ||
          req.body?.popup_20s_ios_fb_url ||
          req.body?.ios_fb_url ||
          "",
      ).trim();
      if (!inputUrl) {
        return res.status(400).json({ error: "Thiếu URL cần resolve" });
      }

      const inferredPlatform = inferAffiliatePlatformFromUrl(inputUrl);
      const normalizedUrl =
        normalizeAffiliatePresetUrl(
          inputUrl,
          inferredPlatform === "generic" ? "" : inferredPlatform,
        ) ||
        normalizeAffiliatePresetUrl(inputUrl) ||
        inputUrl;
      const health = await fetchAffiliateHealth(normalizedUrl);
      const finalUrl = String(health?.final_url || normalizedUrl || "").trim();
      const launchConfig = applyArticleFunnelStageDirectOverrides(
        {
          stage_key: "20s",
        },
        buildOverlayLaunchConfig(finalUrl),
        {
          overlay: {
            popup_20s_ios_fb_url: iosInAppOverride,
          },
        },
      );

      return res.json({
        ok: true,
        input_url: inputUrl,
        normalized_url: normalizedUrl,
        final_url: finalUrl,
        checked_at: health?.checked_at || new Date().toISOString(),
        platform: launchConfig.direct_platform || inferredPlatform || "generic",
        alive: Boolean(health?.alive),
        note: health?.note || "",
        status: Number(health?.status || 0),
        ...launchConfig,
      });
    } catch (error) {
      console.error("[article-funnel-lab/resolve-target]", error);
      return res.status(500).json({ error: "Resolve target thất bại" });
    }
  },
);
app.post(
  "/api/admin/article-funnel-lab/import-url",
  requireArticleFunnelLab,
  async (req, res) => {
    try {
      const sourceUrl = normalizeImportSourceUrl(req.body?.url || "");
      if (!sourceUrl) {
        return res.status(400).json({ error: "URL nguon khong hop le" });
      }

      const imported = await fetchArticleFunnelImportPayload(sourceUrl);
      if (!imported.item) {
        return res.status(400).json({
          error: `Khong tai duoc URL nguon (${Number(imported.status || 0) || "no-response"})`,
        });
      }

      return res.json({
        ok: true,
        item: imported.item,
      });
    } catch (error) {
      console.error("[article-funnel-lab/import-url]", error);
      return res
        .status(500)
        .json({ error: "Khong the lay nhanh du lieu tu URL nguon" });
    }
  },
);
app.get(
  "/api/admin/article-funnel-labs",
  requireArticleFunnelLab,
  async (req, res) => {
    try {
      res.set("Cache-Control", "private, no-store");
      const database = await getDb();
      const publicBaseUrl = await getPublicBaseUrl();
      const rows = await database.listArticleFunnelLabs({
        createdByUserId: req.currentUser?.id || 0,
      });
      const items = await Promise.all(
        rows.map(async (item) => {
          const configJson = normalizeArticleFunnelLabConfigJson(
            item.config_json,
          );
          const publishedArticleFunnel = item.published_route_slug
            ? await database.getArticleFunnelBySlug(item.published_route_slug)
            : null;
          const publishedDomainHostname =
            normalizeDomainHost(publishedArticleFunnel?.domain_hostname) ||
            normalizeDomainHost(configJson.source_domain);
          const publishedUrl = item.published_route_slug
            ? buildArticleFunnelPublicUrl(
                item.published_route_slug,
                publishedDomainHostname,
                publicBaseUrl,
              )
            : "";
          const publishedTest20sUrl =
            item.published_route_slug &&
            hasArticleFunnelStage(configJson, "20s")
              ? buildArticleFunnelPopupTestUrl(
                  item.published_route_slug,
                  publishedDomainHostname,
                  publicBaseUrl,
                  "20s",
                  Date.now() + ARTICLE_FUNNEL_POPUP_TEST_TOKEN_TTL_MS,
                )
              : "";
          return {
            id: item.id,
            name: item.name || `Lab ${item.id}`,
            title: item.title || "",
            published_route_slug: item.published_route_slug || "",
            published_url: publishedUrl,
            published_test_20s_url: publishedTest20sUrl,
            domain_hostname: publishedDomainHostname || "",
            lab_type: configJson.lab_type || "news",
            is_pinned: Boolean(configJson.is_pinned),
            affiliate_clicks: Math.max(Number(item.affiliate_clicks) || 0, 0),
            created_by_user_id: item.created_by_user_id || null,
            created_at: item.created_at || null,
            updated_at: item.updated_at || item.created_at || null,
          };
        }),
      );
      return res.json({
        ok: true,
        items,
      });
    } catch (error) {
      console.error("[article-funnel-labs/list]", error);
      return res.status(500).json({ error: "Khong the tai danh sach lab" });
    }
  },
);
app.get(
  "/api/admin/article-funnel-labs/:id",
  requireArticleFunnelLab,
  async (req, res) => {
    try {
      res.set("Cache-Control", "private, no-store");
      const database = await getDb();
      const publicBaseUrl = await getPublicBaseUrl();
      const row = await database.getArticleFunnelLabById(req.params.id);
      if (!row) {
        return res.status(404).json({ error: "Khong tim thay lab" });
      }
      if (!canManageArticleFunnelLab(req.currentUser, row)) {
        return res.status(403).json({ error: "Khong co quyen xem lab nay" });
      }
      const configJson = normalizeArticleFunnelLabConfigJson(row.config_json);
      const publishedArticleFunnel = row.published_route_slug
        ? await database.getArticleFunnelBySlug(row.published_route_slug)
        : null;
      const publishedDomainHostname =
        normalizeDomainHost(publishedArticleFunnel?.domain_hostname) ||
        normalizeDomainHost(configJson.source_domain);
      const publishedUrl = row.published_route_slug
        ? buildArticleFunnelPublicUrl(
            row.published_route_slug,
            publishedDomainHostname,
            publicBaseUrl,
          )
        : "";
      const publishedTest20sUrl =
        row.published_route_slug && hasArticleFunnelStage(configJson, "20s")
          ? buildArticleFunnelPopupTestUrl(
              row.published_route_slug,
              publishedDomainHostname,
              publicBaseUrl,
              "20s",
              Date.now() + ARTICLE_FUNNEL_POPUP_TEST_TOKEN_TTL_MS,
            )
          : "";
      return res.json({
        ok: true,
        debug: {
          requestId: req.requestId || null,
          requestedLabId: Number(req.params.id) || 0,
          responseLabId: row.id || null,
        },
        item: {
          id: row.id,
          name: row.name || `Lab ${row.id}`,
          title: row.title || "",
          published_route_slug: row.published_route_slug || "",
          published_url: publishedUrl,
          published_test_20s_url: publishedTest20sUrl,
          domain_hostname: publishedDomainHostname || "",
          lab_type: configJson.lab_type || "news",
          is_pinned: Boolean(configJson.is_pinned),
          affiliate_clicks: Math.max(Number(row.affiliate_clicks) || 0, 0),
          created_by_user_id: row.created_by_user_id || null,
          created_at: row.created_at || null,
          updated_at: row.updated_at || row.created_at || null,
          config_json: configJson,
        },
      });
    } catch (error) {
      console.error("[article-funnel-labs/get]", error);
      return res.status(500).json({ error: "Khong the tai lab" });
    }
  },
);
app.post(
  "/api/admin/article-funnel-labs",
  requireArticleFunnelLab,
  async (req, res) => {
    try {
      const database = await getDb();
      const rawConfig =
        req.body?.config && typeof req.body.config === "object"
          ? req.body.config
          : req.body?.config_json && typeof req.body.config_json === "object"
            ? req.body.config_json
            : req.body?.sourceDomain || req.body?.source_domain
              ? req.body
              : {};
      const normalizedConfig = normalizeArticleFunnelPreviewConfig(rawConfig);
      const row = await database.createArticleFunnelLab({
        name:
          String(req.body?.name || "").trim() ||
          normalizedConfig.title ||
          "Lab mới",
        title: normalizedConfig.title || null,
        config_json: normalizedConfig,
        created_by_user_id: req.currentUser?.id || null,
      });
      return res.json({
        ok: true,
        item: row,
      });
    } catch (error) {
      console.error("[article-funnel-labs/create]", error);
      return res.status(500).json({ error: "Khong the tao lab" });
    }
  },
);
app.put(
  "/api/admin/article-funnel-labs/:id",
  requireArticleFunnelLab,
  async (req, res) => {
    try {
      const database = await getDb();
      const existingLab = await database.getArticleFunnelLabById(req.params.id);
      if (!existingLab) {
        return res.status(404).json({ error: "Khong tim thay lab" });
      }
      if (!canManageArticleFunnelLab(req.currentUser, existingLab)) {
        return res.status(403).json({ error: "Khong co quyen sua lab nay" });
      }
      const rawConfig =
        req.body?.config && typeof req.body.config === "object"
          ? req.body.config
          : req.body?.config_json && typeof req.body.config_json === "object"
            ? req.body.config_json
            : req.body?.sourceDomain || req.body?.source_domain
              ? req.body
              : {};
      const updatePayload = {};
      if (Object.keys(rawConfig).length) {
        const normalizedConfig = normalizeArticleFunnelPreviewConfig(rawConfig);
        updatePayload.config_json = normalizedConfig;
        updatePayload.title = normalizedConfig.title || null;
        if (!req.body?.name) {
          updatePayload.name = normalizedConfig.title || "Lab mới";
        }
      }
      if (Object.prototype.hasOwnProperty.call(req.body || {}, "name")) {
        updatePayload.name = String(req.body?.name || "").trim() || "Lab mới";
      }
      if (
        Object.prototype.hasOwnProperty.call(
          req.body || {},
          "published_route_slug",
        )
      ) {
        updatePayload.published_route_slug =
          String(req.body?.published_route_slug || "").trim() || null;
      }
      const row = await database.updateArticleFunnelLab(
        req.params.id,
        updatePayload,
      );
      return res.json({
        ok: true,
        item: row,
      });
    } catch (error) {
      console.error("[article-funnel-labs/update]", error);
      return res.status(500).json({ error: "Khong the luu lab" });
    }
  },
);
app.patch(
  "/api/admin/article-funnel-labs/:id/pin",
  requireArticleFunnelLab,
  async (req, res) => {
    try {
      const database = await getDb();
      const existingLab = await database.getArticleFunnelLabById(req.params.id);
      if (!existingLab) {
        return res.status(404).json({ error: "Khong tim thay lab" });
      }
      if (!canManageArticleFunnelLab(req.currentUser, existingLab)) {
        return res.status(403).json({ error: "Khong co quyen sua lab nay" });
      }
      const configJson = normalizeArticleFunnelLabConfigJson(existingLab.config_json);
      const isPinned = Boolean(req.body?.is_pinned ?? req.body?.isPinned);
      const row = await database.updateArticleFunnelLab(req.params.id, {
        config_json: {
          ...configJson,
          is_pinned: isPinned,
        },
      });
      return res.json({ ok: true, item: row, is_pinned: isPinned });
    } catch (error) {
      console.error("[article-funnel-labs/pin]", error);
      return res.status(500).json({ error: "Khong the cap nhat ghim lab" });
    }
  },
);
app.delete(
  "/api/admin/article-funnel-labs/:id",
  requireArticleFunnelLab,
  async (req, res) => {
    try {
      const database = await getDb();
      const existingLab = await database.getArticleFunnelLabById(req.params.id);
      if (!existingLab) {
        return res.status(404).json({ error: "Khong tim thay lab" });
      }
      if (!canManageArticleFunnelLab(req.currentUser, existingLab)) {
        return res.status(403).json({ error: "Khong co quyen xoa lab nay" });
      }
      await database.deleteArticleFunnelLab(req.params.id);
      return res.json({ ok: true });
    } catch (error) {
      console.error("[article-funnel-labs/delete]", error);
      return res.status(500).json({ error: "Khong the xoa lab" });
    }
  },
);
app.post(
  "/api/admin/article-funnel-lab/preview-link",
  requireArticleFunnelLab,
  async (req, res) => {
    try {
      const rawConfig =
        req.body?.config && typeof req.body.config === "object"
          ? req.body.config
          : req.body;
      const previewConfig = await resolveArticleFunnelConfig(
        applyUserTikTokIosLabVtPreset(rawConfig, req.currentUser),
      );
      const expiresAt = Date.now() + ARTICLE_FUNNEL_PREVIEW_TOKEN_TTL_MS;
      const token = createArticleFunnelPreviewLinkToken({
        v: 1,
        exp: expiresAt,
        config: previewConfig,
      });
      const previewSlug = normalizeArticleFunnelPreviewSlug(
        previewConfig.slug || previewConfig.title,
      );
      const previewUrl = `${BASE_URL}/_lab/article-funnel/${previewSlug}/${token}`;
      return res.json({
        ok: true,
        preview_url: previewUrl,
        expires_at: new Date(expiresAt).toISOString(),
      });
    } catch (error) {
      console.error("[article-funnel-lab/preview-link]", error);
      return res.status(500).json({ error: "Không thể tạo preview link" });
    }
  },
);
app.post(
  "/api/admin/article-funnel-lab/publish",
  requireArticleFunnelLab,
  async (req, res) => {
    try {
      const database = await getDb();
      const publicBaseUrl = await getPublicBaseUrl();
      const rawConfig =
        req.body?.config && typeof req.body.config === "object"
          ? req.body.config
          : req.body;
      const publishedConfig = await resolveArticleFunnelConfig(
        applyUserTikTokIosLabVtPreset(rawConfig, req.currentUser),
      );
      const routeSlug = normalizeArticleFunnelPreviewSlug(
        publishedConfig.slug || publishedConfig.title,
      );
      if (isReservedPublishedArticleSlug(routeSlug)) {
        return res.status(400).json({
          error: "Slug này đang thuộc nhóm route hệ thống, hãy đổi slug khác.",
        });
      }
      const conflictingLink = await findShortLinkSlugConflict(
        database,
        routeSlug,
      );
      if (conflictingLink) {
        return res.status(409).json({
          error: `Slug /${routeSlug} đang được dùng bởi link rút gọn thường. Hãy đổi slug khác để tránh đè deeplink thường.`,
        });
      }
      const requestedDomainHostname = normalizeDomainHost(
        publishedConfig.source_domain,
      );
      const activeRequestedDomain = requestedDomainHostname
        ? await resolveActiveDomainHostname(database, requestedDomainHostname)
        : null;
      const fallbackDomainHostname = normalizeDomainHost(publicBaseUrl);
      const selectedDomainHostname =
        activeRequestedDomain || fallbackDomainHostname || null;
      const publishedSnapshotExpiresAt =
        Date.now() + ARTICLE_FUNNEL_PUBLISHED_SNAPSHOT_TOKEN_TTL_MS;
      const publishedSnapshotToken = encodeArticleFunnelPreviewToken(
        buildArticleFunnelPublishedSnapshotPayload({
          config: publishedConfig,
          routeSlug,
          domainHostname: selectedDomainHostname,
          expiresAt: publishedSnapshotExpiresAt,
        }),
      );
      const publishedConfigWithSnapshot = {
        ...publishedConfig,
        published_snapshot_token: publishedSnapshotToken,
        published_snapshot_expires_at: new Date(
          publishedSnapshotExpiresAt,
        ).toISOString(),
      };
      const draftLabId = Number(req.body?.lab_id || 0);
      if (Number.isInteger(draftLabId) && draftLabId > 0) {
        const draftLab = await database.getArticleFunnelLabById(draftLabId);
        if (!draftLab) {
          return res
            .status(404)
            .json({ error: "Khong tim thay lab de publish" });
        }
        if (!canManageArticleFunnelLab(req.currentUser, draftLab)) {
          return res
            .status(403)
            .json({ error: "Khong co quyen publish lab nay" });
        }
      }
      const conflictingPublishedLab = await findArticleFunnelPublishConflict(
        database,
        routeSlug,
        { draftLabId },
      );
      if (conflictingPublishedLab) {
        return res.status(409).json({
          error: `Slug /${routeSlug} da duoc dung boi mot lab khac. Hay doi slug khac de tranh de bai published va gom nham click.`,
        });
      }
      const saved = await database.upsertArticleFunnel({
        route_slug: routeSlug,
        domain_hostname: selectedDomainHostname,
        title: publishedConfig.title || null,
        config_json: publishedConfigWithSnapshot,
        created_by_user_id: req.currentUser?.id || null,
      });
      if (Number.isInteger(draftLabId) && draftLabId > 0) {
        try {
          await database.updateArticleFunnelLab(draftLabId, {
            name:
              String(req.body?.lab_name || "").trim() ||
              publishedConfig.title ||
              "Lab mới",
            title: publishedConfig.title || null,
            config_json: publishedConfigWithSnapshot,
            published_route_slug: saved.route_slug,
          });
        } catch (labError) {
          console.error("[article-funnel-lab/publish-sync-draft]", labError);
        }
      }
      const publishedUrl = buildArticleFunnelPublicUrl(
        saved.route_slug,
        saved.domain_hostname,
        publicBaseUrl,
      );
      const publishedTest20sUrl = hasArticleFunnelStage(publishedConfig, "20s")
        ? buildArticleFunnelPopupTestUrl(
            saved.route_slug,
            saved.domain_hostname,
            publicBaseUrl,
            "20s",
            Date.now() + ARTICLE_FUNNEL_POPUP_TEST_TOKEN_TTL_MS,
          )
        : "";
      const domainNote =
        requestedDomainHostname &&
        requestedDomainHostname !== selectedDomainHostname
          ? `Domain ${requestedDomainHostname} chua nam trong danh sach domain dang hoat dong, da fallback sang ${selectedDomainHostname || normalizeDomainHost(BASE_URL) || "domain mac dinh"}.`
          : "";
      return res.json({
        ok: true,
        published_url: publishedUrl,
        published_test_20s_url: publishedTest20sUrl,
        route_slug: saved.route_slug,
        domain_hostname: saved.domain_hostname || "",
        snapshot_token: publishedSnapshotToken,
        snapshot_expires_at: new Date(publishedSnapshotExpiresAt).toISOString(),
        domain_note: domainNote,
        updated_at:
          saved.updated_at || saved.created_at || new Date().toISOString(),
      });
    } catch (error) {
      console.error("[article-funnel-lab/publish]", error);
      return res
        .status(500)
        .json({ error: "Khong the publish article funnel" });
    }
  },
);
app.post("/api/article-funnel/track-click", async (req, res) => {
  try {
    const routeSlug = String(
      req.body?.route_slug || req.body?.routeSlug || "",
    ).trim();
    const stageKey = normalizeArticleFunnelStageKey(
      req.body?.stage_key || req.body?.stageKey || "",
    );
    if (!routeSlug || !stageKey) {
      return res.status(400).json({
        error: "route_slug va stage_key la bat buoc",
      });
    }

    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const articleFunnel = await database.getArticleFunnelBySlug(routeSlug);
    if (
      !articleFunnel ||
      !canServePublishedArticleFunnelOnHost(
        articleFunnel,
        getRequestHostname(req),
        publicBaseUrl,
      )
    ) {
      return res.status(404).json({ error: "Khong tim thay article funnel" });
    }

    const config = normalizeArticleFunnelPreviewConfig(
      articleFunnel.config_json || {},
    );
    const stage = (config.stages || []).find(
      (item) => String(item?.stage_key || "").trim() === stageKey,
    );
    if (!stage) {
      return res.status(404).json({ error: "Khong tim thay popup stage" });
    }

    const result = await recordArticleFunnelStageClick({
      database,
      req,
      tracking: {
        articleFunnelId: articleFunnel.id,
        routeSlug: articleFunnel.route_slug,
      },
      stageKey,
    });
    return res.json({
      ok: true,
      route_slug: articleFunnel.route_slug,
      stage_key: stageKey,
      ...result,
    });
  } catch (error) {
    console.error("[article-funnel/track-click]", error);
    return res.status(500).json({ error: "Khong the ghi nhan click" });
  }
});
app.post("/api/article-funnel/bridge-debug", async (req, res) => {
  try {
    const step = String(req.body?.step || "")
      .trim()
      .slice(0, 80);
    if (!step) {
      return res.status(400).json({ error: "step la bat buoc" });
    }
    const requestId = String(
      req.body?.request_id || req.body?.requestId || req.requestId || "",
    )
      .trim()
      .slice(0, 80);
    const mode = String(req.body?.mode || "")
      .trim()
      .slice(0, 120);
    const stageKey = normalizeArticleFunnelStageKey(
      req.body?.stage_key || req.body?.stageKey || "",
    );
    const routeSlug = String(req.body?.route_slug || req.body?.routeSlug || "")
      .trim()
      .slice(0, 180);
    const pageUrl = String(req.body?.page_url || req.body?.pageUrl || "")
      .trim()
      .slice(0, 600);
    const targetUrl = String(req.body?.target_url || req.body?.targetUrl || "")
      .trim()
      .slice(0, 600);
    const fallbackUrl = String(
      req.body?.fallback_url || req.body?.fallbackUrl || "",
    )
      .trim()
      .slice(0, 600);
    const details =
      req.body?.details && typeof req.body.details === "object"
        ? JSON.parse(JSON.stringify(req.body.details))
        : null;
    persistArticleFunnelBridgeDebugEvent({
      requestId: requestId || req.requestId || null,
      bridgeRequestId: req.requestId || null,
      step,
      mode: mode || null,
      stageKey: stageKey || null,
      routeSlug: routeSlug || null,
      pageUrl: pageUrl || null,
      targetUrl: targetUrl || null,
      fallbackUrl: fallbackUrl || null,
      refererHost: getRefererHost(req.headers["referer"] || "") || null,
      details,
    });
    return res.json({
      ok: true,
      request_id: requestId || req.requestId || null,
    });
  } catch (error) {
    console.error("[article-funnel/bridge-debug]", error);
    return res.status(500).json({ error: "Khong the ghi nhan bridge debug" });
  }
});
app.get("/api/article-funnel/bridge-debug", async (req, res) => {
  try {
    if (!(await isAdminRequest(req))) {
      return res.status(403).json({ error: "Forbidden" });
    }
    const requestId = String(req.query?.request_id || "").trim();
    const limit = Number(req.query?.limit || 50) || 50;
    return res.json({
      ok: true,
      events: readRecentArticleFunnelBridgeDebugEvents(limit, requestId),
    });
  } catch (error) {
    console.error("[article-funnel/bridge-debug:list]", error);
    return res.status(500).json({ error: "Khong the doc bridge debug" });
  }
});
app.get(
  ["/_lab/article-funnel/:slug/:token", "/_lab/article-funnel/:slug/:token/"],
  async (req, res) => {
    try {
      const showPopupTestButton = await isAdminRequest(req);
      const payload = resolveArticleFunnelPreviewToken(req.params.token);
      const config = normalizeArticleFunnelPreviewConfig(payload?.config || {});
      const canonicalUrl = `${BASE_URL}/_lab/article-funnel/${encodeURIComponent(req.params.slug || "article-preview")}/${req.params.token}`;
      res.set({
        "Cache-Control": "no-store",
        "Content-Type": "text/html;charset=utf-8",
      });
      return res.send(
        buildArticleFunnelPreviewPage(
          config,
          canonicalUrl,
          `/_lab/article-funnel-launch/${encodeURIComponent(req.params.slug || "article-preview")}/${req.params.token}`,
          { showPopupTestButton },
          `/_lab/article-funnel-bridge/${encodeURIComponent(req.params.slug || "article-preview")}/${req.params.token}`,
          `/_lab/article-funnel-go/${encodeURIComponent(req.params.slug || "article-preview")}/${req.params.token}`,
        ),
      );
    } catch (error) {
      const code = String(error?.message || "");
      const status =
        code === "PREVIEW_TOKEN_EXPIRED" || code.startsWith("INVALID_PREVIEW_")
          ? 400
          : 500;
      return res
        .status(status)
        .send("Preview link không hợp lệ hoặc đã hết hạn");
    }
  },
);
app.get(
  [
    "/_lab/article-funnel-launch/:slug/:token/:stageKey",
    "/_lab/article-funnel-launch/:slug/:token/:stageKey/",
  ],
  async (req, res) => {
    try {
      const payload = resolveArticleFunnelPreviewToken(req.params.token);
      const config = normalizeArticleFunnelPreviewConfig(payload?.config || {});
      const canonicalUrl = `${BASE_URL}/_lab/article-funnel-launch/${encodeURIComponent(req.params.slug || "article-preview")}/${req.params.token}/${encodeURIComponent(req.params.stageKey || "")}`;
      return await handleArticleFunnelStageLaunch({
        req,
        res,
        config,
        stageKey: String(req.params.stageKey || "").trim(),
        canonicalUrl,
      });
    } catch (error) {
      const code = String(error?.message || "");
      const status =
        code === "PREVIEW_TOKEN_EXPIRED" || code.startsWith("INVALID_PREVIEW_")
          ? 400
          : 500;
      return res
        .status(status)
        .send("Launch link khong hop le hoac da het han");
    }
  },
);
app.get(
  [
    "/_lab/article-funnel-go/:slug/:token/:stageKey",
    "/_lab/article-funnel-go/:slug/:token/:stageKey/",
  ],
  async (req, res) => {
    try {
      const payload = resolveArticleFunnelPreviewToken(req.params.token);
      const config = normalizeArticleFunnelPreviewConfig(payload?.config || {});
      const canonicalUrl = `${BASE_URL}/_lab/article-funnel-go/${encodeURIComponent(req.params.slug || "article-preview")}/${req.params.token}/${encodeURIComponent(req.params.stageKey || "")}`;
      return await handleArticleFunnelStageDeeplinkRoute({
        req,
        res,
        config,
        stageKey: String(req.params.stageKey || "").trim(),
        canonicalUrl,
      });
    } catch (error) {
      const code = String(error?.message || "");
      const status =
        code === "PREVIEW_TOKEN_EXPIRED" || code.startsWith("INVALID_PREVIEW_")
          ? 400
          : 500;
      return res.status(status).send("Go link khong hop le hoac da het han");
    }
  },
);
app.get(
  [
    "/_lab/article-funnel-bridge/:slug/:token/:stageKey",
    "/_lab/article-funnel-bridge/:slug/:token/:stageKey/",
  ],
  async (req, res) => {
    try {
      const payload = resolveArticleFunnelPreviewToken(req.params.token);
      const config = normalizeArticleFunnelPreviewConfig(payload?.config || {});
      const canonicalUrl = `${BASE_URL}/_lab/article-funnel-bridge/${encodeURIComponent(req.params.slug || "article-preview")}/${req.params.token}/${encodeURIComponent(req.params.stageKey || "")}`;
      return await handleArticleFunnelStageLaunch({
        req,
        res,
        config,
        stageKey: String(req.params.stageKey || "").trim(),
        canonicalUrl,
        launchOptions: {
          preferPopup20sDirectBridgeFlow: true,
        },
      });
    } catch (error) {
      const code = String(error?.message || "");
      const status =
        code === "PREVIEW_TOKEN_EXPIRED" || code.startsWith("INVALID_PREVIEW_")
          ? 400
          : 500;
      return res
        .status(status)
        .send("Bridge link khong hop le hoac da het han");
    }
  },
);
app.get(["/af/:slug", "/af/:slug/"], async (req, res) => {
  try {
    const desktopNotFound = sendArticleFunnelDesktopNotFound(req, res);
    if (desktopNotFound) return desktopNotFound;
    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const articleFunnel = await resolvePublishedArticleFunnelRequest(
      database,
      req,
      req.params.slug,
    );
    if (!articleFunnel) {
      return res
        .status(404)
        .sendFile(path.join(__dirname, "..", "public", "404.html"));
    }
    const config = normalizeArticleFunnelPreviewConfig(
      articleFunnel.config_json || {},
    );
    const showPopupTestButton =
      (await isAdminRequest(req)) ||
      isArticleFunnelPopupTestRequestAllowed(
        req,
        articleFunnel.route_slug,
        "20s",
      );
    const canonicalUrl = buildArticleFunnelPublicUrl(
      articleFunnel.route_slug,
      articleFunnel.domain_hostname,
      publicBaseUrl,
    );
    res.set({
      "Cache-Control": "no-store",
      "Content-Type": "text/html;charset=utf-8",
    });
    return res.send(
      buildArticleFunnelPreviewPage(
        config,
        canonicalUrl,
        buildArticleFunnelLaunchBasePath(articleFunnel.route_slug),
        {
          routeSlug: articleFunnel.route_slug,
          showPopupTestButton,
        },
        buildArticleFunnelBridgeBasePath(articleFunnel.route_slug),
        buildArticleFunnelGoBasePath(articleFunnel.route_slug),
        getArticleFunnelRuntimeSnapshotToken(articleFunnel),
      ),
    );
  } catch (error) {
    console.error("[article-funnel/published]", error);
    return res.status(500).send("Khong the mo article funnel");
  }
});
app.get(
  ["/af-bridge/:slug/:stageKey", "/af-bridge/:slug/:stageKey/"],
  async (req, res) => {
    try {
      const desktopNotFound = sendArticleFunnelDesktopNotFound(req, res);
      if (desktopNotFound) return desktopNotFound;
      const database = await getDb();
      const publicBaseUrl = await getPublicBaseUrl();
      const articleFunnel = await resolvePublishedArticleFunnelRequest(
        database,
        req,
        req.params.slug,
      );
      if (!articleFunnel) {
        return res
          .status(404)
          .sendFile(path.join(__dirname, "..", "public", "404.html"));
      }
      const config = normalizeArticleFunnelPreviewConfig(
        articleFunnel.config_json || {},
      );
      const canonicalUrl = `${buildArticleFunnelPublicUrl(
        articleFunnel.route_slug,
        articleFunnel.domain_hostname,
        publicBaseUrl,
      ).replace(
        /\/+$/,
        "",
      )}/bridge/${encodeURIComponent(req.params.stageKey || "")}`;
      return await handleArticleFunnelStageLaunch({
        req,
        res,
        config,
        stageKey: String(req.params.stageKey || "").trim(),
        canonicalUrl,
        tracking: {
          articleFunnelId: articleFunnel.id,
          routeSlug: articleFunnel.route_slug,
        },
        launchOptions: {
          preferPopup20sDirectBridgeFlow: true,
        },
      });
    } catch (error) {
      console.error("[article-funnel/published-bridge]", error);
      return res.status(500).send("Khong the mo article funnel bridge");
    }
  },
);
app.get(
  ["/af-go/:slug/:stageKey", "/af-go/:slug/:stageKey/"],
  async (req, res) => {
    try {
      const desktopNotFound = sendArticleFunnelDesktopNotFound(req, res);
      if (desktopNotFound) return desktopNotFound;
      const database = await getDb();
      const publicBaseUrl = await getPublicBaseUrl();
      const articleFunnel = await resolvePublishedArticleFunnelRequest(
        database,
        req,
        req.params.slug,
      );
      if (!articleFunnel) {
        return res
          .status(404)
          .sendFile(path.join(__dirname, "..", "public", "404.html"));
      }
      const config = normalizeArticleFunnelPreviewConfig(
        articleFunnel.config_json || {},
      );
      const canonicalUrl = `${buildArticleFunnelPublicUrl(
        articleFunnel.route_slug,
        articleFunnel.domain_hostname,
        publicBaseUrl,
      ).replace(
        /\/+$/,
        "",
      )}/go/${encodeURIComponent(req.params.stageKey || "")}`;
      return await handleArticleFunnelStageDeeplinkRoute({
        req,
        res,
        config,
        stageKey: String(req.params.stageKey || "").trim(),
        canonicalUrl,
        tracking: {
          articleFunnelId: articleFunnel.id,
          routeSlug: articleFunnel.route_slug,
        },
      });
    } catch (error) {
      console.error("[article-funnel/published-go]", error);
      return res.status(500).send("Khong the mo article funnel deeplink");
    }
  },
);
app.get(
  ["/af-launch/:slug/:stageKey", "/af-launch/:slug/:stageKey/"],
  async (req, res) => {
    try {
      const desktopNotFound = sendArticleFunnelDesktopNotFound(req, res);
      if (desktopNotFound) return desktopNotFound;
      const database = await getDb();
      const publicBaseUrl = await getPublicBaseUrl();
      const articleFunnel = await resolvePublishedArticleFunnelRequest(
        database,
        req,
        req.params.slug,
      );
      if (!articleFunnel) {
        return res
          .status(404)
          .sendFile(path.join(__dirname, "..", "public", "404.html"));
      }
      const config = normalizeArticleFunnelPreviewConfig(
        articleFunnel.config_json || {},
      );
      const canonicalUrl = `${buildArticleFunnelPublicUrl(
        articleFunnel.route_slug,
        articleFunnel.domain_hostname,
        publicBaseUrl,
      ).replace(
        /\/+$/,
        "",
      )}/launch/${encodeURIComponent(req.params.stageKey || "")}`;
      return await handleArticleFunnelStageLaunch({
        req,
        res,
        config,
        stageKey: String(req.params.stageKey || "").trim(),
        canonicalUrl,
        tracking: {
          articleFunnelId: articleFunnel.id,
          routeSlug: articleFunnel.route_slug,
        },
      });
    } catch (error) {
      console.error("[article-funnel/published-launch]", error);
      return res.status(500).send("Khong the launch article funnel");
    }
  },
);
app.get(
  ["/:slug/go/:stageKey", "/:slug/go/:stageKey/"],
  async (req, res, next) => {
    try {
      const routeSlug = String(req.params.slug || "").trim();
      if (isReservedPublishedArticleSlug(routeSlug)) {
        return next();
      }
      const database = await getDb();
      const publicBaseUrl = await getPublicBaseUrl();
      const conflictingLink = await findShortLinkSlugConflict(
        database,
        routeSlug,
      );
      if (conflictingLink) {
        return next();
      }
      const articleFunnel = await resolvePublishedArticleFunnelRequest(
        database,
        req,
        routeSlug,
      );
      if (
        !articleFunnel ||
        !canServePublishedArticleFunnelOnHost(
          articleFunnel,
          getRequestHostname(req),
          publicBaseUrl,
        )
      ) {
        return next();
      }
      const desktopNotFound = sendArticleFunnelDesktopNotFound(req, res);
      if (desktopNotFound) return desktopNotFound;
      const config = normalizeArticleFunnelPreviewConfig(
        articleFunnel.config_json || {},
      );
      const canonicalUrl = `${buildArticleFunnelPublicUrl(
        articleFunnel.route_slug,
        articleFunnel.domain_hostname,
        publicBaseUrl,
      ).replace(
        /\/+$/,
        "",
      )}/go/${encodeURIComponent(req.params.stageKey || "")}`;
      return await handleArticleFunnelStageDeeplinkRoute({
        req,
        res,
        config,
        stageKey: String(req.params.stageKey || "").trim(),
        canonicalUrl,
        tracking: {
          articleFunnelId: articleFunnel.id,
          routeSlug: articleFunnel.route_slug,
        },
      });
    } catch (error) {
      console.error("[article-funnel/published-go-direct]", error);
      return res.status(500).send("Khong the mo article funnel deeplink");
    }
  },
);
app.get(
  ["/:slug/bridge/:stageKey", "/:slug/bridge/:stageKey/"],
  async (req, res, next) => {
    try {
      const routeSlug = String(req.params.slug || "").trim();
      if (isReservedPublishedArticleSlug(routeSlug)) {
        return next();
      }
      const database = await getDb();
      const publicBaseUrl = await getPublicBaseUrl();
      const conflictingLink = await findShortLinkSlugConflict(
        database,
        routeSlug,
      );
      if (conflictingLink) {
        return next();
      }
      const articleFunnel = await resolvePublishedArticleFunnelRequest(
        database,
        req,
        routeSlug,
      );
      if (
        !articleFunnel ||
        !canServePublishedArticleFunnelOnHost(
          articleFunnel,
          getRequestHostname(req),
          publicBaseUrl,
        )
      ) {
        return next();
      }
      const desktopNotFound = sendArticleFunnelDesktopNotFound(req, res);
      if (desktopNotFound) return desktopNotFound;
      const config = normalizeArticleFunnelPreviewConfig(
        articleFunnel.config_json || {},
      );
      const canonicalUrl = `${buildArticleFunnelPublicUrl(
        articleFunnel.route_slug,
        articleFunnel.domain_hostname,
        publicBaseUrl,
      ).replace(
        /\/+$/,
        "",
      )}/bridge/${encodeURIComponent(req.params.stageKey || "")}`;
      return await handleArticleFunnelStageLaunch({
        req,
        res,
        config,
        stageKey: String(req.params.stageKey || "").trim(),
        canonicalUrl,
        tracking: {
          articleFunnelId: articleFunnel.id,
          routeSlug: articleFunnel.route_slug,
        },
        launchOptions: {
          preferPopup20sDirectBridgeFlow: true,
        },
      });
    } catch (error) {
      console.error("[article-funnel/published-bridge-direct]", error);
      return res.status(500).send("Khong the mo article funnel bridge");
    }
  },
);
app.get(
  ["/:slug/launch/:stageKey", "/:slug/launch/:stageKey/"],
  async (req, res, next) => {
    try {
      const routeSlug = String(req.params.slug || "").trim();
      if (isReservedPublishedArticleSlug(routeSlug)) {
        return next();
      }
      const database = await getDb();
      const publicBaseUrl = await getPublicBaseUrl();
      const conflictingLink = await findShortLinkSlugConflict(
        database,
        routeSlug,
      );
      if (conflictingLink) {
        return next();
      }
      const articleFunnel = await resolvePublishedArticleFunnelRequest(
        database,
        req,
        routeSlug,
      );
      if (
        !articleFunnel ||
        !canServePublishedArticleFunnelOnHost(
          articleFunnel,
          getRequestHostname(req),
          publicBaseUrl,
        )
      ) {
        return next();
      }
      const desktopNotFound = sendArticleFunnelDesktopNotFound(req, res);
      if (desktopNotFound) return desktopNotFound;
      const config = normalizeArticleFunnelPreviewConfig(
        articleFunnel.config_json || {},
      );
      const canonicalUrl = `${buildArticleFunnelPublicUrl(
        articleFunnel.route_slug,
        articleFunnel.domain_hostname,
        publicBaseUrl,
      ).replace(
        /\/+$/,
        "",
      )}/launch/${encodeURIComponent(req.params.stageKey || "")}`;
      return await handleArticleFunnelStageLaunch({
        req,
        res,
        config,
        stageKey: String(req.params.stageKey || "").trim(),
        canonicalUrl,
        tracking: {
          articleFunnelId: articleFunnel.id,
          routeSlug: articleFunnel.route_slug,
        },
      });
    } catch (error) {
      console.error("[article-funnel/published-launch-direct]", error);
      return res.status(500).send("Khong the launch article funnel");
    }
  },
);
app.get("/:slug", async (req, res, next) => {
  try {
    const routeSlug = String(req.params.slug || "").trim();
    if (isReservedPublishedArticleSlug(routeSlug)) {
      return next();
    }
    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const articleFunnel = await resolvePublishedArticleFunnelRequest(
      database,
      req,
      routeSlug,
    );
    if (
      !articleFunnel ||
      !canServePublishedArticleFunnelOnHost(
        articleFunnel,
        getRequestHostname(req),
        publicBaseUrl,
      )
    ) {
      return next();
    }
    const desktopNotFound = sendArticleFunnelDesktopNotFound(req, res);
    if (desktopNotFound) return desktopNotFound;
    const config = normalizeArticleFunnelPreviewConfig(
      articleFunnel.config_json || {},
    );
    const showPopupTestButton =
      (await isAdminRequest(req)) ||
      isArticleFunnelPopupTestRequestAllowed(
        req,
        articleFunnel.route_slug,
        "20s",
      );
    const canonicalUrl = buildArticleFunnelPublicUrl(
      articleFunnel.route_slug,
      articleFunnel.domain_hostname,
      publicBaseUrl,
    );
    res.set({
      "Cache-Control": "no-store",
      "Content-Type": "text/html;charset=utf-8",
    });
    return res.send(
      buildArticleFunnelPreviewPage(
        config,
        canonicalUrl,
        buildArticleFunnelLaunchBasePath(articleFunnel.route_slug),
        {
          routeSlug: articleFunnel.route_slug,
          showPopupTestButton,
        },
        buildArticleFunnelBridgeBasePath(articleFunnel.route_slug),
        buildArticleFunnelGoBasePath(articleFunnel.route_slug),
        getArticleFunnelRuntimeSnapshotToken(articleFunnel),
      ),
    );
  } catch (error) {
    console.error("[article-funnel/published-direct]", error);
    return res.status(500).send("Khong the mo article funnel");
  }
});
app.get("/favicon.ico", (_req, res) => {
  res.type("image/svg+xml");
  res.set("Cache-Control", "public, max-age=86400");
  res.sendFile(path.join(__dirname, "..", "public", "favicon.svg"));
});

app.use(
  express.static(path.join(__dirname, "..", "public"), {
    index: false,
    setHeaders: (res, filePath) => {
      const extension = path.extname(String(filePath || "")).toLowerCase();
      if (
        [
          ".js",
          ".css",
          ".svg",
          ".png",
          ".jpg",
          ".jpeg",
          ".webp",
          ".gif",
          ".ico",
          ".woff",
          ".woff2",
        ].includes(extension)
      ) {
        res.setHeader("Cache-Control", "public, max-age=86400");
      }
    },
  }),
);

app.get("/robots.txt", (_, res) => {
  res.set("Content-Type", "text/plain");
  res.set("Cache-Control", "public, max-age=86400");
  res.send(
    [
      "User-agent: *",
      "Allow: /",
      "Disallow: /api/",
      "Disallow: /dashboard",
      "Disallow: /links",
      "Disallow: /create",
      "Disallow: /qr",
      "Disallow: /bio",
      "Disallow: /integrations",
      "Disallow: /team",
      "Disallow: /pricing",
      "Disallow: /stats",
      "Disallow: /account",
      "Disallow: /admin",
      "Disallow: /app",
      "Disallow: /index.html",
      `Sitemap: ${BASE_URL}/sitemap.xml`,
      "",
    ].join("\n"),
  );
});

app.get("/sitemap.xml", (_req, res) => {
  const sitemapEntries = [
    {
      loc: `${BASE_URL}/`,
      lastmod: fs
        .statSync(path.join(__dirname, "..", "public", "landing.html"))
        .mtime.toISOString(),
      changefreq: "weekly",
      priority: "1.0",
    },
    ...publicResourcePages.map((page) => ({
      loc: `${BASE_URL}${page.pathname}`,
      lastmod: fs.statSync(page.templatePath).mtime.toISOString(),
      changefreq: page.changefreq || "monthly",
      priority: page.priority || "0.8",
    })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapEntries
  .map(
    (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${entry.lastmod}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
  )
  .join("\n")}
</urlset>`;
  res.type("application/xml").send(xml);
});

// ── Multer ───────────────────────────────────────────────────────────────────
const uploadsDir = path.join(__dirname, "..", "public", "uploads");
try {
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
} catch (_) {}

const memStorage = multer.memoryStorage();
const CLOUDINARY_VIDEO_MAX_BYTES = 200 * 1024 * 1024;
const CLOUDINARY_VIDEO_FOLDER = "rutgonlink/videos";
const VIDEO_REMOTE_UPLOAD_OK = R2_VIDEO_OK || CLOUDINARY_OK;
const IMAGE_REMOTE_UPLOAD_OK = R2_IMAGE_OK || CLOUDINARY_OK;

const upload = multer({
  storage: IMAGE_REMOTE_UPLOAD_OK
    ? memStorage
    : multer.diskStorage({
        destination: (_, __, cb) => cb(null, uploadsDir),
        filename: (_, file, cb) =>
          cb(null, nanoid(12) + path.extname(file.originalname).toLowerCase()),
      }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_, file, cb) =>
    cb(null, /\.(jpg|jpeg|png|webp|gif)$/i.test(file.originalname)),
});

const facebookMediaUpload = multer({
  storage: memStorage,
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const extension = path.extname(file.originalname || "").toLowerCase();
    const supported = /^image\/(jpeg|png|webp|gif|bmp|tiff)$/i.test(file.mimetype || "") || /^video\/(mp4|quicktime|webm)$/i.test(file.mimetype || "") || /\.(jpg|jpeg|png|webp|gif|bmp|tiff|mp4|mov|webm)$/i.test(extension);
    cb(supported ? null : new Error("Facebook media format is not supported."), supported);
  },
});

function handleFacebookMediaUpload(req, res, next) {
  facebookMediaUpload.single("media")(req, res, (error) => {
    if (!error) return next();
    if (error.code === "LIMIT_FILE_SIZE") return res.status(413).json({ message: "Ảnh/video tối đa 4 MB khi đăng qua Vercel." });
    return res.status(400).json({ message: error.message || "File media không hợp lệ." });
  });
}

function handleFacebookPublishMediaUpload(req, res, next) {
  facebookMediaUpload.array("media", 10)(req, res, (error) => {
    if (!error) return next();
    if (error.code === "LIMIT_FILE_SIZE") return res.status(413).json({ message: "Mỗi ảnh/video tối đa 4 MB khi đăng trực tiếp." });
    if (error.code === "LIMIT_UNEXPECTED_FILE") return res.status(400).json({ message: "Có thể chọn tối đa 10 ảnh/video mỗi lần." });
    return res.status(400).json({ message: error.message || "File media không hợp lệ." });
  });
}
app.get("/api/facebook/media/signature", requireFacebookPublisher, async (req, res) => {
  const fileName = String(req.query?.filename || "").trim();
  const contentType = String(req.query?.content_type || "").trim().toLowerCase();
  if (!/^video\/(mp4|quicktime|webm|x-msvideo|x-matroska)$/.test(contentType) && !/\.(mp4|mov|webm|avi|mkv)$/i.test(fileName)) {
    return res.status(400).json({ code: "UNSUPPORTED_VIDEO", message: "Facebook Publisher chỉ hỗ trợ video MP4, MOV, WebM, AVI hoặc MKV." });
  }
  try {
    const signed = await createFacebookPublisherR2UploadSignature(req.currentUser?.id, { originalName: fileName, contentType });
    return res.json({ uploadUrl: signed.uploadUrl, publicUrl: signed.publicUrl, key: signed.key, contentType: signed.contentType, maxBytes: signed.maxBytes });
  } catch (error) {
    console.error("[facebook/media-signature] failed", error.message);
    return res.status(503).json({ code: "FACEBOOK_MEDIA_STORAGE_UNAVAILABLE", message: "R2 chưa sẵn sàng cho video Facebook." });
  }
});
async function publishFacebookPageContent({ page, pageToken, content, commentLines, commentLinks, scheduledPublishTime, isAiGenerated, imageFiles, remoteMediaItems }) {
  const postIds = [];
  const postLinks = [];
  let primaryPost = null;
  const photoIds = [];
  for (const file of imageFiles) {
    const form = new FormData();
    form.append("source", new Blob([file.buffer], { type: file.mimetype }), file.originalname);
    form.append("published", "false");
    form.append("access_token", pageToken);
    const photo = await graphRequest("/" + page.id + "/photos", { method: "POST", body: form });
    if (!photo.id) throw new Error("Facebook did not return a photo id.");
    photoIds.push(photo.id);
  }
  if (photoIds.length) {
    const feedParams = getFacebookAttachedMediaParameters(photoIds, content, pageToken, scheduledPublishTime, isAiGenerated);
    primaryPost = await graphRequest("/" + page.id + "/feed", { method: "POST", body: new URLSearchParams(feedParams) });
    const postId = resolveFacebookPublishedPostId(primaryPost);
    if (postId) postIds.push(postId);
  }
  for (const media of remoteMediaItems) {
    const form = new FormData();
    form.append("file_url", buildR2VideoPublicUrl(media.key));
    if (content) form.append("description", content);
    form.append("access_token", pageToken);
    const publishParams = getFacebookPublishParameters(scheduledPublishTime, isAiGenerated);
    form.append("published", publishParams.published);
    if (publishParams.scheduled_publish_time) form.append("scheduled_publish_time", publishParams.scheduled_publish_time);
    if (publishParams.is_ai_generated) form.append("is_ai_generated", publishParams.is_ai_generated);
    const videoPost = await graphRequest("/" + page.id + "/videos", { method: "POST", body: form });
    const videoPostId = resolveFacebookPublishedPostId(videoPost);
    if (videoPostId) postIds.push(videoPostId);
    if (!primaryPost) primaryPost = videoPost;
  }
  if (!postIds.length) {
    const feedParams = { ...(content ? { message: content } : {}), access_token: pageToken, ...getFacebookPublishParameters(scheduledPublishTime, isAiGenerated) };
    primaryPost = await graphRequest("/" + page.id + "/feed", { method: "POST", body: new URLSearchParams(feedParams) });
    const postId = resolveFacebookPublishedPostId(primaryPost);
    if (postId) postIds.push(postId);
  }
  let publishedPost = null;
  if (primaryPost && postIds.length && !scheduledPublishTime && !remoteMediaItems.length) {
    publishedPost = await graphRequest("/" + encodeURIComponent(postIds[0]) + "?fields=id,is_published,is_hidden,from,permalink_url&access_token=" + encodeURIComponent(pageToken));
    if (publishedPost.is_published !== true || publishedPost.is_hidden === true) throw new Error("Facebook did not expose this post in the public Page feed.");
  }
  let commentsPosted = 0;
  let commentError = null;
  for (const postId of postIds) {
    if (!commentLinks.length) break;
    const commentResult = await postFacebookCommentsWithRetry(postId, commentLines, pageToken);
    commentsPosted += commentResult.posted;
    commentError = commentError || commentResult.error;
  }
  return {
    ok: true,
    pageId: page.id,
    pageName: page.name,
    postId: postIds[0] || null,
    postIds,
    permalinkUrl: publishedPost?.permalink_url || null,
    isPublished: Boolean(postIds.length),
    commentCount: commentsPosted,
    commentError: commentError ? commentError.message : null,
  };
}
app.post("/api/facebook/publish", requireFacebookPublisher, handleFacebookPublishMediaUpload, async (req, res) => {
  const requestStartedAt = Date.now();
  try {
    const connection = getFacebookConnection(req.currentUser);
    if (!connection) return res.status(409).json({ code: "FACEBOOK_NOT_CONNECTED", message: "Facebook is not connected." });
    const content = String(req.body && req.body.content || "").trim();
    const isAiGenerated = String(req.body && req.body.isAiGenerated || "").toLowerCase() === "true";
    const commentLines = String(req.body && req.body.commentLink || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const commentLinks = commentLines.map((line) => line.match(/https?:\/\/[^\s]+/i)?.[0]?.replace(/[),.;!?]+$/g, "")).filter(Boolean);
    const scheduledAt = String(req.body && req.body.scheduledAt || "").trim();
    const pageIds = JSON.parse(String(req.body && req.body.pageIds || "[]"));
    const remoteMediaItems = (() => {
      try {
        const parsed = JSON.parse(String(req.body && req.body.remoteMediaItems || "[]"));
        return Array.isArray(parsed) ? parsed : [];
      } catch (_) {
        return [];
      }
    })().map((item) => ({
      key: String(item?.key || "").trim(),
      type: String(item?.type || "").trim().toLowerCase(),
      name: String(item?.name || "").trim(),
    }));
    const legacyRemoteKey = String(req.body && req.body.mediaKey || "").trim();
    if (legacyRemoteKey) remoteMediaItems.push({ key: legacyRemoteKey, type: String(req.body && req.body.mediaType || "").trim().toLowerCase(), name: String(req.body && req.body.mediaName || "").trim() });
    const imageFiles = Array.isArray(req.files) ? req.files : [];
    const cleanupMedia = String(req.body && req.body.cleanupMedia || "true") !== "false";
    if (remoteMediaItems.some((item) => item.type !== "video" || !isFacebookPublisherR2KeyForUser(item.key, req.currentUser?.id))) return res.status(400).json({ message: "Nguồn video R2 không hợp lệ." });
    if (imageFiles.length + remoteMediaItems.length > 10) return res.status(400).json({ message: "Có thể chọn tối đa 10 ảnh/video mỗi lần." });
    if (!content && !imageFiles.length && !remoteMediaItems.length) return res.status(400).json({ message: "Post content or media is required." });

    let scheduledPublishTime = null;
    if (scheduledAt) {
      const scheduledMs = Date.parse(scheduledAt);
      const minMs = Date.now() + 10 * 60 * 1000;
      const maxMs = Date.now() + 75 * 24 * 60 * 60 * 1000;
      if (!Number.isFinite(scheduledMs) || scheduledMs < minMs || scheduledMs > maxMs) return res.status(400).json({ message: "Scheduled time must be between 10 minutes and 75 days from now." });

      scheduledPublishTime = String(Math.floor(scheduledMs / 1000));
    }

    if (!Array.isArray(pageIds) || !pageIds.length) return res.status(400).json({ message: "Select at least one Page." });
    if (commentLines.length !== commentLinks.length) return res.status(400).json({ message: "Each comment line must include an http:// or https:// URL." });
    const selected = connection.pages.filter((page) => pageIds.includes(String(page.id)));
    if (selected.length !== pageIds.length) return res.status(400).json({ message: "Invalid Page selection." });
    const results = await mapWithConcurrency(selected, 4, async (page) => {
      let publishedPostId = null;
      try {
        const pageToken = decryptSensitiveValue(page.access_token);
        if (!pageToken) throw new Error("Page token is unavailable for " + page.name + ".");
        const result = await publishFacebookPageContent({
          page,
          pageToken,
          content,
          commentLines,
          commentLinks,
          scheduledPublishTime,
          isAiGenerated,
          imageFiles,
          remoteMediaItems,
        });
        publishedPostId = result.postId;
        return result;
      } catch (error) {
        console.error("[facebook/publish] page failed", JSON.stringify({
          pageId: page.id,
          pageName: page.name,
          durationMs: Date.now() - requestStartedAt,
          postId: publishedPostId,
          code: error.code || null,
          httpStatus: error.httpStatus || null,
          fbtraceId: error.fbtraceId || null,
          message: error.message || "Facebook could not process this Page.",
        }));
        return { ok: false, pageId: page.id, pageName: page.name, postId: publishedPostId, error: error.message || "Facebook could not process this Page.", code: error.code || null, fbtraceId: error.fbtraceId || null, retryable: error.retryable !== false && !publishedPostId };
      }
    });
    const succeeded = results.filter((result) => result.ok).length;
    const failed = results.filter((result) => !result.ok).length;
    let scheduledCommentQueueCount = 0;
    let scheduledCommentQueueError = null;
    if (scheduledPublishTime && commentLinks.length) {
      try {
        const database = await getDb();
        const queueRows = buildFacebookScheduledCommentRows({
          userId: req.currentUser.id,
          scheduledFor: new Date(Number(scheduledPublishTime) * 1000).toISOString(),
          commentLines,
          results,
        });
        const queued = await database.createFacebookScheduledComments(queueRows);
        scheduledCommentQueueCount = queued.length;
      } catch (queueError) {
        scheduledCommentQueueError = queueError.message || "Could not queue scheduled comments.";
        console.error("[facebook/publish] scheduled comment queue failed", scheduledCommentQueueError);
      }
    }
    let mediaCleaned = false;
    if (remoteMediaItems.length && cleanupMedia && !scheduledPublishTime && succeeded === selected.length) {
      try {
        const cleanupResults = await Promise.all(remoteMediaItems.map((item) => deleteFacebookPublisherR2Object(item.key, req.currentUser?.id)));
        mediaCleaned = cleanupResults.every(Boolean);
      } catch (cleanupError) {
        console.error("[facebook/publish] R2 cleanup failed", cleanupError.message);
      }
    }
    const message = scheduledPublishTime
      ? "Scheduled for " + succeeded + "/" + selected.length + " Pages." + (scheduledCommentQueueError ? " Comment queue warning." : "")
      : "Published successfully on " + succeeded + "/" + selected.length + " Pages.";
    console.info("[facebook/publish] complete", JSON.stringify({
      durationMs: Date.now() - requestStartedAt,
      succeeded,
      failed,
      scheduled: Boolean(scheduledPublishTime),
    }));
    return res.status(succeeded ? 200 : 502).json({ message, scheduledAt: scheduledAt || null, results, succeeded, failed, mediaCleaned, scheduledCommentQueueCount, scheduledCommentQueueError });
  } catch (error) {
    console.error("[facebook/publish] fatal", JSON.stringify({
      durationMs: Date.now() - requestStartedAt,
      code: error.code || null,
      message: error.message || "Could not publish to Facebook.",
    }));
    return res.status(502).json({ code: "FACEBOOK_PUBLISH_FAILED", message: error.message || "Could not publish to Facebook." });
  }
});
function hasFacebookCommentWithText(comments, commentText) {
  const expected = String(commentText || "").trim();
  if (!expected) return false;
  return (Array.isArray(comments) ? comments : []).some(
    (comment) => String(comment?.message || "").trim() === expected,
  );
}

async function findFacebookExistingComment(postId, commentText, pageToken) {
  const payload = await graphRequest("/" + encodeURIComponent(postId) + "/comments?fields=id,message&limit=100&access_token=" + encodeURIComponent(pageToken));
  const comments = Array.isArray(payload?.data) ? payload.data : [];
  return hasFacebookCommentWithText(comments, commentText)
    ? comments.find((comment) => String(comment?.message || "").trim() === String(commentText || "").trim()) || null
    : null;
}

async function processFacebookScheduledComment(database, job) {
  const claimed = await database.claimFacebookScheduledComment(job.id);
  if (!claimed) return { status: "skipped" };
  const user = await database.getUserById(job.user_id);
  const { page } = getFacebookPageForUser(user, job.page_id);
  if (!page) throw new Error("Facebook Page is no longer connected.");
  const pageToken = getFacebookPageToken(page);
  const post = await graphRequest("/" + encodeURIComponent(job.post_id) + "?fields=id,is_published,is_hidden&access_token=" + encodeURIComponent(pageToken));
  if (post.is_published !== true || post.is_hidden === true) {
    await database.updateFacebookScheduledComment(job.id, {
      status: "pending",
      last_error: "Facebook has not published this scheduled post yet.",
      processing_started_at: null,
    });
    return { status: "deferred" };
  }
  const existingComment = await findFacebookExistingComment(job.post_id, job.comment_text, pageToken);
  if (existingComment) {
    await database.updateFacebookScheduledComment(job.id, {
      status: "posted",
      last_error: null,
      posted_comment_id: existingComment.id || null,
      posted_at: new Date().toISOString(),
      processing_started_at: null,
    });
    return { status: "posted", deduplicated: true };
  }
  const result = await postFacebookCommentsWithRetry(job.post_id, [job.comment_text], pageToken);
  if (result.error) throw result.error;
  await database.updateFacebookScheduledComment(job.id, {
    status: "posted",
    last_error: null,
    posted_comment_id: result.commentIds?.[0] || null,
    posted_at: new Date().toISOString(),
    processing_started_at: null,
  });
  return { status: "posted" };
}

app.get("/api/cron/facebook-scheduled-comments", async (req, res) => {
  const cronSecret = String(process.env.CRON_SECRET || "").trim();
  const authorization = String(req.headers.authorization || "");
  if (!cronSecret || authorization !== "Bearer " + cronSecret) {
    return res.status(401).json({ message: "Unauthorized." });
  }
  try {
    const database = await getDb();
    const jobs = await database.listDueFacebookScheduledComments(new Date().toISOString(), 100);
    const summary = { scanned: jobs.length, posted: 0, deferred: 0, failed: 0, skipped: 0 };
    for (const job of jobs) {
      try {
        const result = await processFacebookScheduledComment(database, job);
        summary[result.status] = (summary[result.status] || 0) + 1;
      } catch (error) {
        const shouldFail = Number(job.attempts || 0) >= 10;
        await database.updateFacebookScheduledComment(job.id, {
          status: shouldFail ? "failed" : "pending",
          last_error: error.message || "Could not post scheduled comment.",
          processing_started_at: null,
        });
        summary.failed += 1;
        console.error("[facebook/cron] scheduled comment failed", JSON.stringify({
          id: job.id,
          pageId: job.page_id,
          postId: job.post_id,
          attempts: job.attempts,
          message: error.message,
        }));
      }
    }
    return res.json({ ok: true, ...summary });
  } catch (error) {
    console.error("[facebook/cron] fatal", error);
    return res.status(500).json({ message: "Could not process scheduled comments." });
  }
});

const videoUploadMw = multer({
  storage: VIDEO_REMOTE_UPLOAD_OK
    ? memStorage
    : multer.diskStorage({
        destination: (_, __, cb) => cb(null, uploadsDir),
        filename: (_, file, cb) =>
          cb(null, nanoid(12) + path.extname(file.originalname).toLowerCase()),
      }),
  limits: { fileSize: CLOUDINARY_VIDEO_MAX_BYTES },
  fileFilter: (_, file, cb) =>
    cb(null, /\.(mp4|webm|mov|avi|mkv)$/i.test(file.originalname)),
});

async function uploadToCloudinary(
  fileBuffer,
  originalName,
  resourceType = "image",
) {
  return new Promise((resolve, reject) => {
    const folder =
      "rutgonlink/" + (resourceType === "video" ? "videos" : "images");
    const opts = {
      folder,
      resource_type: resourceType,
      public_id: nanoid(12),
      ...(resourceType === "video"
        ? {
            eager: [
              {
                format: "jpg",
                transformation: [{ width: 1200, height: 630, crop: "fill" }],
              },
            ],
          }
        : {}),
    };
    const stream = cloudinary.uploader.upload_stream(opts, (err, result) => {
      if (err) return reject(err);
      resolve(result);
    });
    const { Readable } = require("stream");
    const readable = new Readable();
    readable.push(fileBuffer);
    readable.push(null);
    readable.pipe(stream);
  });
}

const VIDEO_EXT_TO_CONTENT_TYPE = {
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".avi": "video/x-msvideo",
  ".mkv": "video/x-matroska",
};

const VIDEO_CONTENT_TYPE_TO_EXT = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "video/x-msvideo": ".avi",
  "video/x-matroska": ".mkv",
};

function normalizeVideoUploadExt(originalName = "", contentType = "") {
  const inputExt = path.extname(String(originalName || "")).toLowerCase();
  if (VIDEO_EXT_TO_CONTENT_TYPE[inputExt]) return inputExt;
  const normalizedType = String(contentType || "")
    .trim()
    .toLowerCase()
    .split(";")[0];
  return VIDEO_CONTENT_TYPE_TO_EXT[normalizedType] || null;
}

function normalizeVideoUploadContentType(originalName = "", contentType = "") {
  const normalizedType = String(contentType || "")
    .trim()
    .toLowerCase()
    .split(";")[0];
  if (VIDEO_CONTENT_TYPE_TO_EXT[normalizedType]) return normalizedType;
  const ext = normalizeVideoUploadExt(originalName, contentType);
  return VIDEO_EXT_TO_CONTENT_TYPE[ext] || "application/octet-stream";
}

function buildR2VideoObjectKey(originalName = "", contentType = "") {
  const ext = normalizeVideoUploadExt(originalName, contentType);
  if (!ext) {
    throw new Error("VIDEO_TYPE_NOT_SUPPORTED");
  }
  return `${R2_VIDEO_PREFIX}/${nanoid(16)}${ext}`;
}

function buildR2VideoPublicUrl(key = "") {
  return `${R2_VIDEO_PUBLIC_BASE_URL}/${String(key || "").replace(/^\/+/, "")}`;
}

const IMAGE_EXT_TO_CONTENT_TYPE = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

const IMAGE_CONTENT_TYPE_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

function normalizeImageUploadExt(originalName = "", contentType = "") {
  const inputExt = path.extname(String(originalName || "")).toLowerCase();
  if (IMAGE_EXT_TO_CONTENT_TYPE[inputExt]) return inputExt;
  const normalizedType = String(contentType || "")
    .trim()
    .toLowerCase()
    .split(";")[0];
  return IMAGE_CONTENT_TYPE_TO_EXT[normalizedType] || null;
}

function normalizeImageUploadContentType(originalName = "", contentType = "") {
  const normalizedType = String(contentType || "")
    .trim()
    .toLowerCase()
    .split(";")[0];
  if (IMAGE_CONTENT_TYPE_TO_EXT[normalizedType]) return normalizedType;
  const ext = normalizeImageUploadExt(originalName, contentType);
  return IMAGE_EXT_TO_CONTENT_TYPE[ext] || "application/octet-stream";
}

function buildR2ImageObjectKey(originalName = "", contentType = "") {
  const ext = normalizeImageUploadExt(originalName, contentType);
  if (!ext) {
    throw new Error("IMAGE_TYPE_NOT_SUPPORTED");
  }
  return `${R2_IMAGE_PREFIX}/${nanoid(16)}${ext}`;
}

function buildR2ImagePublicUrl(key = "") {
  return `${R2_IMAGE_PUBLIC_BASE_URL}/${String(key || "").replace(/^\/+/, "")}`;
}

async function uploadImageBufferToR2(
  fileBuffer,
  { originalName = "", contentType = "" } = {},
) {
  if (!R2_IMAGE_OK || !r2VideoClient) {
    throw new Error("R2_IMAGE_NOT_CONFIGURED");
  }
  const key = buildR2ImageObjectKey(originalName, contentType);
  const normalizedContentType = normalizeImageUploadContentType(
    originalName,
    contentType,
  );
  await r2VideoClient.send(
    new PutObjectCommand({
      Bucket: R2_VIDEO_BUCKET,
      Key: key,
      Body: fileBuffer,
      ContentType: normalizedContentType,
    }),
  );
  return {
    key,
    url: buildR2ImagePublicUrl(key),
    source: "r2",
  };
}

async function createR2VideoUploadSignature({
  originalName = "",
  contentType = "",
} = {}) {
  if (!R2_VIDEO_OK || !r2VideoClient) {
    throw new Error("R2_VIDEO_NOT_CONFIGURED");
  }
  const key = buildR2VideoObjectKey(originalName, contentType);
  const normalizedContentType = normalizeVideoUploadContentType(
    originalName,
    contentType,
  );
  const command = new PutObjectCommand({
    Bucket: R2_VIDEO_BUCKET,
    Key: key,
    ContentType: normalizedContentType,
  });
  const uploadUrl = await getSignedUrl(r2VideoClient, command, {
    expiresIn: 15 * 60,
  });
  return {
    provider: "r2",
    key,
    uploadUrl,
    publicUrl: buildR2VideoPublicUrl(key),
    contentType: normalizedContentType,
  };
}

const FACEBOOK_PUBLISHER_R2_MAX_BYTES = 1024 * 1024 * 1024;

function buildFacebookPublisherR2ObjectKey(userId, originalName = "", contentType = "") {
  const ext = normalizeVideoUploadExt(originalName, contentType);
  if (!ext) throw new Error("VIDEO_TYPE_NOT_SUPPORTED");
  const ownerId = String(userId || "").replace(/[^0-9A-Za-z_-]/g, "");
  if (!ownerId) throw new Error("FACEBOOK_PUBLISHER_USER_REQUIRED");
  return `${R2_FACEBOOK_PUBLISHER_PREFIX}/${ownerId}/${nanoid(20)}${ext}`;
}

async function createFacebookPublisherR2UploadSignature(userId, { originalName = "", contentType = "" } = {}) {
  if (!R2_VIDEO_OK || !r2VideoClient) throw new Error("R2_VIDEO_NOT_CONFIGURED");
  const key = buildFacebookPublisherR2ObjectKey(userId, originalName, contentType);
  const normalizedContentType = normalizeVideoUploadContentType(originalName, contentType);
  const uploadUrl = await getSignedUrl(r2VideoClient, new PutObjectCommand({
    Bucket: R2_VIDEO_BUCKET,
    Key: key,
    ContentType: normalizedContentType,
  }), { expiresIn: 15 * 60 });
  return { provider: "r2", key, uploadUrl, publicUrl: buildR2VideoPublicUrl(key), contentType: normalizedContentType, maxBytes: FACEBOOK_PUBLISHER_R2_MAX_BYTES };
}

function isFacebookPublisherR2KeyForUser(key, userId) {
  const ownerId = String(userId || "").replace(/[^0-9A-Za-z_-]/g, "");
  return Boolean(ownerId && String(key || "").startsWith(`${R2_FACEBOOK_PUBLISHER_PREFIX}/${ownerId}/`));
}

async function deleteFacebookPublisherR2Object(key, userId) {
  if (!R2_VIDEO_OK || !r2VideoClient || !isFacebookPublisherR2KeyForUser(key, userId)) return false;
  await r2VideoClient.send(new DeleteObjectCommand({ Bucket: R2_VIDEO_BUCKET, Key: key }));
  return true;
}
async function uploadVideoBufferToR2(
  fileBuffer,
  { originalName = "", contentType = "" } = {},
) {
  if (!R2_VIDEO_OK || !r2VideoClient) {
    throw new Error("R2_VIDEO_NOT_CONFIGURED");
  }
  const key = buildR2VideoObjectKey(originalName, contentType);
  const normalizedContentType = normalizeVideoUploadContentType(
    originalName,
    contentType,
  );
  await r2VideoClient.send(
    new PutObjectCommand({
      Bucket: R2_VIDEO_BUCKET,
      Key: key,
      Body: fileBuffer,
      ContentType: normalizedContentType,
    }),
  );
  return {
    key,
    url: buildR2VideoPublicUrl(key),
    thumb: null,
    source: "r2",
  };
}

let db = null;
async function getDb() {
  if (!db) db = await initDb();
  return db;
}

async function getPublicBaseUrl() {
  const database = await getDb();
  const primary = await database.getPrimaryDomain();
  if (primary?.hostname) return `https://${primary.hostname}`;
  return BASE_URL;
}

function buildShortUrl(baseUrl, code) {
  return `${String(baseUrl || "").replace(/\/+$/, "")}/${code}`;
}

function buildLinkShortUrl(link, fallbackBaseUrl) {
  const domainHostname = normalizeDomainHost(link?.domain_hostname);
  if (domainHostname) {
    return buildShortUrl(
      `https://${domainHostname}`,
      link.alias || link.short_code,
    );
  }
  return buildShortUrl(fallbackBaseUrl, link.alias || link.short_code);
}

function buildVideoLaunchUrl(link) {
  const code = encodeURIComponent(link?.alias || link?.short_code || "");
  if (!code) return "/go";
  return `/go/${code}`;
}

function normalizeDomainHost(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  const normalized = /^https?:\/\//i.test(raw)
    ? new URL(raw)
    : new URL(`https://${raw}`);
  return normalized.hostname.toLowerCase();
}

async function resolveActiveDomainHostname(database, input) {
  const normalizedHostname = normalizeDomainHost(input);
  if (!normalizedHostname) return null;
  const activeDomains = await database.getActiveDomains();
  const matchedDomain = activeDomains.find(
    (domain) => domain.hostname === normalizedHostname,
  );
  if (!matchedDomain) return null;
  return matchedDomain.hostname;
}

async function resolveVideoLinkDomainHostname(database) {
  const preferredHostname = normalizeDomainHost(VIDEO_LINK_DOMAIN);
  if (!preferredHostname) return null;
  return resolveActiveDomainHostname(database, preferredHostname);
}

function normalizeAffiliatePresetUrl(input, platform = "") {
  const raw = String(input || "").trim();
  if (!raw) return null;
  try {
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const url = new URL(normalized);
    if (!/^https?:$/i.test(url.protocol)) return null;
    const hostname = url.hostname.toLowerCase();
    const targetPlatform = String(platform || "")
      .trim()
      .toLowerCase();
    if (targetPlatform === "shopee") {
      if (
        hostname !== "shopee.vn" &&
        !hostname.endsWith(".shopee.vn") &&
        hostname !== "s.shopee.vn" &&
        hostname !== "shp.ee"
      ) {
        return null;
      }
    } else if (targetPlatform === "tiktok") {
      if (
        hostname !== "tiktok.com" &&
        !hostname.endsWith(".tiktok.com") &&
        hostname !== "vm.tiktok.com" &&
        hostname !== "vt.tiktok.com" &&
        !isTikTokOneLinkHostname(hostname)
      ) {
        return null;
      }
    } else if (!isAffiliateShortenUrl(url.toString())) {
      return null;
    }
    return url.toString().slice(0, AFFILIATE_PRESET_MAX_LENGTH);
  } catch {
    return null;
  }
}

function inferAffiliatePlatformFromUrl(input = "") {
  try {
    const normalized = /^https?:\/\//i.test(String(input || "").trim())
      ? String(input || "").trim()
      : `https://${String(input || "").trim()}`;
    const url = new URL(normalized);
    const hostname = url.hostname.toLowerCase();
    if (
      hostname === "shopee.vn" ||
      hostname.endsWith(".shopee.vn") ||
      hostname === "s.shopee.vn" ||
      hostname === "shp.ee"
    ) {
      return "shopee";
    }
    if (
      hostname === "tiktok.com" ||
      hostname.endsWith(".tiktok.com") ||
      hostname === "vm.tiktok.com" ||
      hostname === "vt.tiktok.com" ||
      isTikTokOneLinkHostname(hostname)
    ) {
      return "tiktok";
    }
  } catch {}
  return "generic";
}

function isSessionRevokedForUser(user, tokenPayload) {
  const revokedAt = user?.session_revoked_after
    ? new Date(user.session_revoked_after).getTime()
    : 0;
  const issuedAt = Number(tokenPayload?.iat || 0) * 1000;
  if (!revokedAt || !issuedAt) return false;
  return issuedAt <= revokedAt;
}

async function resolveUserFromTokenPayload(tokenPayload) {
  if (!tokenPayload?.id) return null;
  const database = await getDb();
  const user = await database.getUserById(tokenPayload.id);
  if (!user) return null;
  if (isSessionRevokedForUser(user, tokenPayload)) {
    return null;
  }
  if (user.role === "admin" || isAdminEmail(user.email)) {
    user.plan = "admin";
    user.role = "admin";
  } else if (getEffectiveUserPlan(user) === "free" && user.plan !== "free") {
    await database.expireUserPlanIfDue(user.id);
    user.plan = "free";
    user.plan_started_at = null;
    user.plan_expires_at = null;
  }
  return user;
}

async function fetchAffiliateHealth(url) {
  const checkedAt = new Date().toISOString();
  const input = String(url || "").trim();
  if (!input) {
    return {
      alive: false,
      checked_at: checkedAt,
      note: "Thiếu URL affiliate để kiểm tra",
      final_url: "",
      status: 0,
    };
  }
  const platform = inferAffiliatePlatformFromUrl(input);
  const requestHeaders = {
    "user-agent":
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "accept-language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
    "cache-control": "no-cache",
  };
  const attempts = [
    { method: "HEAD", redirect: "manual" },
    { method: "GET", redirect: "manual" },
    { method: "GET", redirect: "follow" },
  ];
  let lastErrorMessage = "";

  for (const attempt of attempts) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);
    try {
      const response = await fetch(input, {
        method: attempt.method,
        redirect: attempt.redirect,
        signal: controller.signal,
        headers: requestHeaders,
      });
      const status = response.status || 0;
      const locationHeader = response.headers.get("location");
      const redirectedUrl = locationHeader
        ? new URL(locationHeader, input).toString()
        : "";
      const finalUrl =
        attempt.redirect === "follow"
          ? response.url || redirectedUrl || input
          : redirectedUrl || input;
      const detectedPlatform =
        inferAffiliatePlatformFromUrl(finalUrl) || platform;
      const hasRedirect = status >= 300 && status < 400;
      const botProtected = status === 401 || status === 403 || status === 405;
      const definitelyDead = status === 404 || status === 410;
      const likelyAlive =
        response.ok || hasRedirect || (botProtected && platform !== "generic");

      if (!likelyAlive && !definitelyDead) {
        lastErrorMessage = `Link trả về HTTP ${status}.`;
        continue;
      }

      return {
        alive: likelyAlive,
        checked_at: checkedAt,
        status,
        final_url: finalUrl,
        platform: detectedPlatform,
        note: response.ok
          ? "Link affiliate phản hồi bình thường."
          : hasRedirect
            ? "Link affiliate vẫn chuyển hướng bình thường."
            : botProtected
              ? "Link có phản hồi nhưng nền tảng đang chặn bot kiểm tra tự động."
              : `Link trả về HTTP ${status}.`,
      };
    } catch (error) {
      lastErrorMessage =
        error?.name === "AbortError"
          ? "Kiểm tra bị timeout."
          : "Không thể kết nối tới link affiliate.";
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    alive: false,
    checked_at: checkedAt,
    final_url: input,
    status: 0,
    platform,
    note: lastErrorMessage || "Không thể kiểm tra link affiliate.",
  };
}

function buildVideoMetadataResponseSchema() {
  return {
    name: "video_metadata",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        title: {
          type: "string",
          description:
            "Tiêu đề ngắn gọn, đúng nội dung video, tối đa 120 ký tự.",
        },
        description: {
          type: "string",
          description: "Mô tả ngắn để hiển thị khi share, tối đa 200 ký tự.",
        },
      },
      required: ["title", "description"],
    },
  };
}

async function generateVideoMetadataSuggestion({
  originalUrl,
  videoUrl,
  imageUrl,
  overlayText,
  language = "vi",
  userId,
}) {
  if (!OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY_NOT_CONFIGURED");
  }
  const targetLanguage = language === "en" ? "English" : "Vietnamese";
  const content = [
    {
      type: "input_text",
      text:
        "Bạn là trợ lý viết metadata cho link chia sẻ video affiliate. " +
        `Hãy tạo 1 tiêu đề và 1 mô tả bằng ${targetLanguage}. ` +
        "Không bịa thông tin nếu không thấy rõ. Ưu tiên nội dung nhìn thấy trong thumbnail/video và ngữ cảnh URL. " +
        "Tiêu đề phải tự nhiên, rõ nghĩa, bán hàng vừa phải và phù hợp để tạo alias slug. " +
        "Mô tả ngắn, súc tích, không spam hashtag, không dùng emoji quá mức. " +
        "Nếu thông tin chưa chắc chắn, hãy viết an toàn nhưng vẫn hữu ích.",
    },
    {
      type: "input_text",
      text:
        `URL gốc: ${String(originalUrl || "").trim() || "Không có"}\n` +
        `URL video: ${String(videoUrl || "").trim() || "Không có"}\n` +
        `Overlay text hiện tại: ${String(overlayText || "").trim() || "Không có"}`,
    },
  ];
  if (imageUrl) {
    content.push({
      type: "input_image",
      image_url: imageUrl,
      detail: "high",
    });
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: OPENAI_VIDEO_METADATA_MODEL,
      input: [
        {
          role: "user",
          content,
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: buildVideoMetadataResponseSchema().name,
          strict: true,
          schema: buildVideoMetadataResponseSchema().schema,
        },
        verbosity: "low",
      },
      max_output_tokens: 220,
      safety_identifier: userId ? `rutgonlink-user-${userId}` : undefined,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      data?.error?.message ||
      data?.error ||
      "OpenAI không trả về metadata hợp lệ.";
    throw new Error(message);
  }
  const parsed = JSON.parse(String(data.output_text || "{}"));
  return {
    title: normalizeShareTitleInput(parsed?.title, 120) || "",
    description: String(parsed?.description || "")
      .trim()
      .slice(0, 200),
    model: data.model || OPENAI_VIDEO_METADATA_MODEL,
  };
}

function normalizeBioSlug(input, fallback = "") {
  const raw = String(input || fallback || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return raw || null;
}

function normalizeBioLinkOrder(input) {
  let value = input;
  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return [];
    try {
      value = JSON.parse(raw);
    } catch {
      value = raw.split(",").map((part) => part.trim());
    }
  }
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.map((item) => String(item || "").trim()).filter(Boolean)),
  ];
}

function parseBioLinkSource(input) {
  const raw = String(input || "").trim();
  if (!raw) return { mode: "recent", order: [] };
  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw);
      return {
        mode: parsed.mode === "all" ? "all" : "recent",
        order: normalizeBioLinkOrder(parsed.order),
      };
    } catch {}
  }
  if (raw.startsWith("ordered:")) {
    return {
      mode: "recent",
      order: normalizeBioLinkOrder(raw.slice("ordered:".length)),
    };
  }
  return {
    mode: raw === "all" ? "all" : "recent",
    order: [],
  };
}

function serializeBioLinkSource(mode, order) {
  const normalizedMode = mode === "all" ? "all" : "recent";
  const normalizedOrder = normalizeBioLinkOrder(order);
  if (normalizedOrder.length) {
    return JSON.stringify({ mode: normalizedMode, order: normalizedOrder });
  }
  return normalizedMode;
}

function buildBioShareUrl(baseUrl, slug) {
  return `${baseUrl}/u/${encodeURIComponent(slug)}`;
}

async function resolvePublicBioLinks(database, profile) {
  const source = parseBioLinkSource(profile.link_source);
  const pool = await database.getRecentLinks(profile.user_id);
  const byCode = new Map();
  for (const link of pool || []) {
    if (link.short_code) byCode.set(String(link.short_code), link);
    if (link.alias) byCode.set(String(link.alias), link);
  }

  if (source.order.length) {
    const ordered = source.order
      .map((code) => byCode.get(code))
      .filter(Boolean);
    if (ordered.length) return ordered;
  }

  const limit = Math.max(1, Number(profile.link_count || 8));
  const base = (source.mode === "all" ? pool : pool.slice(0, limit)).filter(
    Boolean,
  );
  return source.mode === "all" ? base : base.slice(0, limit);
}

function esc(s) {
  return (s || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function isAdminEmail(email) {
  return !!ADMIN_EMAIL && email?.toLowerCase() === ADMIN_EMAIL;
}

function parseToken(req) {
  return (
    req.cookies?.token ||
    (req.headers.authorization || "").replace("Bearer ", "") ||
    null
  );
}

async function resolveUser(req) {
  const token = parseToken(req);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    return await resolveUserFromTokenPayload(payload);
  } catch {
    return null;
  }
}

async function requireAuth(req, res, next) {
  const token = parseToken(req);
  if (!token) return res.status(401).json({ error: "Chưa đăng nhập" });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await resolveUserFromTokenPayload(payload);
    if (!user) {
      res.clearCookie("token", AUTH_COOKIE_OPTIONS);
      return res
        .status(401)
        .json({ error: "Phiên đăng nhập không còn hợp lệ" });
    }
    req._tokenPayload = payload;
    req.currentUser = user;
    next();
  } catch {
    return res.status(401).json({ error: "Token không hợp lệ" });
  }
}

async function isAdminRequest(req) {
  const user = await resolveUser(req);
  return Boolean(user && (user.role === "admin" || isAdminEmail(user.email)));
}

function isAdminUserRecord(user) {
  return Boolean(user && (user.role === "admin" || isAdminEmail(user.email)));
}

function canUseFacebookPublisher(user) {
  return isAdminUserRecord(user) || user?.can_use_facebook_publisher === true;
}

function requireFacebookPublisher(req, res, next) {
  return requireAuth(req, res, () => {
    if (!canUseFacebookPublisher(req.currentUser)) {
      return res.status(403).json({
        code: "FACEBOOK_PUBLISHER_ACCESS_REQUIRED",
        message: "Facebook Publisher access has not been granted by an admin.",
      });
    }
    return next();
  });
}

function canUseArticleFunnelLab(user) {
  return isAdminUserRecord(user) || !!user?.can_use_lab;
}

function canManageArticleFunnelLab(user, labRow) {
  if (isAdminUserRecord(user)) return true;
  const ownerUserId = Number(labRow?.created_by_user_id || 0);
  return ownerUserId > 0 && ownerUserId === Number(user?.id || 0);
}

function normalizeArticleFunnelLabConfigJson(rawConfig) {
  if (rawConfig && typeof rawConfig === "object" && !Array.isArray(rawConfig)) {
    return rawConfig;
  }
  const serialized = String(rawConfig || "").trim();
  if (!serialized) return {};
  try {
    const parsed = JSON.parse(serialized);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

async function requireAdmin(req, res, next) {
  const token = parseToken(req);
  if (!token) return res.status(401).json({ error: "Chưa đăng nhập" });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await resolveUserFromTokenPayload(payload);
    const isAdmin = user?.role === "admin" || isAdminEmail(user?.email);
    if (!user || !isAdmin) {
      return res.status(403).json({ error: "Không có quyền quản trị" });
    }
    req._tokenPayload = payload;
    req.currentUser = user;
    next();
  } catch {
    return res.status(401).json({ error: "Token không hợp lệ" });
  }
}

async function requireArticleFunnelLab(req, res, next) {
  const token = parseToken(req);
  if (!token) return res.status(401).json({ error: "Chưa đăng nhập" });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await resolveUserFromTokenPayload(payload);
    if (!user || !canUseArticleFunnelLab(user)) {
      return res.status(403).json({ error: "Không có quyền dùng lab" });
    }
    req._tokenPayload = payload;
    req.currentUser = user;
    next();
  } catch {
    return res.status(401).json({ error: "Token không hợp lệ" });
  }
}

function getMobilePlatform(ua = "") {
  const u = ua.toLowerCase();
  if (/iphone|ipad|ipod/.test(u)) return "ios";
  if (/android/.test(u)) return "android";
  return "desktop";
}

// ── FIX 2: Nhận diện Facebook bot CHÍNH XÁC hơn, tách khỏi Facebook in-app browser ──
function isSocialBot(ua = "") {
  if (!ua) return false;
  // Facebook crawler bot (KHÔNG phải user dùng FB app)
  if (/facebookexternalhit|facebot/i.test(ua)) return true;
  return /twitterbot|linkedinbot|whatsapp|telegrambot|slackbot|discordbot|vkshare|zalo|vibebot|line[\s/]|baiduspider|googlebot|applebot|bingbot|yandexbot|pinterestbot|snapchat|ia_archiver|AhrefsBot|SemrushBot|rogerbot/i.test(
    ua,
  );
}

function shouldBlockArticleFunnelDesktopRequest(req = {}) {
  const headers = req?.headers || {};
  const userAgent = String(headers["user-agent"] || "").trim();
  const clientHintMobile = String(headers["sec-ch-ua-mobile"] || "").trim();

  if (isSocialBot(userAgent) || clientHintMobile === "?1") return false;

  const isPhoneOrTablet =
    /android|iphone|ipad|ipod|mobile|tablet|kindle|silk|playbook|windows phone|opera mini|opera mobi/i.test(
      userAgent,
    );
  return !isPhoneOrTablet;
}

function sendArticleFunnelDesktopNotFound(req, res) {
  if (!shouldBlockArticleFunnelDesktopRequest(req)) return false;
  res.set("Cache-Control", "no-store");
  res
    .status(404)
    .sendFile(path.join(__dirname, "..", "public", "lab-404.html"));
  return true;
}

function isFacebookInAppBrowser(ua = "") {
  if (!ua) return false;
  if (/facebookexternalhit|facebot/i.test(ua)) return false;
  return /FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua);
}

function getRedirectUaKind(ua = "") {
  if (isSocialBot(ua)) return "social_bot";
  if (isFacebookInAppBrowser(ua)) return "facebook_in_app";
  return getMobilePlatform(ua);
}

function setRedirectDebugHeaders(res, meta) {
  res.set("X-RGL-Redirect-Mode", meta.mode);
  if (meta.platform) {
    res.set("X-RGL-Redirect-Platform", meta.platform);
  }
}

function getRefererHost(referer = "") {
  try {
    return new URL(referer).hostname;
  } catch {
    return "";
  }
}

function logRedirectDecision(meta) {
  const entry = {
    event: "shortlink_redirect",
    timestamp: new Date().toISOString(),
    requestId: meta.requestId || null,
    linkId: meta.linkId || null,
    code: meta.code || null,
    mode: meta.mode,
    platform: meta.platform || null,
    uaKind: meta.uaKind || null,
    status: meta.status || null,
    target: meta.target || null,
  };
  const refererHost = getRefererHost(meta.referer || "");
  if (refererHost) {
    entry.refererHost = refererHost;
  }
  console.log(
    `[redirect-runtime] ${JSON.stringify({
      requestId: entry.requestId,
      code: entry.code,
      mode: entry.mode,
      platform: entry.platform,
      uaKind: entry.uaKind,
      status: entry.status,
      target: entry.target,
      refererHost: entry.refererHost || null,
    })}`,
  );
  console.info(`[redirect] ${JSON.stringify(entry)}`);
  persistRedirectLogEntry(entry);
}

function persistRedirectLogEntry(entry) {
  redirectLogWriteQueue = redirectLogWriteQueue
    .then(async () => {
      const database = await getDb();
      await database.createRedirectLogEntry(entry);
    })
    .catch((error) => {
      const message = String(error?.message || error || "").trim();
      if (/fetch failed/i.test(message)) {
        return;
      }
      console.error(`[redirect-log] ${message || "unknown error"}`);
    });
}

async function readRecentRedirectLogEntries(limit = 20) {
  await redirectLogWriteQueue;
  const database = await getDb();
  return database.listRedirectLogEntries(limit);
}

const ARTICLE_FUNNEL_BRIDGE_DEBUG_EVENT_LIMIT = 200;
const recentArticleFunnelBridgeDebugEvents = [];

function persistArticleFunnelBridgeDebugEvent(entry) {
  const nextEntry =
    entry && typeof entry === "object"
      ? {
          event: "article_funnel_bridge_debug",
          timestamp: new Date().toISOString(),
          ...entry,
        }
      : {
          event: "article_funnel_bridge_debug",
          timestamp: new Date().toISOString(),
        };
  recentArticleFunnelBridgeDebugEvents.push(nextEntry);
  if (
    recentArticleFunnelBridgeDebugEvents.length >
    ARTICLE_FUNNEL_BRIDGE_DEBUG_EVENT_LIMIT
  ) {
    recentArticleFunnelBridgeDebugEvents.splice(
      0,
      recentArticleFunnelBridgeDebugEvents.length -
        ARTICLE_FUNNEL_BRIDGE_DEBUG_EVENT_LIMIT,
    );
  }
  console.info(`[article-funnel-bridge-debug] ${JSON.stringify(nextEntry)}`);
}

function readRecentArticleFunnelBridgeDebugEvents(limit = 50, requestId = "") {
  const normalizedRequestId = String(requestId || "").trim();
  const entries = normalizedRequestId
    ? recentArticleFunnelBridgeDebugEvents.filter(
        (entry) =>
          String(entry?.requestId || "").trim() === normalizedRequestId,
      )
    : recentArticleFunnelBridgeDebugEvents;
  return entries.slice(-Math.max(1, Math.min(Number(limit) || 50, 200)));
}

function isArticleFunnelBridgeDebugEnabled(req) {
  return String(req?.query?.popup_debug || "").trim() === "1";
}

function buildArticleFunnelBridgeDebugContext({
  req,
  mode = "",
  stageKey = "",
  routeSlug = "",
  canonicalUrl = "",
  targetUrl = "",
  fallbackUrl = "",
  enabled = false,
} = {}) {
  return {
    enabled: Boolean(enabled),
    request_id: String(req?.requestId || "").trim(),
    mode: String(mode || "").trim(),
    stage_key: normalizeArticleFunnelStageKey(stageKey || ""),
    route_slug: String(routeSlug || "").trim() || null,
    canonical_url: String(canonicalUrl || "").trim(),
    target_url: String(targetUrl || "").trim(),
    fallback_url: String(fallbackUrl || "").trim(),
    debug_api_url: "/api/article-funnel/bridge-debug",
  };
}

const TIKTOK_ANDROID_PACKAGE = "com.ss.android.ugc.trill";
const TIKTOK_APP_STORE_ID = "1235601864";
const SHOPEE_ANDROID_PACKAGE = "com.shopee.vn";
const SHOPEE_APP_STORE_ID = "959841449";
const FACEBOOK_APP_ID = (process.env.FACEBOOK_APP_ID || "").trim();
const FACEBOOK_APP_SECRET = (process.env.FACEBOOK_APP_SECRET || "").trim();
const FACEBOOK_REDIRECT_URI = (process.env.FACEBOOK_REDIRECT_URI || BASE_URL + "/api/facebook/oauth/callback").trim();
const FACEBOOK_GRAPH_VERSION = "v27.0";
const FACEBOOK_OAUTH_SCOPES = "pages_show_list,pages_manage_metadata,pages_read_engagement,pages_manage_posts,pages_manage_engagement,pages_read_user_content,read_insights,business_management";
const TIKTOK_PRODUCT_PATH_PATTERN =
  /\/(?:view\/product|(?:[a-z]{2}(?:-[a-z]{2})?\/)?pdp)\/(\d+)/i;

function isTikTokOneLinkHostname(hostname = "") {
  const normalizedHostname = String(hostname || "")
    .trim()
    .toLowerCase();
  return (
    normalizedHostname === "snssdk1180.onelink.me" ||
    normalizedHostname.endsWith(".onelink.me")
  );
}

function isTikTokShortShareUrl(input = "") {
  try {
    const normalized = /^https?:\/\//i.test(String(input || "").trim())
      ? String(input || "").trim()
      : `https://${String(input || "").trim()}`;
    const url = new URL(normalized);
    const hostname = url.hostname.toLowerCase();
    return (
      hostname === "vm.tiktok.com" ||
      hostname === "vt.tiktok.com" ||
      isTikTokOneLinkHostname(hostname)
    );
  } catch {
    return false;
  }
}

function isTikTokProductUrl(input = "") {
  try {
    const normalized = /^https?:\/\//i.test(String(input || "").trim())
      ? String(input || "").trim()
      : `https://${String(input || "").trim()}`;
    const url = new URL(normalized);
    const hostname = url.hostname.toLowerCase();
    if (
      hostname !== "tiktok.com" &&
      !hostname.endsWith(".tiktok.com") &&
      !isTikTokOneLinkHostname(hostname)
    ) {
      return false;
    }
    return TIKTOK_PRODUCT_PATH_PATTERN.test(url.pathname);
  } catch {
    return false;
  }
}

function buildTikTokAppScheme(destinationUrl) {
  try {
    const url = new URL(destinationUrl);
    const path = url.pathname;
    const videoMatch = path.match(/\/video\/(\d+)/);
    if (videoMatch)
      return `snssdk1233://aweme/detail/?aweme_id=${videoMatch[1]}`;
    const profileMatch = path.match(/\/@([\w.]+)/);
    if (profileMatch)
      return `snssdk1233://user/profile/?uniqueId=${profileMatch[1]}`;
    const productMatch = path.match(TIKTOK_PRODUCT_PATH_PATTERN);
    const queryProductId =
      url.searchParams.get("product_id") ||
      url.searchParams.get("productId") ||
      url.searchParams.get("item_id") ||
      url.searchParams.get("itemId") ||
      "";
    const productId = productMatch?.[1] || queryProductId || "";
    if (productId) {
      const encodedUrl = encodeURIComponent(destinationUrl);
      const trackParams = encodeURIComponent(
        JSON.stringify({
          enter_from_info: "product_share_outside",
          source_page_type: "product_detail",
          enable_shop_tab_popup: 1,
        }),
      );
      return (
        `snssdk1180://ec/pdp` +
        `?biz_type=0&gd_label=click_wap_p_product_detail_t_launch_pop_up_s_product_detail_e__f_product_detail_fp__fps_affiliate_links_rf_product_detail` +
        `&need_mall=1&needlaunchlog=1&page_name=reflow_pdp` +
        `&params_url=${encodedUrl}&refer=web` +
        `&requestParams=${encodeURIComponent(JSON.stringify({ product_id: [productId] }))}` +
        `&trackParams=${trackParams}`
      );
    }
    return destinationUrl;
  } catch {
    return destinationUrl;
  }
}

function extractTikTokProductId(destinationUrl) {
  try {
    const url = new URL(String(destinationUrl || "").trim());
    const productMatch = url.pathname.match(TIKTOK_PRODUCT_PATH_PATTERN);
    const queryProductId =
      url.searchParams.get("product_id") ||
      url.searchParams.get("productId") ||
      url.searchParams.get("item_id") ||
      url.searchParams.get("itemId") ||
      "";
    return String(productMatch?.[1] || queryProductId || "").trim();
  } catch {
    return "";
  }
}

function buildTikTokPopup20sOneLink(destinationUrl) {
  try {
    const normalizedUrl = String(destinationUrl || "").trim();
    if (!normalizedUrl) return "";
    const url = new URL(normalizedUrl);
    if (!isTikTokProductUrl(url)) {
      return normalizedUrl;
    }
    if (isTikTokOneLinkHostname(url.hostname)) {
      return normalizedUrl;
    }
    const productId = extractTikTokProductId(normalizedUrl);
    const afDp =
      "snssdk1180://ec/pdp" +
      "?biz_type=0" +
      "&gd_label=click_wap_pdp_bottom_bar_open_tiktok" +
      "&need_mall=1" +
      "&needlaunchlog=1" +
      "&page_name=reflow_pdp" +
      `&params_url=${encodeURIComponent(normalizedUrl)}`;
    let oneLink =
      "https://snssdk1180.onelink.me/BAuo" +
      "?domain_source=tiktok" +
      `&af_dp=${encodeURIComponent(afDp)}` +
      "&refer=web";
    if (productId) {
      oneLink += `&requestParams=${encodeURIComponent(
        JSON.stringify({ product_id: [productId] }),
      )}`;
    }
    oneLink += `&trackParams=${encodeURIComponent(
      JSON.stringify({
        enter_from_info: "product_share_outside",
        source_page_type: "product_share",
        enable_shop_tab_popup: 1,
      }),
    )}`;
    return oneLink;
  } catch {
    return String(destinationUrl || "").trim();
  }
}

function buildTikTokIosFacebookRedirectUrl(destinationUrl) {
  try {
    const normalizedUrl = String(destinationUrl || "").trim();
    if (!normalizedUrl) return "";
    let appScheme = buildTikTokAppScheme(normalizedUrl);
    if (!/^snssdk1180:\/\//i.test(appScheme)) {
      const hostname = new URL(normalizedUrl).hostname.toLowerCase();
      if (hostname === "vt.tiktok.com" || hostname === "vm.tiktok.com") {
        appScheme =
          "snssdk1180://ec/pdp" +
          "?biz_type=0" +
          "&gd_label=click_wap_pdp_bottom_bar_open_tiktok" +
          "&need_mall=1&needlaunchlog=1&page_name=reflow_pdp" +
          `&params_url=${encodeURIComponent(normalizedUrl)}&refer=web`;
      }
    }
    return /^snssdk1180:\/\//i.test(appScheme)
      ? `https://www.tiktokv.com/redirect/?redirect_url=${encodeURIComponent(appScheme)}`
      : buildTikTokVRedirectUrl(normalizedUrl);
  } catch {
    return buildTikTokVRedirectUrl(destinationUrl);
  }
}
function buildTikTokVRedirectUrl(destinationUrl) {
  try {
    const normalizedUrl = String(destinationUrl || "").trim();
    if (!normalizedUrl) return "";
    const hostname = new URL(normalizedUrl).hostname.toLowerCase();
    if (hostname === "tiktokv.com" || hostname === "www.tiktokv.com") {
      return normalizedUrl;
    }
    if (hostname !== "vt.tiktok.com" && hostname !== "vm.tiktok.com") {
      return normalizedUrl;
    }
    return `https://www.tiktokv.com/redirect/?redirect_url=${encodeURIComponent(normalizedUrl)}`;
  } catch {
    return String(destinationUrl || "").trim();
  }
}

function buildRegularTikTokLinkInfo(originalUrl, info) {
  if (info?.platform_name !== "tiktok" || !isTikTokProductUrl(originalUrl)) {
    return info;
  }

  const iosOneLink = buildTikTokPopup20sOneLink(originalUrl);
  if (!isTikTokOneLinkHostname(new URL(iosOneLink).hostname)) {
    return info;
  }

  const forcedIosOneLink = `${iosOneLink}&af_force_deeplink=true`;
  return {
    ...info,
    deeplink_ios: forcedIosOneLink,
  };
}

function detectPlatformDeep(originalUrl, platform) {
  let hostname = "";
  let pathname = "";
  let search = "";
  try {
    const parsedUrl = new URL(String(originalUrl || "").trim());
    hostname = parsedUrl.hostname.toLowerCase();
    pathname = parsedUrl.pathname || "";
    search = parsedUrl.search || "";
  } catch {}
  // ── Shopee product: -i.<shopId>.<itemId>, /product/<shopId>/<itemId>,
  // /universal-link/product/<shopId>/<itemId>, /opaanlp/<shopId>/<itemId>
  const shopeeProductPathMatch = pathname.match(
    /^\/(?:universal-link\/)?product\/(\d+)\/(\d+)/i,
  );
  const shopeeLegacyProductMatch = pathname.match(/-i\.(\d+)\.(\d+)/i);
  const shopeeOpaanlpMatch = pathname.match(/^\/opaanlp\/(\d+)\/(\d+)/i);
  const shopeeShortHostMatch = String(originalUrl || "").match(
    /shopee\.vn\/.*?-i\.(\d+)\.(\d+)/i,
  );
  const shopId =
    shopeeProductPathMatch?.[1] ||
    shopeeLegacyProductMatch?.[1] ||
    shopeeOpaanlpMatch?.[1] ||
    shopeeShortHostMatch?.[1] ||
    "";
  const itemId =
    shopeeProductPathMatch?.[2] ||
    shopeeLegacyProductMatch?.[2] ||
    shopeeOpaanlpMatch?.[2] ||
    shopeeShortHostMatch?.[2] ||
    "";

  if (
    (hostname === "shopee.vn" || hostname.endsWith(".shopee.vn")) &&
    shopId &&
    itemId
  ) {
    const hasTrackingQuery = search.length > 1;
    // Universal Link – OS tự mở app, không cần JS trick
    const universalLink = `https://shopee.vn/universal-link/product/${shopId}/${itemId}`;
    const shopeeTarget = hasTrackingQuery ? originalUrl : universalLink;
    return {
      // Với link có query tracking affiliate, giữ nguyên original URL để
      // không làm rơi tham số hoa hồng khi redirect sang Shopee/App Links.
      deeplink: shopeeTarget,
      deeplink_ios: shopeeTarget,
      deeplink_android: shopeeTarget,
      platform_name: "shopee",
      fallback: originalUrl,
      ios_store: `https://apps.apple.com/vn/app/shopee-vn/id${SHOPEE_APP_STORE_ID}`,
      play_store: `https://play.google.com/store/apps/details?id=${SHOPEE_ANDROID_PACKAGE}`,
    };
  }

  // ── Shopee generic (shop page, search, v.v.)
  if (hostname === "shopee.vn" || hostname.endsWith(".shopee.vn")) {
    // Redirect thẳng về original – Shopee đã cấu hình App Links
    // Browser/OS sẽ tự mở app nếu đã cài
    return {
      deeplink: originalUrl, // <-- redirect thẳng, không cần trick
      deeplink_ios: originalUrl,
      deeplink_android: originalUrl,
      platform_name: "shopee",
      fallback: originalUrl,
      ios_store: `https://apps.apple.com/vn/app/shopee-vn/id${SHOPEE_APP_STORE_ID}`,
      play_store: `https://play.google.com/store/apps/details?id=${SHOPEE_ANDROID_PACKAGE}`,
    };
  }
  if (
    hostname === "tiktok.com" ||
    hostname.endsWith(".tiktok.com") ||
    hostname === "vm.tiktok.com" ||
    hostname === "vt.tiktok.com" ||
    isTikTokOneLinkHostname(hostname)
  ) {
    const scheme = buildTikTokAppScheme(originalUrl);
    return {
      deeplink: scheme,
      deeplink_ios: scheme,
      deeplink_android: scheme,
      universal_link: originalUrl,
      platform_name: "tiktok",
      fallback: originalUrl,
      ios_store: `https://apps.apple.com/vn/app/tiktok/id${TIKTOK_APP_STORE_ID}`,
      play_store: `https://play.google.com/store/apps/details?id=${TIKTOK_ANDROID_PACKAGE}`,
    };
  }
  return {
    deeplink: null,
    deeplink_ios: null,
    deeplink_android: null,
    platform_name: "generic",
    fallback: originalUrl,
  };
}

function normalizeAnalyticsText(input, maxLength = 80) {
  const value = String(input || "")
    .trim()
    .replace(/\s+/g, " ");
  if (!value) return null;
  return value.slice(0, maxLength);
}

function stripVietnameseMarks(input) {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

function sanitizeAliasInput(input, maxLength = 40) {
  const compact = stripVietnameseMarks(input)
    .toLowerCase()
    .replace(/['"`’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return compact.slice(0, maxLength).replace(/-+$/g, "");
}

function appendAliasSuffix(alias, suffix, maxLength = 40) {
  const baseAlias = sanitizeAliasInput(alias, maxLength);
  const suffixAlias = sanitizeAliasInput(suffix, Math.max(8, maxLength));
  if (!baseAlias) return suffixAlias.slice(0, maxLength);
  if (!suffixAlias) return baseAlias;
  const trimmedBase = baseAlias
    .slice(0, Math.max(1, maxLength - suffixAlias.length - 1))
    .replace(/-+$/g, "");
  return `${trimmedBase}-${suffixAlias}`
    .slice(0, maxLength)
    .replace(/-+$/g, "");
}

async function ensureAvailableAlias(
  database,
  requestedAlias,
  { allowAutoSuffix = false } = {},
) {
  let normalizedAlias = sanitizeAliasInput(requestedAlias, 40);
  if (!normalizedAlias) return null;
  if (normalizedAlias.length < 2) return normalizedAlias;
  const existing =
    (await database.getLinkByAlias(normalizedAlias)) ||
    (await database.getLinkByCode(normalizedAlias));
  if (!existing) return normalizedAlias;
  if (!allowAutoSuffix) return null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate = appendAliasSuffix(
      normalizedAlias,
      nanoid(3).toLowerCase(),
      40,
    );
    if (!candidate || candidate.length < 2) continue;
    const duplicate =
      (await database.getLinkByAlias(candidate)) ||
      (await database.getLinkByCode(candidate));
    if (!duplicate) return candidate;
  }
  return null;
}

function humanizeSlugTitle(input, maxLength = 120) {
  const compact = String(input || "")
    .trim()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ");
  if (!compact) return null;
  const pretty = compact.charAt(0).toUpperCase() + compact.slice(1);
  return pretty.slice(0, maxLength);
}

function normalizeShareTitleInput(input, maxLength = 120) {
  if (typeof input === "undefined") return undefined;
  const compact = String(input || "")
    .trim()
    .replace(/\s+/g, " ");
  if (!compact) return null;
  const looksLikeSlug =
    !/\s/.test(compact) && /[-_]/.test(compact) && !compact.includes("://");
  return looksLikeSlug
    ? humanizeSlugTitle(compact, maxLength)
    : compact.slice(0, maxLength);
}

function normalizeCountryCode(input) {
  const value = String(input || "")
    .trim()
    .toUpperCase();
  if (!/^[A-Z]{2}$/.test(value)) return null;
  if (value === "XX" || value === "T1") return null;
  return value;
}

function getCountryNameFromCode(code) {
  if (!code) return null;
  return regionNamesVi?.of(code) || regionNamesEn?.of(code) || code;
}

function getCountryEnglishNameFromCode(code) {
  if (!code) return null;
  return regionNamesEn?.of(code) || code;
}

function decodeGeoHeaderValue(input) {
  const value = String(input || "").trim();
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function extractClickGeo(req) {
  const countryCode = normalizeCountryCode(
    req.headers["cf-ipcountry"] ||
      req.headers["x-vercel-ip-country"] ||
      req.headers["x-country-code"] ||
      req.headers["x-country"] ||
      "",
  );
  const countryName =
    normalizeAnalyticsText(
      decodeGeoHeaderValue(
        req.headers["x-vercel-ip-country-name"] ||
          req.headers["x-country-name"] ||
          req.headers["cf-country-name"] ||
          "",
      ),
      120,
    ) || getCountryNameFromCode(countryCode);
  const city = normalizeAnalyticsText(
    decodeGeoHeaderValue(
      req.headers["cf-ipcity"] ||
        req.headers["x-vercel-ip-city"] ||
        req.headers["x-city"] ||
        "",
    ),
    120,
  );
  return {
    country_code: countryCode,
    country_name: countryName,
    city,
  };
}

function getAnalyticsDayKey(input) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: ANALYTICS_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(input));
  } catch {
    return String(input || "").slice(0, 10);
  }
}

function isShopeeUrl(input) {
  try {
    const url = new URL(String(input || "").trim());
    const hostname = url.hostname.toLowerCase();
    return hostname === "shopee.vn" || hostname.endsWith(".shopee.vn");
  } catch {
    return false;
  }
}

const VIDEO_POPUP_STAGE_KEYS = ["3s", "5s", "300s"];

function normalizeVideoPopupUrlInput(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";
  const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(normalized);
    if (!/^https?:$/i.test(url.protocol)) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function parseVideoOverlayConfig(input) {
  const raw = String(input || "").trim();
  const fallback = {
    text: raw,
    popup_urls: { "3s": "", "5s": "", "300s": "" },
    is_structured: false,
  };
  if (!raw || !raw.startsWith("{")) return fallback;

  try {
    const parsed = JSON.parse(raw);
    const stageSource =
      parsed?.stage_urls ||
      parsed?.popup_urls ||
      parsed?.popup_links ||
      parsed?.popup_stage_urls ||
      {};
    return {
      text: String(parsed?.text || parsed?.overlay_text || "").trim(),
      popup_urls: {
        "3s": normalizeVideoPopupUrlInput(stageSource["3s"]),
        "5s": normalizeVideoPopupUrlInput(stageSource["5s"]),
        "300s": normalizeVideoPopupUrlInput(stageSource["300s"]),
      },
      is_structured: true,
    };
  } catch {
    return fallback;
  }
}

function buildVideoOverlayConfigStorage(inputText, popupUrls = {}) {
  const text = String(inputText || "").trim();
  const normalizedPopupUrls = {
    "3s": normalizeVideoPopupUrlInput(popupUrls["3s"]),
    "5s": normalizeVideoPopupUrlInput(popupUrls["5s"]),
    "300s": normalizeVideoPopupUrlInput(popupUrls["300s"]),
  };
  const hasPopupUrls = VIDEO_POPUP_STAGE_KEYS.some(
    (stageKey) => !!normalizedPopupUrls[stageKey],
  );
  if (!hasPopupUrls) {
    return text || null;
  }
  return JSON.stringify({
    version: 1,
    text,
    stage_urls: normalizedPopupUrls,
  });
}

function attachVideoOverlayPublicFields(entity) {
  if (!entity || typeof entity !== "object") return entity;
  const overlayConfig = parseVideoOverlayConfig(entity.video_overlay_text);
  return {
    ...entity,
    video_overlay_text: overlayConfig.text || "",
    video_popup_url_3s: overlayConfig.popup_urls["3s"] || "",
    video_popup_url_5s: overlayConfig.popup_urls["5s"] || "",
    video_popup_url_300s: overlayConfig.popup_urls["300s"] || "",
  };
}

function clearShopeeShortUrlCache() {
  shopeeShortUrlCache.clear();
  shopeeShortUrlInFlight.clear();
}

function buildAdminTikTokSourceOverrideUpdate(link, tiktokSourceUrl, enabled) {
  const currentUrl = String(link?.original_url || "").trim();
  const savedOriginalUrl = String(
    link?.admin_tiktok_source_original_url || "",
  ).trim();
  if (enabled) {
    const normalizedTikTokUrl = normalizeAffiliatePresetUrl(
      tiktokSourceUrl,
      "tiktok",
    );
    if (!normalizedTikTokUrl || !currentUrl) return null;
    return {
      original_url: normalizedTikTokUrl,
      admin_tiktok_source_original_url: savedOriginalUrl || currentUrl,
    };
  }
  if (!savedOriginalUrl) return null;
  return {
    original_url: savedOriginalUrl,
    admin_tiktok_source_original_url: null,
  };
}

function cacheShopeeShortUrl(cacheKey, value) {
  if (shopeeShortUrlCache.size >= SHOPEE_SHORT_URL_CACHE_MAX_ENTRIES) {
    const oldestKey = shopeeShortUrlCache.keys().next().value;
    if (oldestKey) shopeeShortUrlCache.delete(oldestKey);
  }
  shopeeShortUrlCache.set(cacheKey, {
    value,
    expiresAt: Date.now() + SHOPEE_SHORT_URL_CACHE_TTL_MS,
  });
}

async function resolveShopeeShortUrl(input, options = {}) {
  try {
    const url = new URL(String(input || "").trim());
    const hostname = url.hostname.toLowerCase();
    if (hostname !== "s.shopee.vn" && hostname !== "shp.ee") return input;

    const cacheKey = url.toString();
    const cached = shopeeShortUrlCache.get(cacheKey);
    if (cached?.expiresAt > Date.now()) return cached.value;
    if (cached) shopeeShortUrlCache.delete(cacheKey);

    const pending = shopeeShortUrlInFlight.get(cacheKey);
    if (pending) return pending;

    const fetchImpl = options.fetchImpl || fetch;
    const resolution = (async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      try {
        const response = await fetchImpl(url.toString(), {
          method: "GET",
          redirect: "follow",
          signal: controller.signal,
          headers: {
            "user-agent":
              "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
          },
        });
        const resolvedUrl = response.url || input;
        cacheShopeeShortUrl(cacheKey, resolvedUrl);
        return resolvedUrl;
      } catch {
        return input;
      } finally {
        clearTimeout(timeoutId);
      }
    })();
    shopeeShortUrlInFlight.set(cacheKey, resolution);

    try {
      return await resolution;
    } finally {
      shopeeShortUrlInFlight.delete(cacheKey);
    }
  } catch {
    return input;
  }
}

function canonicalizeShopeeProductUrl(input) {
  try {
    const normalized = normalizeAffiliatePresetUrl(input, "shopee");
    if (!normalized) return "";
    const url = new URL(normalized);
    const hostname = url.hostname.toLowerCase();
    if (
      hostname !== "shopee.vn" &&
      !hostname.endsWith(".shopee.vn") &&
      hostname !== "s.shopee.vn" &&
      hostname !== "shp.ee"
    ) {
      return normalized;
    }

    const pathname = url.pathname || "";
    const productPathMatch = pathname.match(
      /^\/(?:universal-link\/)?product\/(\d+)\/(\d+)/i,
    );
    const legacyProductMatch = pathname.match(/-i\.(\d+)\.(\d+)/i);
    const opaanlpMatch = pathname.match(/^\/opaanlp\/(\d+)\/(\d+)/i);
    const shopId =
      productPathMatch?.[1] ||
      legacyProductMatch?.[1] ||
      opaanlpMatch?.[1] ||
      "";
    const itemId =
      productPathMatch?.[2] ||
      legacyProductMatch?.[2] ||
      opaanlpMatch?.[2] ||
      "";

    if (!shopId || !itemId) {
      return normalized;
    }

    const query = new URLSearchParams(url.searchParams);
    query.delete("__mobile__");
    const queryString = query.toString();
    return `https://shopee.vn/product/${shopId}/${itemId}${queryString ? `?${queryString}` : ""}`;
  } catch {
    return "";
  }
}

async function normalizeSavedShopeeAffiliateUrl(input) {
  const normalizedInput = normalizeAffiliatePresetUrl(input, "shopee");
  if (!normalizedInput) return null;
  const resolvedUrl = await resolveShopeeShortUrl(normalizedInput);
  return (
    canonicalizeShopeeProductUrl(resolvedUrl) ||
    canonicalizeShopeeProductUrl(normalizedInput) ||
    normalizedInput
  );
}

function getLinkAnalyticsPlatform(link) {
  if ((link?.link_type || "").trim() === "video") {
    return {
      key: "video",
      label: "Video Overlay",
      color: "#f59e0b",
    };
  }
  const detected = detectPlatformDeep(link?.original_url || "", "desktop");
  if (detected.platform_name === "shopee") {
    return {
      key: "shopee",
      label: "Shopee",
      color: "#ee4d2d",
    };
  }
  if (detected.platform_name === "tiktok") {
    return {
      key: "tiktok",
      label: "TikTok",
      color: "#69c9d0",
    };
  }
  return {
    key: "generic",
    label: "Khác",
    color: "#6366f1",
  };
}

const UNIQUE_CLICK_WINDOW_MS = 30 * 60 * 1000;

function getAnalyticsVisitorKey(row = {}) {
  const linkId = Number(row?.link_id || row?.links?.id || 0) || 0;
  const ip = String(row?.ip || "").trim() || "no-ip";
  const ua = String(row?.user_agent || "").trim() || "no-ua";
  return `${linkId}:${ip}:${ua}`;
}

function accumulateAnalyticsMaps(
  target,
  row,
  { unique = false, dayKey = "", platform = null } = {},
) {
  if (dayKey) {
    target.timelineMap.set(dayKey, (target.timelineMap.get(dayKey) || 0) + 1);
  }

  const countryCode = normalizeCountryCode(row?.country_code);
  const countryName =
    normalizeAnalyticsText(row?.country_name, 120) ||
    getCountryNameFromCode(countryCode) ||
    "Không rõ";
  const cityName =
    normalizeAnalyticsText(decodeGeoHeaderValue(row?.city), 120) || "Không rõ";
  if (countryCode) {
    target.trackedGeoClicks += 1;
    if (!target.countryMap.has(countryCode)) {
      target.countryMap.set(countryCode, {
        country_code: countryCode,
        country_name: countryName,
        clicks: 0,
        cities: new Map(),
      });
    }
    const countryEntry = target.countryMap.get(countryCode);
    countryEntry.clicks += 1;
    countryEntry.cities.set(
      cityName,
      (countryEntry.cities.get(cityName) || 0) + 1,
    );
  }

  const effectivePlatform =
    platform || getLinkAnalyticsPlatform(row?.links || row?.link || row);
  if (!target.platformMap.has(effectivePlatform.key)) {
    target.platformMap.set(effectivePlatform.key, {
      key: effectivePlatform.key,
      label: effectivePlatform.label,
      color: effectivePlatform.color,
      clicks: 0,
      unique,
    });
  }
  target.platformMap.get(effectivePlatform.key).clicks += 1;
}

function finalizeAnalyticsCountryList(countryMap = new Map()) {
  return [...countryMap.values()]
    .sort((a, b) => b.clicks - a.clicks)
    .map((country) => {
      const topCity =
        [...country.cities.entries()].sort((a, b) => b[1] - a[1])[0] || [];
      return {
        country_code: country.country_code,
        country_name: country.country_name,
        country_name_en: getCountryEnglishNameFromCode(country.country_code),
        clicks: country.clicks,
        city: topCity[0] || "Không rõ",
        city_clicks: topCity[1] || 0,
      };
    });
}

function finalizeAnalyticsTimeline(timelineMap = new Map()) {
  return [...timelineMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, clicks]) => ({ date, clicks }));
}

function finalizePlatformDistribution(
  platformMap = new Map(),
  totalClicks = 0,
) {
  return [...platformMap.values()]
    .sort((a, b) => b.clicks - a.clicks)
    .map((platform) => ({
      ...platform,
      percent: totalClicks
        ? Math.round((platform.clicks / totalClicks) * 1000) / 10
        : 0,
    }));
}

function buildStatsAnalytics(clickRows = []) {
  const todayKey = getAnalyticsDayKey(new Date());
  const rawState = {
    timelineMap: new Map(),
    countryMap: new Map(),
    platformMap: new Map(),
    platformTodayMap: new Map(),
    trackedGeoClicks: 0,
  };
  const uniqueState = {
    timelineMap: new Map(),
    countryMap: new Map(),
    platformMap: new Map(),
    platformTodayMap: new Map(),
    trackedGeoClicks: 0,
  };
  const lastSeenByVisitor = new Map();
  const orderedRows = Array.isArray(clickRows) ? clickRows : [];

  // `getClickAnalytics()` already returns rows sorted DESC by `clicked_at`.
  // Iterate from the tail so unique-window dedupe still runs in ASC order
  // without paying for another full sort in Node.
  for (let index = orderedRows.length - 1; index >= 0; index -= 1) {
    const row = orderedRows[index];
    const clickedAt = row?.clicked_at || "";
    const dayKey = clickedAt ? getAnalyticsDayKey(clickedAt) : "";
    const platform = getLinkAnalyticsPlatform(row?.link || row?.links || row);
    accumulateAnalyticsMaps(rawState, row, {
      unique: false,
      dayKey,
      platform,
    });
    if (dayKey === todayKey) {
      rawState.platformTodayMap.set(
        platform.key,
        (rawState.platformTodayMap.get(platform.key) || 0) + 1,
      );
    }

    const clickedAtMs = clickedAt ? Date.parse(clickedAt) : NaN;
    if (!Number.isFinite(clickedAtMs)) continue;
    const visitorKey = getAnalyticsVisitorKey(row);
    const lastSeenMs = lastSeenByVisitor.get(visitorKey) || 0;
    const isUnique =
      !lastSeenMs || clickedAtMs - lastSeenMs > UNIQUE_CLICK_WINDOW_MS;
    if (!isUnique) continue;
    lastSeenByVisitor.set(visitorKey, clickedAtMs);
    accumulateAnalyticsMaps(uniqueState, row, {
      unique: true,
      dayKey,
      platform,
    });
    if (dayKey === todayKey) {
      uniqueState.platformTodayMap.set(
        platform.key,
        (uniqueState.platformTodayMap.get(platform.key) || 0) + 1,
      );
    }
  }

  const rawClicks = orderedRows.length;
  const uniqueClicks = [...uniqueState.timelineMap.values()].reduce(
    (sum, value) => sum + value,
    0,
  );
  const timeline = finalizeAnalyticsTimeline(rawState.timelineMap);
  const uniqueTimeline = finalizeAnalyticsTimeline(uniqueState.timelineMap);
  const topCountries = finalizeAnalyticsCountryList(rawState.countryMap);
  const uniqueTopCountries = finalizeAnalyticsCountryList(
    uniqueState.countryMap,
  );
  const platformDistribution = finalizePlatformDistribution(
    rawState.platformMap,
    rawClicks,
  );
  const uniquePlatformDistribution = finalizePlatformDistribution(
    uniqueState.platformMap,
    uniqueClicks,
  );
  const platformTodayDistribution = platformDistribution.map((platform) => ({
    ...platform,
    clicks_today: Number(rawState.platformTodayMap.get(platform.key) || 0),
  }));
  const uniquePlatformTodayDistribution = uniquePlatformDistribution.map(
    (platform) => ({
      ...platform,
      clicks_today: Number(uniqueState.platformTodayMap.get(platform.key) || 0),
    }),
  );

  return {
    total_clicks: rawClicks,
    unique_clicks: uniqueClicks,
    timeline,
    unique_timeline: uniqueTimeline,
    geo: {
      tracked_clicks: rawState.trackedGeoClicks,
      unknown_clicks: Math.max(rawClicks - rawState.trackedGeoClicks, 0),
      countries: topCountries.map((country) => ({
        country_code: country.country_code,
        country_name: country.country_name,
        country_name_en: country.country_name_en,
        clicks: country.clicks,
      })),
      top_countries: topCountries.slice(0, 8),
      unique_tracked_clicks: uniqueState.trackedGeoClicks,
      unique_unknown_clicks: Math.max(
        uniqueClicks - uniqueState.trackedGeoClicks,
        0,
      ),
      unique_countries: uniqueTopCountries.map((country) => ({
        country_code: country.country_code,
        country_name: country.country_name,
        country_name_en: country.country_name_en,
        clicks: country.clicks,
      })),
      unique_top_countries: uniqueTopCountries.slice(0, 8),
    },
    platforms: {
      distribution: platformDistribution,
      top_platforms: platformDistribution.slice(0, 8),
      today_distribution: platformTodayDistribution,
      today_top_platforms: platformTodayDistribution.slice(0, 8),
      unique_distribution: uniquePlatformDistribution,
      unique_top_platforms: uniquePlatformDistribution.slice(0, 8),
      unique_today_distribution: uniquePlatformTodayDistribution,
      unique_today_top_platforms: uniquePlatformTodayDistribution.slice(0, 8),
    },
  };
}

function getArticleFunnelAnalyticsLinkId(row = {}) {
  const stageKey = String(row?.stage_key || "").trim();
  const stageWeight = stageKey === "20s" ? 2 : stageKey === "300s" ? 3 : 1;
  const articleFunnelId = Number(row?.article_funnel_id || 0);
  if (articleFunnelId > 0) {
    return articleFunnelId * 10 + stageWeight;
  }
  const slug = String(row?.route_slug || "").trim() || "lab";
  let hash = 0;
  for (let index = 0; index < slug.length; index += 1) {
    hash = (hash * 31 + slug.charCodeAt(index)) >>> 0;
  }
  return Math.max(hash, 1) * 10 + stageWeight;
}

function mapArticleFunnelClickRowsToAnalyticsRows(rows = []) {
  const configCache = new Map();
  return (Array.isArray(rows) ? rows : []).map((row) => {
    const cacheKey =
      String(row?.article_funnel_id || "").trim() ||
      String(row?.route_slug || "").trim();
    if (cacheKey && !configCache.has(cacheKey)) {
      configCache.set(
        cacheKey,
        normalizeArticleFunnelPreviewConfig(
          row?.article_funnels?.config_json || {},
        ),
      );
    }
    const normalizedStageKey = String(row?.stage_key || "").trim() || "3s";
    const stage =
      (configCache.get(cacheKey)?.stages || []).find(
        (item) => String(item?.stage_key || "").trim() === normalizedStageKey,
      ) || null;
    const originalUrl = String(
      stage?.target_url ||
        stage?.direct_web_url ||
        stage?.direct_app_url ||
        stage?.direct_ios_url ||
        stage?.direct_android_url ||
        "",
    ).trim();
    const linkId = getArticleFunnelAnalyticsLinkId(row);
    return {
      id: `${String(row?.route_slug || "lab").trim()}:${normalizedStageKey}:${String(
        row?.clicked_at || "",
      ).trim()}`,
      link_id: linkId,
      ip: row?.ip || "",
      user_agent: row?.user_agent || "",
      referrer: row?.referrer || "",
      country_code: row?.country_code || "",
      country_name: row?.country_name || "",
      city: row?.city || "",
      clicked_at: row?.clicked_at || "",
      link: {
        id: linkId,
        original_url: originalUrl,
        link_type: "direct",
      },
    };
  });
}

function buildRecentBucketsFromClickRows(clickRows = [], bucketMinutes = 15) {
  const bucketMs = Math.max(Number(bucketMinutes) || 15, 1) * 60 * 1000;
  const bucketMap = new Map();
  for (const row of Array.isArray(clickRows) ? clickRows : []) {
    const clickedAtMs = Date.parse(row?.clicked_at || "");
    if (!Number.isFinite(clickedAtMs)) continue;
    const bucketStart = Math.floor(clickedAtMs / bucketMs) * bucketMs;
    bucketMap.set(bucketStart, (bucketMap.get(bucketStart) || 0) + 1);
  }
  return [...bucketMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(-96)
    .map(([bucketStartedAt, clicks]) => ({
      bucket_started_at: new Date(bucketStartedAt).toISOString(),
      clicks,
    }));
}

function buildStatsAnalyticsWithRecentBuckets(clickRows = []) {
  return {
    ...buildStatsAnalytics(clickRows),
    recent_buckets: buildRecentBucketsFromClickRows(clickRows),
  };
}

function mergeTimelineRows(baseRows = [], extraRows = []) {
  const timelineMap = new Map();
  for (const row of [...(baseRows || []), ...(extraRows || [])]) {
    const dayKey = String(row?.date || "").trim();
    if (!dayKey) continue;
    timelineMap.set(
      dayKey,
      (timelineMap.get(dayKey) || 0) + Number(row?.clicks || 0),
    );
  }
  return finalizeAnalyticsTimeline(timelineMap);
}

function mergeRecentBucketRows(baseRows = [], extraRows = []) {
  const bucketMap = new Map();
  for (const row of [...(baseRows || []), ...(extraRows || [])]) {
    const bucketStartedAt = String(row?.bucket_started_at || "").trim();
    if (!bucketStartedAt) continue;
    bucketMap.set(
      bucketStartedAt,
      (bucketMap.get(bucketStartedAt) || 0) + Number(row?.clicks || 0),
    );
  }
  return [...bucketMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-96)
    .map(([bucket_started_at, clicks]) => ({ bucket_started_at, clicks }));
}

function mergeCountryRows(countryRows = [], topCountryRows = []) {
  const countryMap = new Map();
  for (const row of Array.isArray(countryRows) ? countryRows : []) {
    const countryCode = normalizeCountryCode(row?.country_code);
    if (!countryCode) continue;
    const entry = countryMap.get(countryCode) || {
      country_code: countryCode,
      country_name:
        normalizeAnalyticsText(row?.country_name, 120) ||
        getCountryNameFromCode(countryCode) ||
        "Không rõ",
      clicks: 0,
      cities: new Map(),
    };
    entry.clicks += Number(row?.clicks || 0);
    countryMap.set(countryCode, entry);
  }
  for (const row of Array.isArray(topCountryRows) ? topCountryRows : []) {
    const countryCode = normalizeCountryCode(row?.country_code);
    if (!countryCode) continue;
    const entry = countryMap.get(countryCode) || {
      country_code: countryCode,
      country_name:
        normalizeAnalyticsText(row?.country_name, 120) ||
        getCountryNameFromCode(countryCode) ||
        "Không rõ",
      clicks: Number(row?.clicks || 0),
      cities: new Map(),
    };
    if (!entry.clicks) {
      entry.clicks = Number(row?.clicks || 0);
    }
    const cityName = normalizeAnalyticsText(row?.city, 120) || "Không rõ";
    entry.cities.set(
      cityName,
      (entry.cities.get(cityName) || 0) +
        Number(row?.city_clicks || row?.clicks || 0),
    );
    countryMap.set(countryCode, entry);
  }
  return finalizeAnalyticsCountryList(countryMap);
}

function mergePlatformRows(baseRows = [], extraRows = [], totalClicks = 0) {
  const platformMap = new Map();
  for (const row of [...(baseRows || []), ...(extraRows || [])]) {
    const platform = getLinkAnalyticsPlatform({
      original_url: row?.original_url || "",
      link_type: row?.link_type || "",
    });
    const key =
      String(row?.key || platform.key || "generic").trim() || "generic";
    const existing = platformMap.get(key) || {
      key,
      label: row?.label || platform.label,
      color: row?.color || platform.color,
      clicks: 0,
    };
    existing.clicks += Number(row?.clicks || 0);
    if (Object.prototype.hasOwnProperty.call(row || {}, "clicks_today")) {
      existing.clicks_today =
        Number(existing.clicks_today || 0) + Number(row?.clicks_today || 0);
    }
    platformMap.set(key, existing);
  }
  return finalizePlatformDistribution(platformMap, totalClicks);
}

function mergeStatsAnalytics(baseAnalytics = null, extraAnalytics = null) {
  if (!baseAnalytics) return extraAnalytics || null;
  if (!extraAnalytics) return baseAnalytics;

  const totalClicks =
    Number(baseAnalytics?.total_clicks || 0) +
    Number(extraAnalytics?.total_clicks || 0);
  const uniqueClicks =
    Number(baseAnalytics?.unique_clicks || 0) +
    Number(extraAnalytics?.unique_clicks || 0);
  const timeline = mergeTimelineRows(
    baseAnalytics?.timeline,
    extraAnalytics?.timeline,
  );
  const uniqueTimeline = mergeTimelineRows(
    baseAnalytics?.unique_timeline,
    extraAnalytics?.unique_timeline,
  );
  const countries = mergeCountryRows(
    [
      ...(baseAnalytics?.geo?.countries || []),
      ...(extraAnalytics?.geo?.countries || []),
    ],
    [
      ...(baseAnalytics?.geo?.top_countries || []),
      ...(extraAnalytics?.geo?.top_countries || []),
    ],
  );
  const uniqueCountries = mergeCountryRows(
    [
      ...(baseAnalytics?.geo?.unique_countries || []),
      ...(extraAnalytics?.geo?.unique_countries || []),
    ],
    [
      ...(baseAnalytics?.geo?.unique_top_countries || []),
      ...(extraAnalytics?.geo?.unique_top_countries || []),
    ],
  );
  const platformDistribution = mergePlatformRows(
    baseAnalytics?.platforms?.distribution,
    extraAnalytics?.platforms?.distribution,
    totalClicks,
  );
  const platformTodayDistribution = mergePlatformRows(
    baseAnalytics?.platforms?.today_distribution,
    extraAnalytics?.platforms?.today_distribution,
    totalClicks,
  );
  const uniquePlatformDistribution = mergePlatformRows(
    baseAnalytics?.platforms?.unique_distribution,
    extraAnalytics?.platforms?.unique_distribution,
    uniqueClicks,
  );
  const uniquePlatformTodayDistribution = mergePlatformRows(
    baseAnalytics?.platforms?.unique_today_distribution,
    extraAnalytics?.platforms?.unique_today_distribution,
    uniqueClicks,
  );

  return {
    total_clicks: totalClicks,
    unique_clicks: uniqueClicks,
    timeline,
    unique_timeline: uniqueTimeline,
    recent_buckets: mergeRecentBucketRows(
      baseAnalytics?.recent_buckets,
      extraAnalytics?.recent_buckets,
    ),
    geo: {
      tracked_clicks:
        Number(baseAnalytics?.geo?.tracked_clicks || 0) +
        Number(extraAnalytics?.geo?.tracked_clicks || 0),
      unknown_clicks:
        Number(baseAnalytics?.geo?.unknown_clicks || 0) +
        Number(extraAnalytics?.geo?.unknown_clicks || 0),
      countries: countries.map((country) => ({
        country_code: country.country_code,
        country_name: country.country_name,
        country_name_en: country.country_name_en,
        clicks: country.clicks,
      })),
      top_countries: countries.slice(0, 8),
      unique_tracked_clicks:
        Number(baseAnalytics?.geo?.unique_tracked_clicks || 0) +
        Number(extraAnalytics?.geo?.unique_tracked_clicks || 0),
      unique_unknown_clicks:
        Number(baseAnalytics?.geo?.unique_unknown_clicks || 0) +
        Number(extraAnalytics?.geo?.unique_unknown_clicks || 0),
      unique_countries: uniqueCountries.map((country) => ({
        country_code: country.country_code,
        country_name: country.country_name,
        country_name_en: country.country_name_en,
        clicks: country.clicks,
      })),
      unique_top_countries: uniqueCountries.slice(0, 8),
    },
    platforms: {
      distribution: platformDistribution,
      top_platforms: platformDistribution.slice(0, 8),
      today_distribution: platformTodayDistribution,
      today_top_platforms: platformTodayDistribution.slice(0, 8),
      unique_distribution: uniquePlatformDistribution,
      unique_top_platforms: uniquePlatformDistribution.slice(0, 8),
      unique_today_distribution: uniquePlatformTodayDistribution,
      unique_today_top_platforms: uniquePlatformTodayDistribution.slice(0, 8),
    },
  };
}

function buildStatsCacheKey(userId, guestSessionId) {
  if (userId) return `user:${userId}`;
  if (guestSessionId) return `guest:${guestSessionId}`;
  return "guest:anonymous";
}

function buildYesterdayBreakdownFromAnalytics(
  analytics = {},
  currentTime = new Date(),
) {
  const todayKey = getAnalyticsDayKey(currentTime);
  const yesterdayDate = new Date(currentTime);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayKey = getAnalyticsDayKey(yesterdayDate);
  const rawTimeline = Array.isArray(analytics?.timeline)
    ? analytics.timeline
    : [];
  const uniqueTimeline = Array.isArray(analytics?.unique_timeline)
    ? analytics.unique_timeline
    : [];
  const rawDistribution = Array.isArray(analytics?.platforms?.distribution)
    ? analytics.platforms.distribution
    : [];
  const rawTodayDistribution = Array.isArray(
    analytics?.platforms?.today_distribution,
  )
    ? analytics.platforms.today_distribution
    : [];
  const uniqueDistribution = Array.isArray(
    analytics?.platforms?.unique_distribution,
  )
    ? analytics.platforms.unique_distribution
    : [];
  const uniqueTodayDistribution = Array.isArray(
    analytics?.platforms?.unique_today_distribution,
  )
    ? analytics.platforms.unique_today_distribution
    : [];

  const readYesterdayPlatform = (key) => {
    const rawTotal = Number(
      rawDistribution.find((item) => String(item?.key || "") === key)?.clicks ||
        0,
    );
    const rawToday = Number(
      rawTodayDistribution.find((item) => String(item?.key || "") === key)
        ?.clicks_today || 0,
    );
    const uniqueTotal = Number(
      uniqueDistribution.find((item) => String(item?.key || "") === key)
        ?.clicks || 0,
    );
    const uniqueToday = Number(
      uniqueTodayDistribution.find((item) => String(item?.key || "") === key)
        ?.clicks_today || 0,
    );
    return {
      raw_clicks: Math.max(rawTotal - rawToday, 0),
      unique_clicks: Math.max(uniqueTotal - uniqueToday, 0),
    };
  };

  return {
    date: yesterdayKey,
    raw_clicks: Math.max(
      Number(
        rawTimeline.find((item) => String(item?.date || "") === yesterdayKey)
          ?.clicks || 0,
      ),
      0,
    ),
    unique_clicks: Math.max(
      Number(
        uniqueTimeline.find((item) => String(item?.date || "") === yesterdayKey)
          ?.clicks || 0,
      ),
      0,
    ),
    raw_clicks_today: Math.max(
      Number(
        rawTimeline.find((item) => String(item?.date || "") === todayKey)
          ?.clicks || 0,
      ),
      0,
    ),
    unique_clicks_today: Math.max(
      Number(
        uniqueTimeline.find((item) => String(item?.date || "") === todayKey)
          ?.clicks || 0,
      ),
      0,
    ),
    platforms: {
      shopee: readYesterdayPlatform("shopee"),
      tiktok: readYesterdayPlatform("tiktok"),
    },
  };
}

function normalizeStatsRangeDays(value, fallback = DEFAULT_STATS_RANGE_DAYS) {
  const normalizedFallback = ALLOWED_STATS_RANGE_DAYS.has(Number(fallback))
    ? Number(fallback)
    : DEFAULT_STATS_RANGE_DAYS;
  const normalizedValue = Number(value);
  if (!ALLOWED_STATS_RANGE_DAYS.has(normalizedValue)) {
    return normalizedFallback;
  }
  return normalizedValue;
}

function formatServerTimingHeader(timings = {}) {
  return Object.entries(timings)
    .filter(([, duration]) => Number.isFinite(duration))
    .map(([label, duration]) => `${label};dur=${Math.max(0, duration)}`)
    .join(", ");
}

async function measureAsyncTiming(label, run, timings) {
  const startedAt = Date.now();
  try {
    return await run();
  } finally {
    timings[label] = Date.now() - startedAt;
  }
}

function createStatsTimeoutError(label, timeoutMs) {
  const error = new Error(
    `${label} timed out after ${Math.max(Number(timeoutMs) || 0, 0)}ms`,
  );
  error.code = "STATS_TIMEOUT";
  error.statsLabel = label;
  error.timeoutMs = Math.max(Number(timeoutMs) || 0, 0);
  return error;
}

async function measureAsyncTimingWithSoftTimeout(
  label,
  run,
  timings,
  {
    timeoutMs = STATS_QUERY_TIMEOUT_MS,
    fallbackValue = null,
    warn = true,
  } = {},
) {
  const normalizedTimeoutMs = Math.max(Number(timeoutMs) || 0, 1);
  try {
    return await measureAsyncTiming(
      label,
      async () => {
        let timeoutId = null;
        const timeoutPromise = new Promise((_, reject) => {
          timeoutId = setTimeout(() => {
            reject(createStatsTimeoutError(label, normalizedTimeoutMs));
          }, normalizedTimeoutMs);
        });
        try {
          return await Promise.race([run(), timeoutPromise]);
        } finally {
          if (timeoutId) clearTimeout(timeoutId);
        }
      },
      timings,
    );
  } catch (error) {
    if (error?.code !== "STATS_TIMEOUT") {
      throw error;
    }
    timings[`${label}_timed_out`] = normalizedTimeoutMs;
    if (warn) {
      console.warn(`[stats] soft-timeout ${label}`, {
        timeoutMs: normalizedTimeoutMs,
      });
    }
    return fallbackValue;
  }
}

async function getStatsAnalyticsWithFallback(
  database,
  userId,
  guestSessionId,
  { days, timings },
) {
  const analytics = await measureAsyncTimingWithSoftTimeout(
    "analyticsSummaryRpc",
    () =>
      database.getClickAnalyticsSummary(userId, guestSessionId, {
        days,
      }),
    timings,
    { fallbackValue: null },
  );
  if (analytics?.includes_funnel_clicks) {
    return {
      analytics,
      alertRows: analytics.recent_buckets || [],
      source: "rpc",
    };
  }

  const [standardRows, funnelRows] = await Promise.all([
    measureAsyncTiming(
      "clicksFallback",
      () =>
        database.getClickAnalytics(userId, guestSessionId, {
          days,
          unlimited: true,
        }),
      timings,
    ),
    userId
      ? measureAsyncTiming(
          "funnelClicksFallback",
          () =>
            database.getArticleFunnelClickAnalyticsRows(userId, {
              days,
              unlimited: true,
            }),
          timings,
        )
      : Promise.resolve([]),
  ]);
  const combinedRows = [
    ...standardRows,
    ...mapArticleFunnelClickRowsToAnalyticsRows(funnelRows),
  ];
  return {
    analytics: buildStatsAnalyticsWithRecentBuckets(combinedRows),
    alertRows: combinedRows,
    source: "node-fallback",
  };
}

function normalizeDomainVerificationStatus(input) {
  const value = String(input || "")
    .trim()
    .toLowerCase();
  if (value === "verified" || value === "pending" || value === "failed") {
    return value;
  }
  return null;
}

function normalizeExpiryDateInput(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  const normalized = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return null;
  const parsed = new Date(`${normalized}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime())) return null;
  return normalized;
}

function getRequestIp(req) {
  return normalizeAnalyticsText(
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
      req.headers["x-real-ip"] ||
      req.socket?.remoteAddress ||
      "",
    120,
  );
}

function detectDeviceTypeFromUa(ua = "") {
  const lower = ua.toLowerCase();
  if (/ipad|tablet|playbook|silk/i.test(lower)) return "tablet";
  if (/mobi|iphone|ipod|android/i.test(lower)) return "mobile";
  return "desktop";
}

function detectBrowserFromUa(ua = "") {
  if (!ua) return "Trình duyệt lạ";
  if (/edg\//i.test(ua)) return "Edge";
  if (/opr\//i.test(ua) || /opera/i.test(ua)) return "Opera";
  if (/samsungbrowser\//i.test(ua)) return "Samsung Internet";
  if (/firefox\//i.test(ua)) return "Firefox";
  if (/chrome\//i.test(ua) && !/edg\//i.test(ua) && !/opr\//i.test(ua))
    return "Chrome";
  if (/safari\//i.test(ua) && !/chrome\//i.test(ua)) return "Safari";
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) return "Facebook In-App";
  if (/instagram/i.test(ua)) return "Instagram In-App";
  if (/zalo/i.test(ua)) return "Zalo";
  return "Trình duyệt lạ";
}

function detectOsFromUa(ua = "") {
  if (!ua) return "Hệ điều hành lạ";
  if (/windows nt/i.test(ua)) return "Windows";
  if (/iphone|ipad|ipod/i.test(ua)) return "iOS";
  if (/android/i.test(ua)) return "Android";
  if (/mac os x/i.test(ua)) return "macOS";
  if (/linux/i.test(ua)) return "Linux";
  return "Hệ điều hành lạ";
}

function getDeviceTypeLabel(deviceType = "desktop") {
  if (deviceType === "mobile") return "Mobile";
  if (deviceType === "tablet") return "Tablet";
  return "Desktop";
}

function buildLoginDeviceContext(req) {
  const userAgent = String(req.headers["user-agent"] || "").trim();
  const browserName = detectBrowserFromUa(userAgent);
  const osName = detectOsFromUa(userAgent);
  const deviceType = detectDeviceTypeFromUa(userAgent);
  const geo = extractClickGeo(req);
  const deviceLabel = [browserName, osName, getDeviceTypeLabel(deviceType)]
    .filter(Boolean)
    .join(" • ");
  const deviceFingerprint = crypto
    .createHash("sha1")
    .update(
      [browserName.toLowerCase(), osName.toLowerCase(), deviceType].join("|"),
    )
    .digest("hex");
  return {
    deviceFingerprint,
    deviceLabel,
    browserName,
    osName,
    deviceType,
    ip: getRequestIp(req),
    userAgent,
    countryCode: geo.country_code || null,
    countryName: geo.country_name || null,
    city: geo.city || null,
  };
}

function buildQuotaAlert(planName, linksToday, hasAccount = true) {
  const effectivePlan = planName === "guest" ? "free" : planName;
  const planCfg = PLANS[effectivePlan] || PLANS.free;
  const dailyLimit = Number(planCfg.dailyLimit || 0);
  const used = Math.max(Number(linksToday || 0), 0);
  if (dailyLimit < 1) {
    return {
      active: false,
      level: "normal",
      key: "",
      daily_limit: 0,
      used,
      remaining: null,
      ratio: 0,
      has_account: hasAccount,
      plan: planName,
    };
  }

  const remaining = Math.max(dailyLimit - used, 0);
  const ratio = dailyLimit ? used / dailyLimit : 0;
  let level = "normal";
  if (used >= dailyLimit) level = "critical";
  else if (
    ratio >= 0.8 ||
    remaining <= Math.min(5, Math.ceil(dailyLimit * 0.2))
  )
    level = "warn";
  const todayKey = getAnalyticsDayKey(new Date());

  return {
    active: hasAccount && level !== "normal",
    level,
    key:
      !hasAccount || level === "normal"
        ? ""
        : `quota:${effectivePlan}:${level}:${todayKey}`,
    daily_limit: dailyLimit,
    used,
    remaining,
    ratio: Math.round(ratio * 1000) / 10,
    has_account: hasAccount,
    plan: planName,
  };
}

function buildClickSpikeAlert(clickRows = [], currentTime = Date.now()) {
  const bucketMinutes = 15;
  const bucketMs = bucketMinutes * 60 * 1000;
  const currentBucketStart = Math.floor(currentTime / bucketMs) * bucketMs;
  const oldestBucketStart = currentBucketStart - 4 * bucketMs;
  const countsByBucket = new Map();

  for (const row of clickRows) {
    if (row && Object.prototype.hasOwnProperty.call(row, "bucket_started_at")) {
      const bucketStartMs = new Date(row.bucket_started_at || 0).getTime();
      if (
        !Number.isFinite(bucketStartMs) ||
        bucketStartMs < oldestBucketStart ||
        bucketStartMs > currentBucketStart
      ) {
        continue;
      }
      countsByBucket.set(
        bucketStartMs,
        (countsByBucket.get(bucketStartMs) || 0) +
          Math.max(Number(row.clicks) || 0, 0),
      );
      continue;
    }
    const clickedAtMs = new Date(row?.clicked_at || 0).getTime();
    if (!Number.isFinite(clickedAtMs) || clickedAtMs < oldestBucketStart)
      continue;
    const bucketStart = Math.floor(clickedAtMs / bucketMs) * bucketMs;
    countsByBucket.set(bucketStart, (countsByBucket.get(bucketStart) || 0) + 1);
  }

  const currentClicks = countsByBucket.get(currentBucketStart) || 0;
  const previousBuckets = [1, 2, 3, 4].map(
    (index) => countsByBucket.get(currentBucketStart - index * bucketMs) || 0,
  );
  const baselineClicks =
    previousBuckets.reduce((total, value) => total + value, 0) /
    previousBuckets.length;
  const ratio =
    baselineClicks > 0 ? currentClicks / baselineClicks : currentClicks;
  const active =
    currentClicks >= 12 &&
    ((baselineClicks >= 3 && ratio >= 3) ||
      (baselineClicks < 3 && currentClicks >= 18));

  return {
    active,
    level: active ? "warn" : "normal",
    key: active
      ? `click-spike:${new Date(currentBucketStart).toISOString()}`
      : "",
    bucket_minutes: bucketMinutes,
    bucket_started_at: new Date(currentBucketStart).toISOString(),
    current_clicks: currentClicks,
    baseline_clicks: Math.round(baselineClicks * 10) / 10,
    ratio: Math.round(ratio * 10) / 10,
  };
}

function buildSecurityAlert(loginEvent) {
  if (!loginEvent?.is_new_device) {
    return {
      active: false,
      level: "normal",
      key: "",
    };
  }
  const occurredAtMs = new Date(loginEvent.occurred_at || 0).getTime();
  if (
    !Number.isFinite(occurredAtMs) ||
    Date.now() - occurredAtMs > 7 * 24 * 3600 * 1000
  ) {
    return {
      active: false,
      level: "normal",
      key: "",
    };
  }
  return {
    active: true,
    level: "warn",
    key: `security:new-device:${loginEvent.id}`,
    occurred_at: loginEvent.occurred_at,
    device_label:
      normalizeAnalyticsText(loginEvent.device_label, 120) || "Thiết bị mới",
    browser_name: normalizeAnalyticsText(loginEvent.browser_name, 80),
    os_name: normalizeAnalyticsText(loginEvent.os_name, 80),
    device_type: normalizeAnalyticsText(loginEvent.device_type, 40),
  };
}

function getDaysUntilExpiry(dateValue, currentTime = Date.now()) {
  const normalized = normalizeExpiryDateInput(dateValue);
  if (!normalized) return null;
  const expiryMs = new Date(`${normalized}T00:00:00.000Z`).getTime();
  const currentDate = new Date(currentTime);
  const todayMs = Date.UTC(
    currentDate.getUTCFullYear(),
    currentDate.getUTCMonth(),
    currentDate.getUTCDate(),
    0,
    0,
    0,
    0,
  );
  return Math.floor((expiryMs - todayMs) / (24 * 60 * 60 * 1000));
}

function buildDomainAlerts(domains = [], currentTime = Date.now()) {
  const alerts = [];
  const dayKey = getAnalyticsDayKey(new Date(currentTime));

  for (const domain of domains) {
    if (!domain || domain.is_active === false) continue;
    const hostname = normalizeAnalyticsText(domain.hostname, 120) || "domain";
    const verificationStatus =
      normalizeDomainVerificationStatus(domain.verification_status) ||
      "verified";
    if (verificationStatus === "failed") {
      alerts.push({
        key: `domain:verify:${domain.id}:failed:${dayKey}`,
        type: "verify_failed",
        level: "err",
        hostname,
        title: "Domain lỗi verify",
        message: `${hostname} đang ở trạng thái verify failed.`,
      });
    }

    const daysUntilExpiry = getDaysUntilExpiry(domain.expires_at, currentTime);
    if (daysUntilExpiry === null) continue;
    if (daysUntilExpiry < 0) {
      alerts.push({
        key: `domain:expiry:${domain.id}:expired:${Math.abs(daysUntilExpiry)}`,
        type: "expired",
        level: "err",
        hostname,
        title: "Domain đã hết hạn",
        message: `${hostname} đã hết hạn ${Math.abs(daysUntilExpiry)} ngày.`,
        expires_at: normalizeExpiryDateInput(domain.expires_at),
      });
    } else if (daysUntilExpiry <= 14) {
      alerts.push({
        key: `domain:expiry:${domain.id}:${daysUntilExpiry}`,
        type: "expiring",
        level: "warn",
        hostname,
        title: "Domain sắp hết hạn",
        message: `${hostname} còn ${daysUntilExpiry} ngày trước khi hết hạn.`,
        expires_at: normalizeExpiryDateInput(domain.expires_at),
        days_until_expiry: daysUntilExpiry,
      });
    }
  }

  return alerts.sort((left, right) => {
    const severity = { err: 0, warn: 1, info: 2 };
    const severityDiff =
      (severity[left.level] ?? 9) - (severity[right.level] ?? 9);
    if (severityDiff !== 0) return severityDiff;
    return String(left.hostname || "").localeCompare(
      String(right.hostname || ""),
    );
  });
}

function buildCloudinaryVideoThumbUrl(result) {
  return (
    result?.eager?.[0]?.secure_url ||
    result?.secure_url
      ?.replace("/upload/", "/upload/so_0,w_1200,h_630,c_fill,f_jpg/")
      ?.replace(/\.[^.]+$/, ".jpg") ||
    null
  );
}

function buildCloudinaryPlayableVideoUrl(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";

  let parsed;
  try {
    parsed = new URL(raw);
  } catch (_) {
    return raw;
  }

  if (!/(\.|^)res\.cloudinary\.com$/i.test(parsed.hostname)) return raw;

  const marker = "/video/upload/";
  const markerIndex = parsed.pathname.indexOf(marker);
  if (markerIndex === -1) return raw;

  const prefix = parsed.pathname.slice(0, markerIndex + marker.length);
  const suffix = parsed.pathname.slice(markerIndex + marker.length);
  const parts = suffix.split("/").filter(Boolean);
  if (!parts.length) return raw;

  const versionIndex = parts.findIndex((part) => /^v\d+$/i.test(part));
  const transformParts =
    versionIndex === -1 ? [] : parts.slice(0, versionIndex);
  const hasPlayableTransform = transformParts.some(
    (part) => /(^|,)f_mp4(,|$)/i.test(part) || /(^|,)vc_h264(,|$)/i.test(part),
  );
  if (hasPlayableTransform) return raw;

  parsed.pathname = `${prefix}f_mp4,vc_h264/${suffix}`;
  return parsed.toString();
}

function createCloudinaryVideoUploadSignature() {
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = nanoid(12);
  const paramsToSign = {
    folder: CLOUDINARY_VIDEO_FOLDER,
    public_id: publicId,
    timestamp,
  };
  const signature = cloudinary.utils.api_sign_request(
    paramsToSign,
    process.env.CLOUDINARY_API_SECRET,
  );
  return {
    timestamp,
    publicId,
    signature,
  };
}

function buildSessionAlertsFromLoginEvent(loginEvent) {
  const securityAlert = buildSecurityAlert(loginEvent);
  if (!securityAlert.active) return [];
  return [
    {
      key: securityAlert.key,
      title: "Thiết bị mới đăng nhập",
      message: `${securityAlert.device_label} vừa đăng nhập vào tài khoản của bạn.`,
      kind: "warn",
      createdAt: securityAlert.occurred_at,
    },
  ];
}

function alertLevelToNotificationKind(level = "info") {
  if (level === "err" || level === "critical") return "err";
  if (level === "warn") return "warn";
  if (level === "ok") return "ok";
  return "info";
}

function buildStatsAlertPayload({
  planName,
  linksToday,
  hasAccount,
  clickRows,
  latestLoginEvent,
}) {
  const quota = buildQuotaAlert(planName, linksToday, hasAccount);
  const clickSpike = buildClickSpikeAlert(clickRows);
  const sessionItems = buildSessionAlertsFromLoginEvent(latestLoginEvent);
  const active = [];

  if (quota.active) {
    active.push({
      key: quota.key,
      title:
        quota.level === "critical"
          ? "Đã chạm giới hạn gói"
          : "Sắp chạm ngưỡng quota",
      message:
        quota.level === "critical"
          ? `Bạn đã dùng ${quota.used}/${quota.daily_limit} link hôm nay.`
          : `Bạn đã dùng ${quota.used}/${quota.daily_limit} link hôm nay, còn ${quota.remaining}.`,
      kind: alertLevelToNotificationKind(quota.level),
      page: "pricing",
    });
  }

  if (clickSpike.active) {
    active.push({
      key: clickSpike.key,
      title: "Click tăng đột biến",
      message: `${clickSpike.current_clicks} click / ${clickSpike.bucket_minutes} phút, gấp ${clickSpike.ratio} lần mức nền.`,
      kind: alertLevelToNotificationKind(clickSpike.level),
      page: "stats",
      createdAt: clickSpike.bucket_started_at,
    });
  }

  sessionItems.forEach((item) => {
    active.push({
      ...item,
      page: "",
    });
  });

  return {
    quota,
    click_spike: clickSpike,
    session: buildSecurityAlert(latestLoginEvent),
    active,
  };
}

function buildWorkspaceInvitationAlert(context) {
  const membership = context?.membership || null;
  const workspace = context?.workspace || null;
  if (
    !membership ||
    membership.status !== "pending" ||
    membership.role === "owner" ||
    !workspace
  ) {
    return null;
  }
  const roleLabel =
    membership.role === "owner"
      ? "Owner"
      : membership.role === "analyst"
        ? "Analyst"
        : "Editor";
  return {
    key: `team-invite:${workspace.id}:${membership.id}`,
    title: "Lời mời workspace mới",
    message: `Bạn được mời vào ${workspace.name || "workspace"} với quyền ${roleLabel}.`,
    kind: "info",
    page: "team",
    createdAt:
      membership.updated_at ||
      membership.created_at ||
      new Date().toISOString(),
  };
}

function buildAdminAlertPayload(domains = []) {
  const domainAlerts = buildDomainAlerts(domains);
  return {
    domains: domainAlerts,
    active: domainAlerts.map((item) => ({
      key: item.key,
      title: item.title,
      message: item.message,
      kind: alertLevelToNotificationKind(item.level),
      page: "admin",
    })),
  };
}

function buildAdminOverviewPayload({
  totals = {},
  today = {},
  users = [],
  payments = [],
  domains = [],
  currentTime = new Date(),
} = {}) {
  const dayKey = getAnalyticsDayKey(currentTime);
  const monthKey = dayKey.slice(0, 7);
  const pendingPayments = payments.filter(
    (item) => item?.status === "submitted",
  );
  const awaitingPayments = payments.filter(
    (item) => item?.status === "awaiting_payment",
  );
  const approvedToday = payments.filter(
    (item) =>
      item?.status === "approved" &&
      item?.reviewed_at &&
      getAnalyticsDayKey(item.reviewed_at) === dayKey,
  );
  const rejectedToday = payments.filter(
    (item) =>
      item?.status === "rejected" &&
      item?.reviewed_at &&
      getAnalyticsDayKey(item.reviewed_at) === dayKey,
  );
  const approvedThisMonth = payments.filter(
    (item) =>
      item?.status === "approved" &&
      item?.reviewed_at &&
      getAnalyticsDayKey(item.reviewed_at).slice(0, 7) === monthKey,
  );
  const domainAlerts = buildDomainAlerts(domains, currentTime.getTime());
  const activeDomains = domains.filter((item) => item?.is_active !== false);
  const failedDomains = activeDomains.filter(
    (item) =>
      normalizeDomainVerificationStatus(item?.verification_status) === "failed",
  );
  const pendingDomains = activeDomains.filter(
    (item) =>
      normalizeDomainVerificationStatus(item?.verification_status) ===
      "pending",
  );
  const expiringDomains = domainAlerts.filter(
    (item) => item?.type === "expiring",
  );

  const planCounts = new Map();
  for (const userItem of users) {
    const planKey =
      String(userItem?.plan || "free")
        .trim()
        .toLowerCase() || "free";
    planCounts.set(planKey, (planCounts.get(planKey) || 0) + 1);
  }
  const plans = [...planCounts.entries()]
    .map(([key, count]) => ({
      key,
      label: key === "admin" ? "Admin" : key.toUpperCase(),
      count,
    }))
    .sort((a, b) => b.count - a.count);

  const actions = [];
  if (pendingPayments.length) {
    actions.push({
      tone: "warn",
      title: `${pendingPayments.length} yêu cầu thanh toán chờ duyệt`,
      message: "Mở tab Thanh toán để duyệt hoặc từ chối các yêu cầu mới gửi.",
    });
  }
  if (failedDomains.length) {
    actions.push({
      tone: "err",
      title: `${failedDomains.length} domain verify lỗi`,
      message:
        "Kiểm tra cấu hình DNS hoặc trạng thái verify trong tab Hệ thống.",
    });
  }
  if (pendingDomains.length) {
    actions.push({
      tone: "info",
      title: `${pendingDomains.length} domain đang chờ verify`,
      message: "Theo dõi các domain pending để tránh ảnh hưởng luồng tạo link.",
    });
  }
  if (Number(today.usersToday || 0) > 0) {
    actions.push({
      tone: "ok",
      title: `${Number(today.usersToday || 0).toLocaleString("vi-VN")} user mới hôm nay`,
      message:
        "Tab Người dùng vừa có thêm thành viên mới cần theo dõi onboarding.",
    });
  }
  const trendDayKeys = [];
  for (let i = 29; i >= 0; i--) {
    const pointDate = new Date(currentTime);
    pointDate.setDate(pointDate.getDate() - i);
    trendDayKeys.push(getAnalyticsDayKey(pointDate));
  }
  const createSeriesMap = () => new Map(trendDayKeys.map((key) => [key, 0]));
  const userTrendMap = createSeriesMap();
  const paymentTrendMap = createSeriesMap();

  for (const userItem of users) {
    const key = getAnalyticsDayKey(userItem?.created_at);
    if (!userTrendMap.has(key)) continue;
    userTrendMap.set(key, (userTrendMap.get(key) || 0) + 1);
  }
  for (const payment of payments) {
    const paymentDate =
      payment?.submitted_at ||
      (payment?.status && payment.status !== "awaiting_payment"
        ? payment?.reviewed_at || payment?.created_at
        : null);
    if (!paymentDate) continue;
    const key = getAnalyticsDayKey(paymentDate);
    if (!paymentTrendMap.has(key)) continue;
    paymentTrendMap.set(key, (paymentTrendMap.get(key) || 0) + 1);
  }

  return {
    cards: {
      total_users: Number(totals.totalUsers || 0),
      users_today: Number(today.usersToday || 0),
      total_links: Number(totals.totalLinks || 0),
      links_today: Number(today.linksToday || 0),
      pending_payments: pendingPayments.length,
    },
    actions: actions.slice(0, 5),
    health: {
      active_domains: activeDomains.length,
      pending_domains: pendingDomains.length,
      failed_domains: failedDomains.length,
      expiring_domains: expiringDomains.length,
      awaiting_payments: awaitingPayments.length,
      approved_today: approvedToday.length,
      rejected_today: rejectedToday.length,
      approved_revenue_month: approvedThisMonth.reduce(
        (sum, item) => sum + Number(item?.amount || 0),
        0,
      ),
    },
    plans,
    trends: {
      day_keys: trendDayKeys,
      labels: trendDayKeys.map((key) => {
        const [year, month, day] = String(key).split("-");
        return `${day}/${month}`;
      }),
      users: trendDayKeys.map((key) => Number(userTrendMap.get(key) || 0)),
      payments: trendDayKeys.map((key) =>
        Number(paymentTrendMap.get(key) || 0),
      ),
    },
  };
}

app.get("/og-default.png", (_, res) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" style="stop-color:#1e2535"/><stop offset="100%" style="stop-color:#0d1117"/></linearGradient></defs>
    <rect width="1200" height="630" fill="url(#g)"/>
    <rect x="80" y="200" width="1040" height="8" rx="4" fill="#2a3347"/>
    <text x="600" y="280" font-family="Arial,sans-serif" font-size="72" font-weight="bold" fill="#3b82f6" text-anchor="middle">🔗 BocLink</text>
    <text x="600" y="370" font-family="Arial,sans-serif" font-size="32" fill="#64748b" text-anchor="middle">Rút gọn link thông minh</text>
    <text x="600" y="430" font-family="Arial,sans-serif" font-size="24" fill="#334155" text-anchor="middle">Deeplink Shopee &amp; TikTok · Custom Preview</text>
  </svg>`;
  res.set("Content-Type", "image/svg+xml");
  res.set("Cache-Control", "public, max-age=86400");
  res.send(svg);
});

app.get("/api/debug", (req, res) =>
  res.json({
    has_turso_url: !!process.env.TURSO_DATABASE_URL,
    base_url: BASE_URL,
    admin_email: ADMIN_EMAIL,
  }),
);

// ─── AUTH ─────────────────────────────────────────────────────────────────────

function normalizeTikTokLabIosVtUrl(input) {
  const normalizedUrl = normalizeAffiliatePresetUrl(input, "tiktok");
  if (!normalizedUrl) return "";
  try {
    const hostname = new URL(normalizedUrl).hostname.toLowerCase();
    return hostname === "vt.tiktok.com" || hostname === "vm.tiktok.com"
      ? normalizedUrl
      : "";
  } catch (_) {
    return "";
  }
}

function applyUserTikTokIosLabVtPreset(rawConfig, user = {}) {
  const config =
    rawConfig && typeof rawConfig === "object" && !Array.isArray(rawConfig)
      ? { ...rawConfig }
      : {};
  const overlay =
    config.overlay && typeof config.overlay === "object" ? config.overlay : {};
  const existingOverride = String(
    config.popup20sIosFbUrl ||
      config.popup_20s_ios_fb_url ||
      overlay.popup_20s_ios_fb_url ||
      "",
  ).trim();
  const applyPreset = (url) => ({
    ...config,
    popup20sIosFbUrl: url,
    popup_20s_ios_fb_url: url,
    overlay: {
      ...overlay,
      popup_20s_ios_fb_url: url,
    },
  });
  const validExistingVtUrl = normalizeTikTokLabIosVtUrl(existingOverride);
  if (validExistingVtUrl) {
    return applyPreset(validExistingVtUrl);
  }

  const legacySettings = user?.lab_shared_settings_json;
  const presetUrl = normalizeTikTokLabIosVtUrl(
    user?.affiliate_tiktok_ios_lab_vt_url ||
      legacySettings?.tiktokIosLabVtUrl ||
      "",
  );
  return presetUrl ? applyPreset(presetUrl) : config;
}

function normalizeUserLabSharedSettings(input = {}) {
  const source =
    input && typeof input === "object" && !Array.isArray(input) ? input : {};
  return {
    popup3sUrl: String(source.popup3sUrl || "").trim(),
    popup3sIosFbUrl: String(source.popup3sIosFbUrl || "").trim(),
    tiktokIosLabVtUrl: normalizeTikTokLabIosVtUrl(
      source.tiktokIosLabVtUrl || "",
    ),
    overlayImage: String(source.overlayImage || "").trim(),
    overlay20sImage: String(source.overlay20sImage || "").trim(),
    overlay300sImage: String(source.overlay300sImage || "").trim(),
    popup300sUrl: String(source.popup300sUrl || "").trim(),
    groupLabel: String(source.groupLabel || "").trim(),
    groupUrl: String(source.groupUrl || "").trim(),
    backupLabel: String(source.backupLabel || "").trim(),
    backupUrl: String(source.backupUrl || "").trim(),
  };
}

function normalizeUserAffiliateShopeeSources(input = []) {
  const sourceList = Array.isArray(input) ? input : [];
  const normalized = sourceList
    .map((item, index) => {
      const source = item && typeof item === "object" ? item : {};
      const normalizedUrl = normalizeAffiliatePresetUrl(
        String(source.url || "").trim(),
        "shopee",
      );
      const normalizedProductUrl = normalizeAffiliatePresetUrl(
        String(source.product_url || source.productUrl || "").trim(),
        "shopee",
      );
      if (!normalizedUrl && !normalizedProductUrl) return null;
      const label = String(
        source.label || source.name || `Acc ${index + 1}`,
      ).trim();
      const normalizedOpaanlpUrl = normalizeAffiliatePresetUrl(
        String(
          source.opaanlp_url || source.opaanlpUrl || source.open_app_url || "",
        ).trim(),
        "shopee",
      );
      return {
        id:
          String(source.id || "").trim() || `shopee-${Date.now()}-${index + 1}`,
        label: label || `Acc ${index + 1}`,
        url: normalizedUrl || normalizedProductUrl,
        product_url: normalizedProductUrl || "",
        opaanlp_url: normalizedOpaanlpUrl || "",
        is_default: Boolean(source.is_default),
      };
    })
    .filter(Boolean)
    .slice(0, 10);
  if (!normalized.length) return [];
  let defaultAssigned = false;
  normalized.forEach((item, index) => {
    if (!defaultAssigned && item.is_default) {
      defaultAssigned = true;
      item.is_default = true;
      return;
    }
    item.is_default = !defaultAssigned && index === 0;
  });
  if (!normalized.some((item) => item.is_default)) {
    normalized[0].is_default = true;
  }
  return normalized;
}

async function normalizeUserAffiliateShopeeSourcesResolved(input = []) {
  const normalizedSources = normalizeUserAffiliateShopeeSources(input);
  if (!normalizedSources.length) return [];

  const resolvedSources = [];
  for (const item of normalizedSources) {
    const resolvedUrl =
      (await normalizeSavedShopeeAffiliateUrl(item.url)) || item.url;
    const resolvedProductUrl =
      (await normalizeSavedShopeeAffiliateUrl(item.product_url || item.url)) ||
      item.product_url ||
      resolvedUrl;
    const resolvedOpaanlpUrl = item.opaanlp_url
      ? normalizeAffiliatePresetUrl(item.opaanlp_url, "shopee") || ""
      : buildShopeeIosInAppWebUrl(resolvedProductUrl) || "";
    resolvedSources.push({
      ...item,
      url: resolvedUrl,
      product_url: resolvedProductUrl,
      opaanlp_url: resolvedOpaanlpUrl,
    });
  }

  if (
    !resolvedSources.some((item) => item.is_default) &&
    resolvedSources.length
  ) {
    resolvedSources[0].is_default = true;
  }
  return resolvedSources;
}

function normalizeUserSettingsBundle(input = {}) {
  const source =
    input && typeof input === "object" && !Array.isArray(input) ? input : {};
  return {
    ...normalizeUserLabSharedSettings(source),
    affiliate_shopee_sources: normalizeUserAffiliateShopeeSources(
      source.affiliate_shopee_sources || source.affiliateShopeeSources || [],
    ),
  };
}

function buildAuthUserPayload(user, isAdmin = false) {
  const settingsBundle = normalizeUserSettingsBundle(
    user.lab_shared_settings_json || {},
  );
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone || null,
    avatar_url: user.avatar_url || null,
    affiliate_shopee_url: user.affiliate_shopee_url || null,
    affiliate_tiktok_url: user.affiliate_tiktok_url || null,
    affiliate_tiktok_ios_lab_vt_url:
      user.affiliate_tiktok_ios_lab_vt_url || null,
    affiliate_shopee_sources: settingsBundle.affiliate_shopee_sources,
    lab_shared_settings: normalizeUserLabSharedSettings(settingsBundle),
    can_use_lab: isAdmin ? true : !!user.can_use_lab,
    can_use_facebook_publisher: isAdmin ? true : !!user.can_use_facebook_publisher,
    plan: isAdmin ? "admin" : user.plan,
    plan_started_at: isAdmin ? null : user.plan_started_at || null,
    plan_expires_at: isAdmin ? null : user.plan_expires_at || null,
    role: isAdmin ? "admin" : user.role || "user",
    two_factor_enabled: !!user.two_factor_enabled,
    created_at: user.created_at,
  };
}

function getTwoFactorEncryptionKey() {
  return crypto
    .createHash("sha256")
    .update(String(TWO_FACTOR_ENCRYPTION_SECRET || JWT_SECRET || "boclink"))
    .digest();
}

function encryptSensitiveValue(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(
    "aes-256-gcm",
    getTwoFactorEncryptionKey(),
    iv,
  );
  const encrypted = Buffer.concat([cipher.update(raw, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("hex")}.${tag.toString("hex")}.${encrypted.toString("hex")}`;
}

function decryptSensitiveValue(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    return null;
  }
  try {
    const [, ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getTwoFactorEncryptionKey(),
      Buffer.from(ivHex, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

function encodeBase32(buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input) {
  const normalized = String(input || "")
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const output = [];
  for (const char of normalized) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

function generateTwoFactorSecret() {
  return encodeBase32(crypto.randomBytes(20));
}

function sanitizeTwoFactorCode(input) {
  return String(input || "")
    .replace(/\D/g, "")
    .slice(0, TWO_FACTOR_DIGITS);
}

function generateTotpCode(secret, counter) {
  const secretBuffer = decodeBase32(secret);
  if (!secretBuffer.length) return null;
  const counterBuffer = Buffer.alloc(8);
  const normalizedCounter = BigInt(counter);
  counterBuffer.writeBigUInt64BE(normalizedCounter);
  const hmac = crypto
    .createHmac("sha1", secretBuffer)
    .update(counterBuffer)
    .digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const modulo = 10 ** TWO_FACTOR_DIGITS;
  return String(binary % modulo).padStart(TWO_FACTOR_DIGITS, "0");
}

function verifyTotpCode(secret, code, windowSteps = TWO_FACTOR_WINDOW_STEPS) {
  const normalizedCode = sanitizeTwoFactorCode(code);
  if (normalizedCode.length !== TWO_FACTOR_DIGITS) return false;
  const currentCounter = Math.floor(
    Date.now() / 1000 / TWO_FACTOR_PERIOD_SECONDS,
  );
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    if (generateTotpCode(secret, currentCounter + delta) === normalizedCode) {
      return true;
    }
  }
  return false;
}

function buildTwoFactorProvisioningUri(user, secret) {
  const accountName = encodeURIComponent(user.email || `user-${user.id}`);
  const issuer = encodeURIComponent(TWO_FACTOR_ISSUER);
  return `otpauth://totp/${issuer}:${accountName}?secret=${encodeURIComponent(secret)}&issuer=${issuer}&algorithm=SHA1&digits=${TWO_FACTOR_DIGITS}&period=${TWO_FACTOR_PERIOD_SECONDS}`;
}

function readEnabledTwoFactorSecret(user) {
  if (!user?.two_factor_enabled) return null;
  const secret = decryptSensitiveValue(user.two_factor_secret);
  if (!secret) throw new Error("TWO_FACTOR_SECRET_INVALID");
  return secret;
}

function readPendingTwoFactorSecret(user) {
  return decryptSensitiveValue(user?.two_factor_pending_secret);
}

function buildTwoFactorChallengeToken(userId) {
  return jwt.sign({ purpose: "2fa-login", userId }, JWT_SECRET, {
    expiresIn: "10m",
  });
}

function parseTwoFactorChallengeToken(token) {
  const payload = jwt.verify(String(token || ""), JWT_SECRET);
  if (payload?.purpose !== "2fa-login" || !payload?.userId) {
    throw new Error("INVALID_TWO_FACTOR_CHALLENGE");
  }
  return payload;
}

function buildTwoFactorChallengeResponse(user) {
  return {
    twoFactorRequired: true,
    challenge_token: buildTwoFactorChallengeToken(user.id),
    user: {
      email: user.email,
      name: user.name || user.email?.split("@")[0] || "User",
      avatar_url: user.avatar_url || null,
    },
    message: "Tài khoản này đã bật xác thực 2 lớp. Vui lòng nhập mã 6 số.",
  };
}

function normalizePhoneInput(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  const normalized = raw
    .replace(/[^\d+\s().-]/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 32);
  const digits = normalized.replace(/\D/g, "");
  if (digits.length < 8) return null;
  return normalized;
}

function normalizeAvatarUrlInput(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  if (/^\/uploads\/[a-z0-9._/-]+$/i.test(raw)) {
    return raw.slice(0, 500);
  }
  try {
    const parsed = new URL(raw);
    if (!/^https?:$/i.test(parsed.protocol)) return null;
    return parsed.toString().slice(0, 500);
  } catch {
    return null;
  }
}

function getBillingPlanMeta(plan) {
  return (
    BILLING_PLANS[
      String(plan || "")
        .trim()
        .toLowerCase()
    ] || null
  );
}

function resolvePublicAssetUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return `${BASE_URL}${raw}`;
  return `${BASE_URL}/${raw.replace(/^\/+/, "")}`;
}

function buildPaymentTransferNote(user, planCode, referenceCode) {
  const planMeta = getBillingPlanMeta(planCode);
  const code = String(referenceCode || "").trim();
  return `BOCLINK ${planMeta?.label?.toUpperCase() || String(planCode || "").toUpperCase()} U${user?.id || "0"} ${code}`.slice(
    0,
    80,
  );
}

function getPaymentConfig() {
  return {
    bank_id: PAYMENT_BANK_ID,
    bank_name: PAYMENT_BANK_NAME,
    bank_account: PAYMENT_BANK_ACCOUNT,
    account_holder: PAYMENT_ACCOUNT_HOLDER,
    qr_image_url: resolvePublicAssetUrl(PAYMENT_QR_IMAGE_URL),
    contact: PAYMENT_CONTACT,
    plans: Object.values(BILLING_PLANS),
  };
}

function normalizeWorkspaceRole(input) {
  const value = String(input || "")
    .trim()
    .toLowerCase();
  if (value === "owner" || value === "analyst") return value;
  return "editor";
}

function normalizeInvitableWorkspaceRole(input) {
  const value = String(input || "")
    .trim()
    .toLowerCase();
  return value === "analyst" ? "analyst" : "editor";
}

function normalizeWorkspaceStatus(input) {
  const value = String(input || "")
    .trim()
    .toLowerCase();
  if (value === "pending" || value === "paused") return value;
  return "active";
}

function getWorkspaceSeatLimitForUser(user) {
  if (!user) return 1;
  if (
    user.role === "admin" ||
    user.plan === "admin" ||
    user.plan === "business"
  )
    return 10;
  if (user.plan === "pro") return 5;
  return 3;
}

function canManageWorkspaceMembers(membership, workspace, user) {
  return (
    !!membership &&
    membership.role === "owner" &&
    membership.status === "active" &&
    Number(workspace?.owner_user_id || 0) === Number(user?.id || 0)
  );
}

function canManageWorkspaceTemplates(membership) {
  return (
    !!membership &&
    membership.status === "active" &&
    ["owner", "editor"].includes(membership.role)
  );
}

function canUseWorkspaceTemplates(membership) {
  return (
    !!membership &&
    membership.status === "active" &&
    membership.role === "editor"
  );
}

function canEditWorkspaceTemplate(membership, template, user) {
  return (
    !!membership &&
    membership.status === "active" &&
    ["owner", "editor"].includes(membership.role) &&
    Number(template?.created_by_user_id || 0) === Number(user?.id || 0)
  );
}

function formatWorkspaceDisplayName(value, fallback = "Workspace") {
  return (
    String(value || fallback)
      .trim()
      .slice(0, 120) || fallback
  );
}

function buildDefaultWorkspaceName(user) {
  const label = String(
    user?.name || user?.email?.split("@")[0] || "Workspace",
  ).trim();
  return formatWorkspaceDisplayName(`${label} Workspace`);
}

function buildWorkspaceMemberResponse(member) {
  const email = String(member?.email || "")
    .trim()
    .toLowerCase();
  return {
    id: member?.id,
    workspace_id: member?.workspace_id,
    user_id: member?.user_id || null,
    email,
    display_name:
      String(member?.display_name || "").trim() ||
      String(member?.name || "").trim() ||
      (email ? email.split("@")[0] : "Member"),
    role: normalizeWorkspaceRole(member?.role),
    status: normalizeWorkspaceStatus(member?.status),
    invited_by: member?.invited_by || null,
    joined_at: member?.joined_at || null,
    created_at: member?.created_at || null,
    updated_at: member?.updated_at || null,
  };
}

function buildWorkspaceTemplateResponse(
  template,
  memberMap = new Map(),
  publicBaseUrl = BASE_URL,
) {
  const creator = memberMap.get(Number(template?.created_by_user_id || 0));
  const sourceLink = template?.source_link_id
    ? memberMap.get(`link:${template.source_link_id}`)
    : null;
  const mediaLink = template?.media_link_id
    ? memberMap.get(`link:${template.media_link_id}`)
    : sourceLink;
  const sourceLinkIds = Array.isArray(template?.source_link_ids_json)
    ? template.source_link_ids_json
        .map((value) => Number(value))
        .filter((value) => Number.isInteger(value) && value > 0)
    : [];
  const groupedSourceLinks = sourceLinkIds
    .map((linkId) => {
      const link = memberMap.get(`link:${linkId}`);
      if (!link) return null;
      return {
        id: linkId,
        title:
          link.og_title || link.alias || link.short_code || `Link #${linkId}`,
        short_url: link.short_url || "",
        original_url: link.original_url || "",
      };
    })
    .filter(Boolean);
  return attachVideoOverlayPublicFields({
    id: template?.id,
    workspace_id: template?.workspace_id,
    created_by_user_id: template?.created_by_user_id || null,
    creator_name: creator?.display_name || creator?.email || "Member",
    source_link_id: template?.source_link_id || null,
    media_link_id: template?.media_link_id || template?.source_link_id || null,
    source_link_ids: sourceLinkIds,
    source_links: groupedSourceLinks,
    source_link_short_url: sourceLink?.short_url || null,
    source_link_original_url: sourceLink?.original_url || null,
    name: formatWorkspaceDisplayName(template?.name, "Template"),
    og_title: template?.og_title || "",
    og_desc: template?.og_desc || "",
    og_image: template?.og_image || mediaLink?.og_image || "",
    link_type: template?.link_type || "direct",
    video_url: template?.video_url || mediaLink?.video_url || "",
    video_overlay_text: template?.video_overlay_text || "",
    domain_hostname: template?.domain_hostname || null,
    created_at: template?.created_at || null,
    updated_at: template?.updated_at || null,
    preview_domain:
      template?.domain_hostname || new URL(publicBaseUrl).hostname,
  });
}

async function resolveWorkspaceContext(
  database,
  user,
  { ensureOwnerWorkspace = true } = {},
) {
  if (!database || !user?.id) return null;
  const selected = await resolveWorkspaceSelection(database, user, {
    ensureOwnerWorkspace,
  });
  if (!selected) return null;

  const workspace = await database.getWorkspaceById(selected.workspace.id);
  const members = (await database.listWorkspaceMembers(workspace.id)).map(
    buildWorkspaceMemberResponse,
  );
  const links = await database.getRecentLinks(user.id, null);
  const templatesRaw = await database.listWorkspaceTemplates(workspace.id);
  const buildLinkEntry = (link) => ({
    short_url: buildLinkShortUrl(link, BASE_URL),
    original_url: link.original_url || "",
    og_title: link.og_title || "",
    og_image: link.og_image || "",
    video_url: link.video_url || "",
    alias: link.alias || "",
    short_code: link.alias || link.short_code || "",
  });
  const linkMap = new Map(
    links.map((link) => [`link:${link.id}`, buildLinkEntry(link)]),
  );
  const templateLinkIds = [
    ...new Set(
      templatesRaw.flatMap((template) => {
        const ids = [
          Number(template?.source_link_id),
          Number(template?.media_link_id),
        ];
        if (Array.isArray(template?.source_link_ids_json)) {
          ids.push(
            ...template.source_link_ids_json.map((value) => Number(value)),
          );
        }
        return ids.filter((value) => Number.isInteger(value) && value > 0);
      }),
    ),
  ];
  const missingTemplateLinkIds = templateLinkIds.filter(
    (linkId) => !linkMap.has(`link:${linkId}`),
  );
  if (missingTemplateLinkIds.length) {
    const templateLinks = await Promise.all(
      missingTemplateLinkIds.map((linkId) => database.getLinkById(linkId)),
    );
    for (const link of templateLinks) {
      if (!link?.id) continue;
      linkMap.set(`link:${link.id}`, buildLinkEntry(link));
    }
  }
  const memberMap = new Map(
    members.map((member) => [Number(member.user_id || 0), member]),
  );
  for (const [key, value] of linkMap.entries()) {
    memberMap.set(key, value);
  }
  const templates = templatesRaw.map((template) =>
    buildWorkspaceTemplateResponse(template, memberMap, BASE_URL),
  );

  return {
    workspace,
    membership: selected.membership,
    members,
    templates,
    sourceLinks: links.map((link) =>
      attachVideoOverlayPublicFields({
        id: link.id,
        short_url: buildLinkShortUrl(link, BASE_URL),
        short_code: link.alias || link.short_code || "",
        alias: link.alias || "",
        original_url: link.original_url || "",
        og_title: link.og_title || "",
        og_desc: link.og_desc || "",
        og_image: link.og_image || "",
        link_type: link.link_type || "direct",
        video_url: link.video_url || "",
        video_overlay_text: link.video_overlay_text || "",
        domain_hostname: link.domain_hostname || null,
        created_at: link.created_at || null,
        workspace_id: link.workspace_id || null,
      }),
    ),
  };
}

async function resolveWorkspaceSelection(
  database,
  user,
  { ensureOwnerWorkspace = true } = {},
) {
  if (!database || !user?.id) return null;
  const rawMemberships = await database.listWorkspaceMembershipsForIdentity(
    user.id,
    user.email,
  );
  const normalizedEmail = String(user.email || "")
    .trim()
    .toLowerCase();
  const normalizedMemberships = [];

  for (const rawMembership of rawMemberships) {
    const workspace = rawMembership?.workspaces || null;
    if (!workspace) continue;
    let member = buildWorkspaceMemberResponse(rawMembership);
    const shouldBindUser =
      !member.user_id && normalizedEmail && member.email === normalizedEmail;
    if (
      shouldBindUser ||
      member.display_name !== (user.name || member.display_name)
    ) {
      member = buildWorkspaceMemberResponse(
        (await database.updateWorkspaceMember(member.id, {
          user_id: shouldBindUser ? user.id : member.user_id,
          display_name: user.name || member.display_name,
          status: member.status,
          joined_at: member.joined_at,
        })) || rawMembership,
      );
    }
    normalizedMemberships.push({ workspace, member });
  }

  const activeJoined = normalizedMemberships.find(
    (item) =>
      item.member.status === "active" &&
      Number(item.workspace?.owner_user_id || 0) !== Number(user.id),
  );
  const activeOwned = normalizedMemberships.find(
    (item) =>
      item.member.status === "active" &&
      Number(item.workspace?.owner_user_id || 0) === Number(user.id),
  );
  const pendingJoined = normalizedMemberships.find(
    (item) =>
      item.member.status === "pending" &&
      Number(item.workspace?.owner_user_id || 0) !== Number(user.id),
  );

  let selected = activeJoined || pendingJoined || activeOwned || null;
  if (!selected && ensureOwnerWorkspace) {
    let workspace = await database.getWorkspaceByOwnerUserId(user.id);
    if (!workspace) {
      workspace = await database.createWorkspace(
        user.id,
        buildDefaultWorkspaceName(user),
      );
    } else if (!workspace.name) {
      workspace =
        (await database.updateWorkspace(workspace.id, {
          name: buildDefaultWorkspaceName(user),
        })) || workspace;
    }
    const ownerMember = await database.upsertWorkspaceMember(workspace.id, {
      user_id: user.id,
      email: normalizedEmail,
      display_name: user.name || normalizedEmail.split("@")[0] || "Owner",
      role: "owner",
      status: "active",
      invited_by: user.id,
      joined_at: new Date().toISOString(),
    });
    selected = {
      workspace,
      member: buildWorkspaceMemberResponse(ownerMember),
    };
  }
  if (!selected) return null;
  return {
    workspace: selected.workspace,
    membership: selected.member,
  };
}

function buildTeamWorkspacePayload(context, user) {
  const membership = context?.membership || null;
  const isPendingInvite =
    membership?.status === "pending" && membership?.role !== "owner";
  const visibleMembers = isPendingInvite
    ? (context?.members || []).filter((member) => member.role === "owner")
    : context?.members || [];
  return {
    workspace: {
      id: context.workspace.id,
      owner_user_id: context.workspace.owner_user_id,
      name: context.workspace.name,
      seat_limit: getWorkspaceSeatLimitForUser(user),
    },
    membership,
    members: visibleMembers,
    templates: isPendingInvite ? [] : context.templates || [],
    source_links: isPendingInvite ? [] : context.sourceLinks || [],
    invitation_pending: isPendingInvite,
  };
}

function buildShopeeAppLinkUrl(originalUrl) {
  const webUrl = String(originalUrl || "").trim();
  if (!webUrl) return "";
  return `shopeevn://reactPath?navigate_url=${encodeURIComponent(webUrl)}&path=${encodeURIComponent("shopee/TRANSFER_PAGE")}&tab=buy&use_deeplink=1&version=1`;
}

function buildShopeeAndroidIntentUrl(originalUrl) {
  try {
    const url = new URL(String(originalUrl || "").trim());
    const hostname = url.hostname.toLowerCase();
    if (hostname !== "shopee.vn" && !hostname.endsWith(".shopee.vn")) {
      return "";
    }

    let appPath = `${hostname}${url.pathname}`;
    const pathname = url.pathname || "";
    const productPathMatch = pathname.match(
      /^\/(?:universal-link\/)?product\/(\d+)\/(\d+)/i,
    );
    const legacyProductMatch = pathname.match(/-i\.(\d+)\.(\d+)/i);

    if (productPathMatch) {
      appPath = `shopee.vn/opaanlp/${productPathMatch[1]}/${productPathMatch[2]}`;
    } else if (legacyProductMatch) {
      appPath = `shopee.vn/opaanlp/${legacyProductMatch[1]}/${legacyProductMatch[2]}`;
    }

    const query = new URLSearchParams(url.searchParams);
    if (appPath.includes("/opaanlp/")) {
      query.set("__mobile__", "1");
    }

    const queryString = query.toString();
    return `intent://${appPath}${queryString ? `?${queryString}` : ""}#Intent;scheme=https;package=${SHOPEE_ANDROID_PACKAGE};end;`;
  } catch {
    return "";
  }
}

function buildShopeeIosInAppWebUrl(originalUrl) {
  try {
    const webUrl = String(originalUrl || "").trim();
    if (!webUrl) return "";

    const url = new URL(webUrl);
    const hostname = url.hostname.toLowerCase();
    if (hostname !== "shopee.vn" && !hostname.endsWith(".shopee.vn")) {
      return "";
    }

    const pathname = url.pathname || "";
    const productPathMatch = pathname.match(
      /^\/(?:universal-link\/)?product\/(\d+)\/(\d+)/i,
    );
    const legacyProductMatch = pathname.match(/-i\.(\d+)\.(\d+)/i);
    const opaanlpMatch = pathname.match(/^\/opaanlp\/(\d+)\/(\d+)/i);

    const shopId =
      productPathMatch?.[1] ||
      legacyProductMatch?.[1] ||
      opaanlpMatch?.[1] ||
      "";
    const itemId =
      productPathMatch?.[2] ||
      legacyProductMatch?.[2] ||
      opaanlpMatch?.[2] ||
      "";

    if (!shopId || !itemId) {
      return webUrl;
    }

    const query = new URLSearchParams(url.searchParams);
    query.set("__mobile__", "1");
    const queryString = query.toString();

    return `https://shopee.vn/opaanlp/${shopId}/${itemId}${queryString ? `?${queryString}` : ""}`;
  } catch {
    return "";
  }
}

function buildDirectLaunchConfig(targetUrl) {
  const normalizedTargetUrl = String(targetUrl || "").trim();
  const launchInfo = detectPlatformDeep(normalizedTargetUrl, "ios");
  const directWebUrl = launchInfo.fallback || normalizedTargetUrl || "";
  const isShopee = launchInfo.platform_name === "shopee";
  const isTikTok = launchInfo.platform_name === "tiktok";
  const directIosFbUrl = isShopee
    ? buildShopeeIosInAppWebUrl(directWebUrl) || directWebUrl
    : directWebUrl;
  const directAppUrl = isShopee
    ? buildShopeeAppLinkUrl(directWebUrl)
    : launchInfo.deeplink || directWebUrl;
  const directIosUrl = isShopee
    ? directWebUrl
    : launchInfo.deeplink_ios || directAppUrl || directWebUrl;
  const directAndroidUrl = isShopee
    ? directWebUrl
    : launchInfo.deeplink_android || directAppUrl || directWebUrl;

  return {
    target_url: normalizedTargetUrl,
    direct_platform: launchInfo.platform_name || "generic",
    direct_web_url: directWebUrl,
    direct_app_url: directAppUrl,
    direct_ios_url: directIosUrl,
    direct_ios_fb_url: directIosFbUrl,
    direct_ios_browser_url: directWebUrl,
    direct_android_url: directAndroidUrl,
    direct_android_browser_url: isTikTok
      ? buildTikTokVRedirectUrl(directWebUrl)
      : directAndroidUrl,
    direct_android_intent_url: isShopee
      ? buildShopeeAndroidIntentUrl(directWebUrl)
      : "",
    direct_android_package: isShopee
      ? SHOPEE_ANDROID_PACKAGE
      : isTikTok
        ? TIKTOK_ANDROID_PACKAGE
        : "",
  };
}

function buildOverlayLaunchConfig(targetUrl) {
  const config = buildDirectLaunchConfig(targetUrl);
  if (config.direct_platform === 'shopee') {
    return {
      ...config,
      direct_ios_browser_url:
        config.direct_ios_fb_url || config.direct_ios_browser_url,
    };
  }
  if (config.direct_platform === "tiktok") {
    const isTikTokProductTarget = isTikTokProductUrl(config.direct_web_url);
    const preferredIosUrl = isTikTokProductTarget
      ? config.direct_web_url
      : config.direct_ios_url || config.direct_app_url || config.direct_web_url;
    return {
      ...config,
      direct_ios_fb_url: preferredIosUrl,
      direct_ios_browser_url: config.direct_web_url,
    };
  }
  return config;
}

function applyArticleFunnelStageDirectOverrides(
  stage,
  launchConfig,
  rawConfig,
) {
  const normalizedStageKey = normalizeArticleFunnelStageKey(
    stage?.stage_key || "",
  );
  const config =
    launchConfig && typeof launchConfig === "object" ? { ...launchConfig } : {};
  const sourceConfig =
    rawConfig && typeof rawConfig === "object" ? rawConfig : {};
  const overlay =
    sourceConfig.overlay && typeof sourceConfig.overlay === "object"
      ? sourceConfig.overlay
      : {};
  const persistedTikTokIosFbTarget = String(
    config.direct_ios_fb_url || "",
  ).trim();
  const persistedTikTokIosFbOverride =
    /^https:\/\/(?:www\.)?(?:tiktokv\.com|vt\.tiktok\.com|vm\.tiktok\.com)(?:\/|$)/i.test(
      persistedTikTokIosFbTarget,
    ) ? persistedTikTokIosFbTarget : "";

  if (normalizedStageKey === "20s" && config.direct_platform === "tiktok") {
    const canonicalTikTokTarget = String(
      config.direct_web_url || config.target_url || "",
    ).trim();
    const hasCanonicalTikTokProduct = isTikTokProductUrl(
      canonicalTikTokTarget,
    );
    const explicitIosOverride = String(
      sourceConfig.popup20sIosFbUrl ||
        sourceConfig.popup_20s_ios_fb_url ||
        "",
    ).trim();
    const iosInAppOverride = String(
      hasCanonicalTikTokProduct
        ? ""
        : explicitIosOverride || persistedTikTokIosFbOverride,
    ).trim();
    const autoWrappedOneLink = buildTikTokPopup20sOneLink(
      canonicalTikTokTarget,
    );
    if (iosInAppOverride || autoWrappedOneLink || canonicalTikTokTarget) {
      config.direct_ios_fb_url = buildTikTokIosFacebookRedirectUrl(
          iosInAppOverride || config.direct_web_url || autoWrappedOneLink,
        );
    }
    const explicitAndroidBrowserOverride = String(
      sourceConfig.popup20sAndroidUrl ||
        sourceConfig.popup_20s_android_url ||
        "",
    ).trim();
    if (explicitAndroidBrowserOverride) {
      config.direct_ios_browser_url = explicitAndroidBrowserOverride;
    }
    if (autoWrappedOneLink) {
      const androidTikTokTarget =
        explicitAndroidBrowserOverride || autoWrappedOneLink;
      config.direct_android_url = androidTikTokTarget;
      const browserTikTokTarget =
        explicitAndroidBrowserOverride ||
        iosInAppOverride ||
        persistedTikTokIosFbOverride ||
        config.direct_web_url ||
        config.target_url || "";
      config.direct_android_browser_url =
        explicitAndroidBrowserOverride ||
        buildTikTokVRedirectUrl(browserTikTokTarget);
    } else if (explicitAndroidBrowserOverride) {
      config.direct_android_url = explicitAndroidBrowserOverride;
      config.direct_android_browser_url = explicitAndroidBrowserOverride;
    }
  }

  if (normalizedStageKey === "3s" && config.direct_platform === "shopee") {
    const iosInAppOverride = String(
      sourceConfig.popup3sIosFbUrl ||
        sourceConfig.popup_3s_ios_fb_url ||
        overlay.popup_3s_ios_fb_url ||
        "",
    ).trim();
    const androidOverride = String(
      sourceConfig.popup3sAndroidUrl ||
        sourceConfig.popup_3s_android_url ||
        overlay.popup_3s_android_url ||
        "",
    ).trim();
    const persistedShopeeTrackingUrl = /^https:\/\/(?:www\.)?shopee\.vn\/opaanlp\//i.test(
      String(config.direct_ios_fb_url || '').trim(),
    )
      ? String(config.direct_ios_fb_url || '').trim()
      : '';
    const effectiveIosTrackingUrl =
      iosInAppOverride || persistedShopeeTrackingUrl;
    if (effectiveIosTrackingUrl) {
      config.direct_ios_fb_url = effectiveIosTrackingUrl;
      config.direct_ios_browser_url = effectiveIosTrackingUrl;
    }
    if (androidOverride) {
      config.direct_android_url = androidOverride;
      config.direct_android_intent_url =
        buildShopeeAndroidIntentUrl(androidOverride) ||
        config.direct_android_intent_url;
    }
  }

  return config;
}

function decodeHtmlEntities(input = "") {
  return String(input || "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ");
}

function collapseWhitespace(input = "") {
  return String(input || "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtmlTags(input = "") {
  return collapseWhitespace(
    decodeHtmlEntities(String(input || "").replace(/<[^>]+>/g, " ")),
  );
}

function normalizeImportSourceUrl(input = "") {
  const raw = String(input || "").trim();
  if (!raw) return "";
  try {
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(normalized);
    if (!/^https?:$/i.test(parsed.protocol)) return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

const ARTICLE_FUNNEL_IMPORT_USER_AGENTS = {
  mobile:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  desktop:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Safari/537.36",
};

async function fetchArticleFunnelImportPayload(sourceUrl, fetchImpl = fetch) {
  let lastStatus = 0;
  for (const userAgent of [
    ARTICLE_FUNNEL_IMPORT_USER_AGENTS.mobile,
    ARTICLE_FUNNEL_IMPORT_USER_AGENTS.desktop,
  ]) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetchImpl(sourceUrl, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "user-agent": userAgent,
          accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "accept-language": "vi,en-US;q=0.9,en;q=0.8",
        },
      });
      lastStatus = Number(response?.status || 0) || lastStatus;
      if (!response?.ok) continue;

      const finalUrl =
        normalizeImportSourceUrl(response.url || sourceUrl) || sourceUrl;
      const item = extractArticleFunnelImportPayload(
        await response.text(),
        finalUrl,
      );
      if (
        item.title !== "Article preview" ||
        item.description ||
        item.blocks.length
      ) {
        return { item, status: lastStatus };
      }
    } catch (_) {
      // Try the desktop representation when the mobile request cannot be read.
    } finally {
      clearTimeout(timeout);
    }
  }
  return { item: null, status: lastStatus };
}

function absolutizeImportedUrl(candidate = "", baseUrl = "") {
  const raw = decodeHtmlEntities(String(candidate || "").trim());
  if (!raw || raw.startsWith("data:") || raw.startsWith("blob:")) return "";
  try {
    return new URL(raw, baseUrl).toString();
  } catch {
    return "";
  }
}

function extractAttributeValue(fragment = "", attributeName = "") {
  if (!fragment || !attributeName) return "";
  const pattern = new RegExp(
    `${attributeName}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s"'=<>` + "`" + `]+))`,
    "i",
  );
  const match = String(fragment || "").match(pattern);
  return decodeHtmlEntities(
    (match && (match[2] || match[3] || match[4] || "")) || "",
  ).trim();
}

function extractMetaContents(html = "", keys = []) {
  const normalizedKeys = new Set(
    (Array.isArray(keys) ? keys : []).map((key) =>
      String(key || "")
        .trim()
        .toLowerCase(),
    ),
  );
  if (!normalizedKeys.size) return [];
  const matches = [];
  const metaRegex = /<meta\b[^>]*>/gi;
  for (const tag of String(html || "").match(metaRegex) || []) {
    const property = extractAttributeValue(tag, "property").toLowerCase();
    const name = extractAttributeValue(tag, "name").toLowerCase();
    if (!normalizedKeys.has(property) && !normalizedKeys.has(name)) continue;
    const content = extractAttributeValue(tag, "content");
    if (content) matches.push(content);
  }
  return matches;
}

function dedupeUrls(values = []) {
  const seen = new Set();
  const items = [];
  for (const value of Array.isArray(values) ? values : []) {
    const normalized = String(value || "").trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    items.push(normalized);
  }
  return items;
}

function pickImportedAttributeValue(fragment = "", attributeNames = []) {
  for (const attributeName of Array.isArray(attributeNames)
    ? attributeNames
    : []) {
    const candidate = extractAttributeValue(fragment, attributeName);
    const normalized = String(candidate || "").trim();
    if (
      !normalized ||
      normalized.startsWith("data:") ||
      normalized.startsWith("blob:")
    ) {
      continue;
    }
    return normalized;
  }
  return "";
}

function extractLikelyArticleContentHtml(html = "") {
  const safeHtml = String(html || "");
  const patterns = [
    /<div[^>]+class="[^"]*entry-content[^"]*wp-block-post-content[^"]*"[^>]*>([\s\S]*?)(?=<div[^>]+class="[^"]*wp-block-template-part[^"]*"|<\/main>)/i,
    /<div[^>]+class="[^"]*wp-block-post-content[^"]*"[^>]*>([\s\S]*?)(?=<div[^>]+class="[^"]*wp-block-template-part[^"]*"|<\/main>)/i,
    /<article\b[^>]*>([\s\S]*?)<\/article>/i,
    /<main\b[^>]*>([\s\S]*?)<\/main>/i,
  ];
  for (const pattern of patterns) {
    const match = safeHtml.match(pattern);
    const snippet = String(match?.[1] || "").trim();
    if (snippet) return snippet;
  }
  return "";
}

function extractArticleParagraphs(html = "") {
  const paragraphs = [];
  const paragraphRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  for (const match of String(html || "").matchAll(paragraphRegex)) {
    const text = collapseWhitespace(stripHtmlTags(match[1] || ""));
    if (text) paragraphs.push(text);
  }
  return paragraphs;
}

function isWeakImportDescription(input = "") {
  const normalized = collapseWhitespace(
    String(input || "").trim(),
  ).toLowerCase();
  if (!normalized) return true;
  if (normalized.length < 24) return true;
  return /^(c[aậ]p nh[aậ]t|update|tin m[oớ]i)$/i.test(normalized);
}

function detectImportedSensitiveMediaType(
  html = "",
  block = "",
  blockIndex = 0,
  fallbackType = "image",
) {
  const safeHtml = String(html || "");
  const safeBlock = String(block || "");
  const normalizedType = String(fallbackType || "image")
    .trim()
    .toLowerCase();
  if (!safeBlock) return normalizedType;
  const start = Math.max(0, Number(blockIndex) - 420);
  const end = Math.min(
    safeHtml.length,
    Number(blockIndex) + safeBlock.length + 420,
  );
  const nearby = safeHtml.slice(start, end).toLowerCase();
  const sensitiveHints =
    normalizedType === "video"
      ? [
          "sensitive-video-wrapper",
          'data-sensitive-kind="video"',
          "video nhạy cảm",
          "video nhay cam",
        ]
      : [
          "sensitive-image-wrapper",
          'data-sensitive-kind="image"',
          "hình ảnh nhạy cảm",
          "hinh anh nhay cam",
          "ảnh nhạy cảm",
          "anh nhay cam",
        ];
  const sharedHints = [
    "reveal-button",
    "data-reveal-sensitive",
    "reveal-btn",
    "sensitive-wrap",
  ];
  if (
    sensitiveHints.some((hint) => nearby.includes(hint)) ||
    sharedHints.some((hint) => nearby.includes(hint))
  ) {
    return normalizedType === "video" ? "sensitive-video" : "sensitive-image";
  }
  return normalizedType;
}

function isImportedVideoEmbedUrl(candidate = "") {
  const normalized = String(candidate || "").trim();
  if (!normalized) return false;
  try {
    const parsed = new URL(normalized);
    const hostname = String(parsed.hostname || "").toLowerCase();
    const pathname = String(parsed.pathname || "").toLowerCase();
    return (
      (hostname === "player.vimeo.com" && pathname.startsWith("/video/")) ||
      ((hostname === "www.youtube.com" || hostname === "youtube.com") &&
        pathname.startsWith("/embed/")) ||
      (hostname === "www.youtube-nocookie.com" &&
        pathname.startsWith("/embed/"))
    );
  } catch {
    return false;
  }
}

function extractOrderedArticleMedia(html = "", baseUrl = "") {
  const items = [];
  const pushItem = (type, src, caption = "") => {
    const absoluteSrc = absolutizeImportedUrl(src, baseUrl);
    if (!absoluteSrc) return;
    items.push({
      type,
      src: absoluteSrc,
      caption: stripHtmlTags(caption),
    });
  };

  const iframeRegex = /<iframe\b[^>]*>/gi;
  for (const match of String(html || "").matchAll(iframeRegex)) {
    const tag = String(match?.[0] || "");
    const src = pickImportedAttributeValue(tag, ["src", "data-src"]);
    const absoluteSrc = absolutizeImportedUrl(src, baseUrl);
    if (!isImportedVideoEmbedUrl(absoluteSrc)) continue;
    pushItem("video-embed", absoluteSrc);
  }

  const videoBlockRegex = /<video\b[\s\S]*?<\/video>/gi;
  for (const match of String(html || "").matchAll(videoBlockRegex)) {
    const block = String(match?.[0] || "");
    const directSrc = pickImportedAttributeValue(block, ["src", "data-src"]);
    const sourceSrc = extractAttributeValue(block, "poster");
    const nestedSourceMatch = block.match(/<source\b[^>]*>/i);
    const nestedSrc = nestedSourceMatch
      ? pickImportedAttributeValue(nestedSourceMatch[0], ["src", "data-src"])
      : "";
    pushItem(
      detectImportedSensitiveMediaType(
        html,
        block,
        Number(match?.index || 0),
        "video",
      ),
      directSrc || nestedSrc,
      sourceSrc,
    );
  }

  const imgRegex = /<img\b[^>]*>/gi;
  for (const match of String(html || "").matchAll(imgRegex)) {
    const tag = String(match?.[0] || "");
    const width = Number.parseInt(extractAttributeValue(tag, "width"), 10) || 0;
    const height =
      Number.parseInt(extractAttributeValue(tag, "height"), 10) || 0;
    const rawClass = String(
      extractAttributeValue(tag, "class") || "",
    ).toLowerCase();
    const rawAlt = String(
      extractAttributeValue(tag, "alt") || "",
    ).toLowerCase();
    const src = pickImportedAttributeValue(tag, [
      "data-src",
      "data-original",
      "src",
    ]);
    const normalizedSrc = String(src || "").toLowerCase();
    if (
      (width > 0 && width < 120) ||
      (height > 0 && height < 120) ||
      /(?:logo|avatar|emoji|gravatar|icon|site-icon|favicon)/.test(
        `${rawClass} ${rawAlt} ${normalizedSrc}`,
      )
    ) {
      continue;
    }
    const alt = extractAttributeValue(tag, "alt");
    pushItem(
      detectImportedSensitiveMediaType(
        html,
        tag,
        Number(match?.index || 0),
        "image",
      ),
      src,
      alt,
    );
  }

  return dedupeUrls(
    items.map((item) => JSON.stringify(item)).map((serialized) => serialized),
  ).map((serialized) => JSON.parse(serialized));
}

function extractArticleFunnelImportPayload(html = "", baseUrl = "") {
  const safeHtml = String(html || "");
  const contentHtml = extractLikelyArticleContentHtml(safeHtml) || safeHtml;
  const titleMatch = safeHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title =
    collapseWhitespace(
      decodeHtmlEntities(
        extractMetaContents(safeHtml, ["og:title", "twitter:title"])[0] ||
          (titleMatch ? titleMatch[1] : ""),
      ),
    ) || "Article preview";
  const rawDescription =
    collapseWhitespace(
      decodeHtmlEntities(
        extractMetaContents(safeHtml, [
          "description",
          "og:description",
          "twitter:description",
        ])[0] || "",
      ),
    ) || "";
  const contentParagraphs = extractArticleParagraphs(contentHtml);
  const description = isWeakImportDescription(rawDescription)
    ? String(contentParagraphs[0] || rawDescription || "").trim()
    : rawDescription;

  const metaImages = extractMetaContents(safeHtml, [
    "og:image",
    "twitter:image",
    "og:image:url",
  ]).map((value) => absolutizeImportedUrl(value, baseUrl));
  const metaVideos = extractMetaContents(safeHtml, [
    "og:video",
    "og:video:url",
    "twitter:player:stream",
  ]).map((value) => absolutizeImportedUrl(value, baseUrl));
  const orderedMedia = extractOrderedArticleMedia(contentHtml, baseUrl);
  const fallbackOrderedMedia =
    contentHtml === safeHtml
      ? []
      : extractOrderedArticleMedia(safeHtml, baseUrl);
  const videos = dedupeUrls([
    ...orderedMedia
      .filter((item) => item.type === "video")
      .map((item) => item.src),
    ...orderedMedia
      .filter((item) => item.type === "video-embed")
      .map((item) => item.src),
    ...fallbackOrderedMedia
      .filter((item) => item.type === "video")
      .map((item) => item.src),
    ...fallbackOrderedMedia
      .filter((item) => item.type === "video-embed")
      .map((item) => item.src),
    ...metaVideos,
  ]);
  const images = dedupeUrls([
    ...orderedMedia
      .filter((item) => item.type === "image")
      .map((item) => item.src),
    ...fallbackOrderedMedia
      .filter((item) => item.type === "image")
      .map((item) => item.src),
    ...metaImages,
  ]);

  const blocks = [];
  const seen = new Set();
  for (const media of orderedMedia) {
    const key = `${media.type}:${media.src}`;
    if (!media.src || seen.has(key)) continue;
    seen.add(key);
    blocks.push({
      type: media.type,
      src: media.src,
      caption: media.caption || "",
      text: "",
    });
    if (blocks.length >= 8) break;
  }
  if (!blocks.length) {
    videos
      .slice(0, 2)
      .forEach((src) =>
        blocks.push({ type: "video", src, caption: "", text: "" }),
      );
    images
      .slice(0, 6 - blocks.length)
      .forEach((src) =>
        blocks.push({ type: "image", src, caption: "", text: "" }),
      );
  }

  return {
    reference_source_url: baseUrl,
    title,
    description,
    share_image: String(images[0] || metaImages[0] || "").trim(),
    blocks,
    image_count: images.length,
    video_count: videos.length,
  };
}

const ARTICLE_FUNNEL_PREVIEW_TOKEN_TTL_MS = 7 * 24 * 3600 * 1000;
const ARTICLE_FUNNEL_POPUP_TEST_TOKEN_TTL_MS = 24 * 3600 * 1000;
const ARTICLE_FUNNEL_PUBLISHED_SNAPSHOT_TOKEN_TTL_MS =
  5 * 365 * 24 * 3600 * 1000;
const ARTICLE_FUNNEL_SNAPSHOT_QUERY_KEY = "afs";
const localArticleFunnelPreviewTokens = new Map();

function createArticleFunnelPreviewLinkToken(payload) {
  if (process.env.NODE_ENV === "production") {
    return encodeArticleFunnelPreviewToken(payload);
  }
  const token = `p_${nanoid(14)}`;
  localArticleFunnelPreviewTokens.set(token, payload);
  const now = Date.now();
  for (const [candidate, cachedPayload] of localArticleFunnelPreviewTokens) {
    if (Number(cachedPayload?.exp || 0) < now) {
      localArticleFunnelPreviewTokens.delete(candidate);
    }
  }
  return token;
}

function resolveArticleFunnelPreviewToken(token) {
  const cachedPayload = localArticleFunnelPreviewTokens.get(
    String(token || ""),
  );
  if (cachedPayload) {
    if (Number(cachedPayload.exp || 0) < Date.now()) {
      localArticleFunnelPreviewTokens.delete(String(token || ""));
      throw new Error("PREVIEW_TOKEN_EXPIRED");
    }
    return cachedPayload;
  }
  return decodeArticleFunnelPreviewToken(token);
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(input) {
  const normalized = String(input || "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const padLength = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(padLength), "base64");
}

function signArticleFunnelPreviewBuffer(buffer) {
  return crypto.createHmac("sha256", JWT_SECRET).update(buffer).digest();
}

function signArticleFunnelPopupTestBuffer(buffer) {
  return crypto.createHmac("sha256", JWT_SECRET).update(buffer).digest();
}

function encodeArticleFunnelPreviewToken(payload) {
  const jsonBuffer = Buffer.from(JSON.stringify(payload), "utf8");
  const compressed = zlib.deflateRawSync(jsonBuffer);
  const signature = signArticleFunnelPreviewBuffer(compressed);
  return `${base64UrlEncode(compressed)}.${base64UrlEncode(signature)}`;
}

function decodeArticleFunnelPreviewToken(token) {
  const [payloadPart, signaturePart] = String(token || "").split(".");
  if (!payloadPart || !signaturePart) {
    throw new Error("INVALID_PREVIEW_TOKEN");
  }
  const compressed = base64UrlDecode(payloadPart);
  const signature = base64UrlDecode(signaturePart);
  const expectedSignature = signArticleFunnelPreviewBuffer(compressed);
  if (
    signature.length !== expectedSignature.length ||
    !crypto.timingSafeEqual(signature, expectedSignature)
  ) {
    throw new Error("INVALID_PREVIEW_SIGNATURE");
  }
  const inflated = zlib.inflateRawSync(compressed);
  const payload = JSON.parse(inflated.toString("utf8"));
  if (!payload || typeof payload !== "object") {
    throw new Error("INVALID_PREVIEW_PAYLOAD");
  }
  if (Number(payload.exp || 0) < Date.now()) {
    throw new Error("PREVIEW_TOKEN_EXPIRED");
  }
  return payload;
}

function buildArticleFunnelPublishedSnapshotPayload({
  config,
  routeSlug,
  domainHostname,
  expiresAt = Date.now() + ARTICLE_FUNNEL_PUBLISHED_SNAPSHOT_TOKEN_TTL_MS,
} = {}) {
  return {
    v: 2,
    exp: Number(expiresAt || 0),
    route_slug: String(routeSlug || "").trim(),
    domain_hostname: normalizeDomainHost(domainHostname),
    config:
      config && typeof config === "object" && !Array.isArray(config)
        ? config
        : {},
  };
}

function appendArticleFunnelSnapshotToken(rawUrl = "", snapshotToken = "") {
  const normalizedUrl = String(rawUrl || "").trim();
  const normalizedToken = String(snapshotToken || "").trim();
  if (!normalizedUrl || !normalizedToken) return normalizedUrl;
  try {
    const url = new URL(normalizedUrl, BASE_URL);
    url.searchParams.set(ARTICLE_FUNNEL_SNAPSHOT_QUERY_KEY, normalizedToken);
    if (
      normalizedUrl.startsWith("/") &&
      normalizeDomainHost(url.origin) === normalizeDomainHost(BASE_URL)
    ) {
      return `${url.pathname}${url.search}${url.hash}`;
    }
    return url.toString();
  } catch {
    const joiner = normalizedUrl.includes("?") ? "&" : "?";
    return `${normalizedUrl}${joiner}${ARTICLE_FUNNEL_SNAPSHOT_QUERY_KEY}=${encodeURIComponent(normalizedToken)}`;
  }
}

function getArticleFunnelSnapshotTokenFromRequest(req) {
  return String(req?.query?.[ARTICLE_FUNNEL_SNAPSHOT_QUERY_KEY] || "").trim();
}

function decodeArticleFunnelPublishedSnapshotFromRequest(
  req,
  expectedRouteSlug = "",
) {
  const token = getArticleFunnelSnapshotTokenFromRequest(req);
  if (!token) return null;
  try {
    const payload = decodeArticleFunnelPreviewToken(token);
    const payloadRouteSlug = String(payload?.route_slug || "").trim();
    const normalizedExpectedSlug = String(expectedRouteSlug || "").trim();
    if (
      normalizedExpectedSlug &&
      payloadRouteSlug &&
      payloadRouteSlug !== normalizedExpectedSlug
    ) {
      return null;
    }
    return {
      route_slug: payloadRouteSlug,
      domain_hostname: normalizeDomainHost(payload?.domain_hostname),
      config_json:
        payload?.config && typeof payload.config === "object"
          ? payload.config
          : {},
      snapshot_token: token,
      snapshot_source: "query",
    };
  } catch {
    return null;
  }
}

function encodeArticleFunnelPopupTestToken(payload) {
  const jsonBuffer = Buffer.from(JSON.stringify(payload), "utf8");
  const signature = signArticleFunnelPopupTestBuffer(jsonBuffer);
  return `${base64UrlEncode(jsonBuffer)}.${base64UrlEncode(signature)}`;
}

function decodeArticleFunnelPopupTestToken(token) {
  const [payloadPart, signaturePart] = String(token || "").split(".");
  if (!payloadPart || !signaturePart) {
    throw new Error("INVALID_POPUP_TEST_TOKEN");
  }
  const jsonBuffer = base64UrlDecode(payloadPart);
  const signature = base64UrlDecode(signaturePart);
  const expectedSignature = signArticleFunnelPopupTestBuffer(jsonBuffer);
  if (
    signature.length !== expectedSignature.length ||
    !crypto.timingSafeEqual(signature, expectedSignature)
  ) {
    throw new Error("INVALID_POPUP_TEST_SIGNATURE");
  }
  const payload = JSON.parse(jsonBuffer.toString("utf8"));
  if (!payload || typeof payload !== "object") {
    throw new Error("INVALID_POPUP_TEST_PAYLOAD");
  }
  if (Number(payload.exp || 0) < Date.now()) {
    throw new Error("POPUP_TEST_TOKEN_EXPIRED");
  }
  return payload;
}

function normalizeArticleFunnelBlocks(blocks) {
  const allowedTypes = new Set([
    "image",
    "video",
    "video-embed",
    "sensitive-image",
    "sensitive-video",
    "paragraph",
  ]);
  if (!Array.isArray(blocks)) return [];
  return blocks
    .map((block) => {
      const type = allowedTypes.has(String(block?.type || ""))
        ? String(block.type)
        : "image";
      return {
        type,
        text: String(block?.text || ""),
        src:
          type === "video-embed"
            ? normalizeArticleFunnelVideoEmbedUrl(block?.src || "")
            : String(block?.src || "").trim(),
        caption: String(block?.caption || "").trim(),
      };
    })
    .filter((block) => block.type === "paragraph" || block.src);
}

function normalizeArticleFunnelVideoEmbedUrl(input = "") {
  const rawUrl = String(input || "").trim();
  if (!rawUrl) return "";
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return "";
  }
  if (!/^https?:$/.test(url.protocol)) return "";
  const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  const isYouTube = hostname === "youtube.com" || hostname === "m.youtube.com" || hostname === "youtu.be";
  if (isYouTube) {
    let videoId = "";
    if (hostname === "youtu.be") {
      videoId = url.pathname.split("/").filter(Boolean)[0] || "";
    } else if (url.pathname === "/watch") {
      videoId = url.searchParams.get("v") || "";
    } else if (url.pathname.startsWith("/shorts/")) {
      videoId = url.pathname.split("/")[2] || "";
    } else if (url.pathname.startsWith("/embed/")) {
      videoId = url.pathname.split("/")[2] || "";
    }
    videoId = videoId.replace(/[^a-zA-Z0-9_-]/g, "");
    return videoId ? `https://www.youtube.com/embed/${videoId}` : "";
  }
  const isFacebook =
    hostname === "facebook.com" ||
    hostname === "m.facebook.com" ||
    hostname === "fb.watch";
  if (isFacebook) {
    return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
      url.toString(),
    )}&show_text=false`;
  }
  return url.toString();
}

function normalizeArticleFunnelPreviewSlug(input = "") {
  return (
    String(input || "")
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//i, "")
      .replace(/[\/_]+/g, "-")
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 90) || "article-preview"
  );
}

function normalizeArticleFunnelPreviewConfig(input, resolvedStages = null) {
  const config = input && typeof input === "object" ? input : {};
  const overlay =
    config.overlay && typeof config.overlay === "object" ? config.overlay : {};
  const enablePopup3s =
    config.enablePopup3s === false ||
    config.enablePopup3s === "false" ||
    overlay.popup_3s_enabled === false ||
    overlay.popup_3s_enabled === "false"
      ? false
      : true;
  const inputStages = Array.isArray(config.stages) ? config.stages : [];
  const stage3Candidate =
    inputStages.find((stage, index) => {
      const rawStageKey = String(stage?.stage_key || "").trim();
      return rawStageKey === "3s" || (!rawStageKey && index === 0);
    }) || null;
  const stage20Candidate =
    inputStages.find((stage, index) => {
      const rawStageKey = String(stage?.stage_key || "").trim();
      return (
        rawStageKey === "20s" ||
        rawStageKey === "5s" ||
        (!rawStageKey && index === 1)
      );
    }) || null;
  const stage300Candidate =
    inputStages.find((stage, index) => {
      const rawStageKey = String(stage?.stage_key || "").trim();
      return rawStageKey === "300s" || (!rawStageKey && index === 2);
    }) || null;
  const shareImage = String(
    config.share_image || config.shareImage || "",
  ).trim();
  const overlayImage = String(
    overlay.image ||
      overlay.popup_3s_image ||
      stage3Candidate?.overlay_image ||
      stage3Candidate?.image ||
      config.overlay_image ||
      config.overlayImage ||
      "",
  ).trim();
  const overlay20sImage = String(
    overlay.popup_20s_image ||
      overlay.popup_5s_image ||
      stage20Candidate?.overlay_image ||
      stage20Candidate?.image ||
      config.popup_20s_image ||
      config.overlay20sImage ||
      "",
  ).trim();
  const overlay300sImage = String(
    overlay.popup_300s_image ||
      stage300Candidate?.overlay_image ||
      stage300Candidate?.image ||
      config.popup_300s_image ||
      "",
  ).trim();
  const getOverlayImageForStage = (stageKey) => {
    if (stageKey === "20s") {
      return overlay20sImage || overlayImage || shareImage;
    }
    if (stageKey === "300s") {
      return overlay300sImage || overlayImage || shareImage;
    }
    return overlayImage || shareImage;
  };
  const normalizedStages =
    resolvedStages ||
    (inputStages.length
      ? inputStages.map((stage, index) => {
          const rawStageKey = String(stage?.stage_key || "").trim();
          const fallbackStageKey =
            index === 0 ? "3s" : index === 1 ? "20s" : "300s";
          const stageKey =
            rawStageKey === "5s" ? "20s" : rawStageKey || fallbackStageKey;
          const fallbackDelayMs =
            stageKey === "3s" ? 15000 : stageKey === "20s" ? 2000 : 300000;
          const parsedDelayMs = Number(stage?.delay_ms || 0) || 0;
          const delayMs =
            stageKey === "3s"
              ? 15000
              : stageKey === "20s"
                ? 2000
                : parsedDelayMs || fallbackDelayMs;
          return {
            ...stage,
            stage_key: stageKey,
            delay_ms: delayMs,
            overlay_image:
              String(stage?.overlay_image || "").trim() ||
              getOverlayImageForStage(stageKey),
          };
        })
      : [
          {
            stage_key: "3s",
            delay_ms: 15000,
            overlay_image: getOverlayImageForStage("3s"),
            ...buildOverlayLaunchConfig(
              overlay.popup_3s_url || config.baseUrl || "",
            ),
          },
          ...(overlay.popup_20s_url || overlay.popup_5s_url
            ? [
                {
                  stage_key: "20s",
                  delay_ms: 2000,
                  overlay_image: getOverlayImageForStage("20s"),
                  ...buildOverlayLaunchConfig(
                    overlay.popup_20s_url || overlay.popup_5s_url || "",
                  ),
                },
              ]
            : []),
          ...(overlay.popup_300s_url
            ? [
                {
                  stage_key: "300s",
                  delay_ms: 300000,
                  overlay_image: getOverlayImageForStage("300s"),
                  ...buildOverlayLaunchConfig(overlay.popup_300s_url || ""),
                },
              ]
            : []),
        ]);

  const shouldKeepArticleFunnelStage = (stage) => {
    const stageKey = String(stage?.stage_key || "").trim();
    const targetUrl = String(
      stage?.target_url ||
        stage?.direct_web_url ||
        stage?.direct_app_url ||
        stage?.direct_ios_url ||
        stage?.direct_android_url ||
        "",
    ).trim();
    if (!targetUrl) return false;
    if (stageKey === "3s") {
      if (!enablePopup3s) return false;
      return (
        String(stage?.direct_platform || "")
          .trim()
          .toLowerCase() === "shopee" || isShopeeUrl(targetUrl)
      );
    }
    return true;
  };

  const normalizedLabType =
    String(config.lab_type || config.labType || "news").trim() ===
    "movie_review"
      ? "movie_review"
      : "news";
  const normalizedReviewVideoUrl = normalizeArticleFunnelVideoEmbedUrl(
    config.review_video_url || config.reviewVideoUrl || "",
  );
  const normalizedBlocks = normalizeArticleFunnelBlocks(config.blocks);
  if (
    normalizedLabType === "movie_review" &&
    normalizedReviewVideoUrl &&
    !normalizedBlocks.some((block) => block.type === "video-embed")
  ) {
    normalizedBlocks.unshift({
      type: "video-embed",
      text: "",
      src: normalizedReviewVideoUrl,
      caption: "",
    });
  }

  return {
    lab_type: normalizedLabType,
    review_video_url: normalizedReviewVideoUrl,
    is_pinned: Boolean(config.is_pinned || config.isPinned),
    source_domain: String(
      config.sourceDomain || config.source_domain || "",
    ).trim(),
    slug: String(config.slug || "").trim(),
    reference_source_url: String(
      config.reference_source_url ||
        config.referenceSourceUrl ||
        config.original_url ||
        "",
    ).trim(),
    title: String(config.title || "").trim() || "Article preview",
    description: String(config.description || config.desc || "").trim(),
    enablePopup3s,
    popup_3s_url: String(config.popup_3s_url || config.popup3sUrl || overlay.popup_3s_url || config.baseUrl || "").trim(),
    popup_3s_ios_fb_url: String(config.popup_3s_ios_fb_url || config.popup3sIosFbUrl || overlay.popup_3s_ios_fb_url || "").trim(),
    popup_3s_android_url: String(config.popup_3s_android_url || config.popup3sAndroidUrl || overlay.popup_3s_android_url || "").trim(),
    popup_20s_url: String(config.popup_20s_url || config.popup20sUrl || overlay.popup_20s_url || overlay.popup_5s_url || "").trim(),
    popup_20s_ios_fb_url: String(config.popup_20s_ios_fb_url || config.popup20sIosFbUrl || overlay.popup_20s_ios_fb_url || "").trim(),
    popup_20s_android_url: String(config.popup_20s_android_url || config.popup20sAndroidUrl || overlay.popup_20s_android_url || "").trim(),
    popup_300s_url: String(config.popup_300s_url || config.popup300sUrl || overlay.popup_300s_url || "").trim(),
    share_image: shareImage,
    overlay_image: overlayImage,
    group_label: String(
      config.group_label || config.groupLabel || "Group facebook",
    ).trim(),
    group_url: String(config.group_url || config.groupUrl || "").trim(),
    backup_label: String(
      config.backup_label || config.backupLabel || "Page phu",
    ).trim(),
    backup_url: String(config.backup_url || config.backupUrl || "").trim(),
    blocks: normalizedBlocks,
    stages: normalizedStages
      .map((stage) => {
        const normalizedStageKey =
          String(stage.stage_key || "").trim() === "5s"
            ? "20s"
            : String(stage.stage_key || "").trim();
        const normalizedStage = {
          stage_key: normalizedStageKey,
          delay_ms:
            String(stage.stage_key || "").trim() === "5s" &&
            (Number(stage.delay_ms || 0) === 5000 ||
              Number(stage.delay_ms || 0) === 15000)
              ? 7000
              : Number(stage.delay_ms || 0) || 0,
          target_url: String(stage.target_url || "").trim(),
          overlay_image:
            String(stage.overlay_image || "").trim() ||
            getOverlayImageForStage(normalizedStageKey),
          direct_platform: String(stage.direct_platform || "generic").trim(),
          direct_web_url: String(stage.direct_web_url || "").trim(),
          direct_app_url: String(stage.direct_app_url || "").trim(),
          direct_ios_url: String(stage.direct_ios_url || "").trim(),
          direct_ios_fb_url: String(stage.direct_ios_fb_url || "").trim(),
          direct_ios_browser_url: String(
            stage.direct_ios_browser_url || "",
          ).trim(),
          direct_android_url: String(stage.direct_android_url || "").trim(),
          direct_android_browser_url: String(
            stage.direct_android_browser_url || "",
          ).trim(),
          direct_android_intent_url: String(
            stage.direct_android_intent_url || "",
          ).trim(),
          direct_android_package: String(
            stage.direct_android_package || "",
          ).trim(),
        };
        const stageWithDirectOverrides = applyArticleFunnelStageDirectOverrides(
          { stage_key: normalizedStageKey },
          normalizedStage,
          config,
        );
        if (
          normalizedStageKey === "20s" &&
          String(stageWithDirectOverrides.direct_platform || "")
            .trim()
            .toLowerCase() === "tiktok"
        ) {
          stageWithDirectOverrides.delay_ms = 2000;
        }
        return stageWithDirectOverrides;
      })
      .filter(shouldKeepArticleFunnelStage),
  };
}

async function resolveArticleFunnelConfig(rawConfig) {
  const baseConfig = normalizeArticleFunnelPreviewConfig(rawConfig);
  const resolvedStages = await Promise.all(
    (baseConfig.stages || []).map(async (stage) => {
      const candidateUrl =
        stage.target_url || stage.direct_web_url || stage.direct_app_url || "";
      let finalUrl = candidateUrl;
      try {
        const normalizedUrl =
          normalizeAffiliatePresetUrl(
            candidateUrl,
            inferAffiliatePlatformFromUrl(candidateUrl),
          ) ||
          normalizeAffiliatePresetUrl(candidateUrl) ||
          candidateUrl;
        if (
          inferAffiliatePlatformFromUrl(normalizedUrl) === "tiktok" &&
          isTikTokShortShareUrl(normalizedUrl)
        ) {
          finalUrl = String(normalizedUrl || candidateUrl).trim();
        } else {
          const health = await fetchAffiliateHealth(normalizedUrl);
          finalUrl = String(
            health?.final_url || normalizedUrl || candidateUrl,
          ).trim();
        }
      } catch {}
      return {
        stage_key: stage.stage_key,
        delay_ms: stage.delay_ms,
        ...applyArticleFunnelStageDirectOverrides(
          stage,
          buildOverlayLaunchConfig(finalUrl),
          rawConfig,
        ),
      };
    }),
  );
  return normalizeArticleFunnelPreviewConfig(rawConfig, resolvedStages);
}

function hasArticleFunnelStage(configInput, stageKey = "20s") {
  const normalizedStageKey = normalizeArticleFunnelStageKey(stageKey);
  const config =
    configInput && typeof configInput === "object"
      ? normalizeArticleFunnelPreviewConfig(configInput)
      : normalizeArticleFunnelPreviewConfig({});
  return (config.stages || []).some(
    (stage) =>
      normalizeArticleFunnelStageKey(stage?.stage_key || "") ===
      normalizedStageKey,
  );
}

function buildArticleFunnelPublicUrl(
  routeSlug,
  domainHostname,
  fallbackBaseUrl = BASE_URL,
) {
  const baseUrl = domainHostname
    ? `https://${domainHostname}`
    : fallbackBaseUrl;
  return buildShortUrl(baseUrl, encodeURIComponent(routeSlug || ""));
}

function buildArticleFunnelPublishedUrlWithSnapshot(
  routeSlug,
  domainHostname,
  fallbackBaseUrl = BASE_URL,
  snapshotToken = "",
) {
  if (!snapshotToken) {
    return buildArticleFunnelPublicUrl(
      routeSlug,
      domainHostname,
      fallbackBaseUrl,
    );
  }
  return appendArticleFunnelSnapshotToken(
    buildArticleFunnelPublicUrl(routeSlug, domainHostname, fallbackBaseUrl),
    snapshotToken,
  );
}

function buildArticleFunnelLaunchBasePath(routeSlug) {
  const normalizedSlug = encodeURIComponent(String(routeSlug || "").trim());
  return normalizedSlug ? `/${normalizedSlug}/launch` : "/launch";
}

function buildArticleFunnelBridgeBasePath(routeSlug) {
  const normalizedSlug = encodeURIComponent(String(routeSlug || "").trim());
  return normalizedSlug ? `/${normalizedSlug}/bridge` : "/bridge";
}

function buildArticleFunnelGoBasePath(routeSlug) {
  const normalizedSlug = encodeURIComponent(String(routeSlug || "").trim());
  return normalizedSlug ? `/${normalizedSlug}/go` : "/go";
}

function buildArticleFunnelPopupTestUrl(
  routeSlug,
  domainHostname,
  fallbackBaseUrl = BASE_URL,
  stageKey = "20s",
  expiresAt = Date.now() + ARTICLE_FUNNEL_POPUP_TEST_TOKEN_TTL_MS,
  snapshotToken = "",
) {
  const normalizedRouteSlug = String(routeSlug || "").trim();
  const normalizedStageKey = normalizeArticleFunnelStageKey(stageKey);
  if (!normalizedRouteSlug || !normalizedStageKey) return "";
  const publicUrl = buildArticleFunnelPublicUrl(
    normalizedRouteSlug,
    domainHostname,
    fallbackBaseUrl,
  );
  const token = encodeArticleFunnelPopupTestToken({
    v: 1,
    exp: expiresAt,
    route_slug: normalizedRouteSlug,
    stage_key: normalizedStageKey,
  });
  try {
    const url = new URL(publicUrl);
    url.searchParams.set("popup_test", normalizedStageKey);
    url.searchParams.set("popup_test_token", token);
    if (snapshotToken) {
      url.searchParams.set(ARTICLE_FUNNEL_SNAPSHOT_QUERY_KEY, snapshotToken);
    }
    return url.toString();
  } catch {
    return appendArticleFunnelSnapshotToken(publicUrl, snapshotToken);
  }
}

function isArticleFunnelPopupTestRequestAllowed(
  req,
  routeSlug,
  stageKey = "20s",
) {
  const normalizedRouteSlug = String(routeSlug || "").trim();
  const requestedStageKey = normalizeArticleFunnelStageKey(
    req?.query?.popup_test || "",
  );
  const expectedStageKey = normalizeArticleFunnelStageKey(stageKey);
  const token = String(req?.query?.popup_test_token || "").trim();
  if (
    !normalizedRouteSlug ||
    !expectedStageKey ||
    requestedStageKey !== expectedStageKey ||
    !token
  ) {
    return false;
  }
  try {
    const payload = decodeArticleFunnelPopupTestToken(token);
    return (
      normalizeArticleFunnelStageKey(payload?.stage_key || "") ===
        expectedStageKey &&
      String(payload?.route_slug || "").trim() === normalizedRouteSlug
    );
  } catch {
    return false;
  }
}

async function resolvePublishedArticleFunnelRequest(database, req, routeSlug) {
  const snapshotArticleFunnel = decodeArticleFunnelPublishedSnapshotFromRequest(
    req,
    routeSlug,
  );
  if (snapshotArticleFunnel) {
    return snapshotArticleFunnel;
  }
  return database.getArticleFunnelBySlug(routeSlug);
}

function getArticleFunnelRuntimeSnapshotToken(articleFunnel) {
  if (String(articleFunnel?.snapshot_source || "").trim() !== "query") {
    return "";
  }
  return String(articleFunnel?.snapshot_token || "").trim();
}

function normalizeArticleFunnelStageKey(stageKey = "") {
  return String(stageKey || "").trim() === "5s"
    ? "20s"
    : String(stageKey || "").trim();
}

function decorateArticleFunnelStagesForClient(stages, tracking = {}) {
  const routeSlug = String(tracking?.routeSlug || "").trim();
  return (Array.isArray(stages) ? stages : []).map((stage) => {
    const normalizedStageKey = normalizeArticleFunnelStageKey(
      stage?.stage_key || "",
    );
    const directPlatform = String(stage?.direct_platform || "")
      .trim()
      .toLowerCase();
    const nextStage = {
      ...(stage && typeof stage === "object" ? stage : {}),
      stage_key: normalizedStageKey,
    };

    if (
      routeSlug &&
      normalizedStageKey === "20s" &&
      directPlatform === "tiktok"
    ) {
      nextStage.track_click_api = "/api/article-funnel/track-click";
      nextStage.tracking_route_slug = routeSlug;
    }

    return nextStage;
  });
}

function shouldUseArticleFunnelInlineLaunch(stage) {
  const normalizedStageKey = normalizeArticleFunnelStageKey(
    stage?.stage_key || "",
  );
  const directPlatform = String(stage?.direct_platform || "")
    .trim()
    .toLowerCase();
  return (
    (normalizedStageKey === "3s" && directPlatform === "shopee") ||
    (normalizedStageKey === "20s" && directPlatform === "tiktok")
  );
}

function shouldUseArticleFunnelDeeplinkRoute(stage) {
  return false;
}

function getRequestHostname(req) {
  return normalizeDomainHost(
    req.headers["x-forwarded-host"] ||
      req.headers["host"] ||
      req.hostname ||
      "",
  );
}

function canServePublishedArticleFunnelOnHost(
  articleFunnel,
  requestHostname,
  fallbackBaseUrl = BASE_URL,
) {
  const targetHostname = normalizeDomainHost(articleFunnel?.domain_hostname);
  if (targetHostname) {
    return !requestHostname || requestHostname === targetHostname;
  }
  const fallbackHostname = normalizeDomainHost(fallbackBaseUrl);
  return (
    !requestHostname ||
    !fallbackHostname ||
    requestHostname === fallbackHostname
  );
}

function isReservedPublishedArticleSlug(slug) {
  const value = String(slug || "").trim();
  return (
    !value ||
    value.includes(".") ||
    /^(api|uploads|admin|go|_lab)$/i.test(value)
  );
}

async function findShortLinkSlugConflict(database, slug) {
  const normalizedSlug = String(slug || "").trim();
  if (!normalizedSlug) return null;
  return (
    (await database.getLinkByAlias(normalizedSlug)) ||
    (await database.getLinkByCode(normalizedSlug)) ||
    null
  );
}

async function findArticleFunnelPublishConflict(database, slug, options = {}) {
  const normalizedSlug = String(slug || "").trim();
  const draftLabId = Number(options.draftLabId || 0);
  if (!database || !normalizedSlug) return null;

  const matchingLabs =
    await database.listArticleFunnelLabsByPublishedSlug(normalizedSlug);
  const conflictingLab = matchingLabs.find(
    (lab) => Number(lab?.id || 0) !== draftLabId,
  );
  if (conflictingLab) {
    return {
      type: "lab",
      slug: normalizedSlug,
      lab: conflictingLab,
    };
  }

  const articleFunnel = await database.getArticleFunnelBySlug(normalizedSlug);
  if (!articleFunnel) return null;

  const currentDraftOwnsSlug =
    draftLabId > 0 &&
    matchingLabs.some((lab) => Number(lab?.id || 0) === draftLabId);
  if (currentDraftOwnsSlug) {
    return null;
  }

  return {
    type: "published",
    slug: normalizedSlug,
    articleFunnel,
  };
}

async function recordArticleFunnelStageClick({
  database,
  req,
  tracking,
  stageKey,
}) {
  const routeSlug = String(tracking?.routeSlug || "").trim();
  if (!database || !routeSlug) {
    return { counted: false, skipped: true };
  }
  return database.recordArticleFunnelClick(
    routeSlug,
    normalizeArticleFunnelStageKey(stageKey),
    getRequestIp(req),
    req.headers["user-agent"] || "",
    req.headers["referer"] || "",
    extractClickGeo(req),
  );
}

function buildArticleFunnelRedirectMeta(tracking, stageKey) {
  const routeSlug = String(tracking?.routeSlug || "").trim();
  if (!routeSlug) return {};
  return {
    articleFunnelId: Number(tracking?.articleFunnelId || 0) || null,
    articleFunnelSlug: routeSlug,
    articleFunnelStageKey: normalizeArticleFunnelStageKey(stageKey),
  };
}

function shouldUseArticleFunnelPopup20sDirectBridgeFlow(
  stage,
  info,
  launchOptions = null,
) {
  const normalizedStageKey = normalizeArticleFunnelStageKey(
    stage?.stage_key || "",
  );
  const directPlatform = String(
    info?.platform_name || stage?.direct_platform || "",
  )
    .trim()
    .toLowerCase();
  return (
    Boolean(launchOptions?.preferPopup20sDirectBridgeFlow) &&
    normalizedStageKey === "20s" &&
    directPlatform === "tiktok"
  );
}

function resolveTikTokIosInAppTargets(stage, targetUrl, info) {
  const normalizedTargetUrl = String(
    stage?.direct_web_url ||
      targetUrl ||
      stage?.target_url ||
      stage?.direct_app_url ||
      "",
  ).trim();
  const webFallbackUrl = String(
    stage?.direct_ios_browser_url ||
      stage?.direct_web_url ||
      info?.fallback ||
      normalizedTargetUrl,
  ).trim();
  const iosOverrideUrl = String(stage?.direct_ios_fb_url || "").trim();
  let iosOverrideHostname = "";
  try {
    iosOverrideHostname = new URL(iosOverrideUrl).hostname.toLowerCase();
  } catch {}
  const shouldPreferIosOverrideAsAppTarget =
    normalizeArticleFunnelStageKey(stage?.stage_key || "") === "20s" &&
    isTikTokOneLinkHostname(iosOverrideHostname);
  const nativeAppUrl = String(
    stage?.direct_ios_url ||
      stage?.direct_app_url ||
      info?.deeplink_ios ||
      info?.deeplink ||
      normalizedTargetUrl,
  ).trim();
  const browserFallbackUrl = String(
    iosOverrideUrl || webFallbackUrl || normalizedTargetUrl,
  ).trim();

  return {
    appTarget: shouldPreferIosOverrideAsAppTarget
      ? iosOverrideUrl || nativeAppUrl || browserFallbackUrl
      : nativeAppUrl || browserFallbackUrl,
    browserFallback:
      browserFallbackUrl || webFallbackUrl || normalizedTargetUrl,
    webFallback: webFallbackUrl || normalizedTargetUrl,
  };
}

function buildArticleFunnelPopup20sDirectBridgeInfo(stage, targetUrl, info) {
  const normalizedTargetUrl = String(
    stage?.direct_web_url ||
      targetUrl ||
      stage?.target_url ||
      stage?.direct_app_url ||
      "",
  ).trim();
  const resolvedTargets = resolveTikTokIosInAppTargets(stage, targetUrl, info);
  const browserUrl = String(
    resolvedTargets.browserFallback ||
      stage?.direct_ios_browser_url ||
      normalizedTargetUrl ||
      info?.fallback ||
      "",
  ).trim();
  const iosInAppUrl = String(resolvedTargets.appTarget || browserUrl).trim();
  const iosStoreFallbackUrl = String(
    stage?.direct_ios_fb_url || info?.ios_store || browserUrl,
  ).trim();

  return {
    ...(info && typeof info === "object" ? info : {}),
    deeplink: iosStoreFallbackUrl || iosInAppUrl || browserUrl,
    deeplink_ios: iosStoreFallbackUrl || iosInAppUrl || browserUrl,
    deeplink_android: browserUrl,
    fallback: String(
      iosStoreFallbackUrl || resolvedTargets.webFallback || browserUrl,
    ).trim(),
    ios_inapp_browser_fallback: iosStoreFallbackUrl || browserUrl,
    popup20s_browser_url: iosStoreFallbackUrl || browserUrl,
    popup20s_ios_inapp_url: iosStoreFallbackUrl || iosInAppUrl || browserUrl,
    universal_link: String(info?.universal_link || browserUrl).trim(),
    platform_name:
      String(info?.platform_name || stage?.direct_platform || "tiktok")
        .trim()
        .toLowerCase() || "tiktok",
  };
}

async function handleArticleFunnelStageLaunch({
  req,
  res,
  config,
  stageKey,
  canonicalUrl,
  tracking = null,
  launchOptions = null,
}) {
  const normalizedStageKey = normalizeArticleFunnelStageKey(stageKey);
  const stage = (config.stages || []).find(
    (item) => String(item?.stage_key || "").trim() === normalizedStageKey,
  );
  if (!stage) {
    return res.status(404).send("Khong tim thay popup stage");
  }

  const targetUrl = String(
    stage.target_url || stage.direct_web_url || stage.direct_app_url || "",
  ).trim();
  if (!targetUrl) {
    return res.status(400).send("Stage target khong hop le");
  }

  const ua = req.headers["user-agent"] || "";
  const referer = req.headers["referer"] || "";
  const platform = getMobilePlatform(ua);
  const uaKind = getRedirectUaKind(ua);
  const info = detectPlatformDeep(targetUrl, platform);
  const articleFunnelLogMeta = buildArticleFunnelRedirectMeta(
    tracking,
    normalizedStageKey,
  );
  const isFacebookInApp = isFacebookInAppBrowser(ua);
  const isZaloInApp = /ZaloApp/i.test(ua);
  const isIosInApp = platform === "ios" && (isFacebookInApp || isZaloInApp);
  const bridgeDebugEnabled = isArticleFunnelBridgeDebugEnabled(req);
  const launchLink = {
    original_url: targetUrl,
    og_title: config.title || "Article preview",
    og_desc: config.title || "Dang mo ung dung dich de tiep tuc xem noi dung.",
    og_image: config.share_image || config.overlay_image || "",
  };

  if (tracking?.routeSlug) {
    try {
      const database = await getDb();
      await recordArticleFunnelStageClick({
        database,
        req,
        tracking,
        stageKey: normalizedStageKey,
      });
    } catch (error) {
      console.warn(
        "[article-funnel/click-track]",
        String(error?.message || error || "").trim() || "unknown error",
      );
    }
  }

  if (isIosInApp && info.platform_name !== "tiktok") {
    const iosInAppTarget = String(
      stage.direct_ios_fb_url ||
        stage.direct_web_url ||
        stage.direct_ios_url ||
        targetUrl,
    ).trim();
    setRedirectDebugHeaders(res, {
      mode: "article-funnel-launch-ios-inapp-direct",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: 0,
      code: `article-funnel:${normalizedStageKey}`,
      mode: "article-funnel-launch-ios-inapp-direct",
      platform: info.platform_name,
      uaKind,
      status: 302,
      target: iosInAppTarget,
      referer,
      ...articleFunnelLogMeta,
    });
    return res.redirect(302, iosInAppTarget);
  }

  if (isIosInApp && info.platform_name === "tiktok") {
    const usePopup20sDirectBridgeFlow =
      shouldUseArticleFunnelPopup20sDirectBridgeFlow(
        stage,
        info,
        launchOptions,
      );
    const bridgeInfo = usePopup20sDirectBridgeFlow
      ? buildArticleFunnelPopup20sDirectBridgeInfo(stage, targetUrl, info)
      : (() => {
          const resolvedTargets = resolveTikTokIosInAppTargets(
            stage,
            targetUrl,
            info,
          );
          const preferredTikTokIosTarget = String(
            resolvedTargets.appTarget ||
              stage.direct_ios_url ||
              info.deeplink_ios ||
              info.deeplink ||
              targetUrl,
          ).trim();
          const preferredTikTokAppTarget = String(
            stage.direct_app_url ||
              resolvedTargets.appTarget ||
              info.deeplink ||
              targetUrl,
          ).trim();
          return {
            ...info,
            deeplink: preferredTikTokAppTarget,
            deeplink_ios: preferredTikTokIosTarget,
            deeplink_android: String(
              stage.direct_android_url ||
                info.deeplink_android ||
                info.deeplink ||
                targetUrl,
            ).trim(),
            fallback: String(
              stage.direct_web_url || info.fallback || targetUrl,
            ).trim(),
            ios_inapp_browser_fallback: String(
              resolvedTargets.browserFallback ||
                stage.direct_ios_browser_url ||
                stage.direct_web_url ||
                info.fallback ||
                targetUrl,
            ).trim(),
          };
        })();
    const bridgeMode = usePopup20sDirectBridgeFlow
      ? "article-funnel-launch-tiktok-popup20s-direct-bridge"
      : "article-funnel-launch-tiktok-direct-bridge";
    const bridgeDebug = buildArticleFunnelBridgeDebugContext({
      req,
      mode: bridgeMode,
      stageKey: normalizedStageKey,
      routeSlug: tracking?.routeSlug || "",
      canonicalUrl,
      targetUrl:
        bridgeInfo.popup20s_ios_inapp_url ||
        bridgeInfo.deeplink_ios ||
        bridgeInfo.deeplink ||
        targetUrl,
      fallbackUrl:
        bridgeInfo.popup20s_browser_url || bridgeInfo.fallback || targetUrl,
      enabled: bridgeDebugEnabled,
    });
    const bridgedInfo = {
      ...bridgeInfo,
      bridge_debug: bridgeDebug,
    };
    setRedirectDebugHeaders(res, {
      mode: bridgeMode,
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: 0,
      code: `article-funnel:${normalizedStageKey}`,
      mode: bridgeMode,
      platform: info.platform_name,
      uaKind,
      status: 200,
      target:
        bridgedInfo.popup20s_ios_inapp_url ||
        bridgedInfo.deeplink_ios ||
        bridgedInfo.deeplink ||
        targetUrl,
      referer,
      ...articleFunnelLogMeta,
    });
    res.set({
      "Cache-Control": "no-cache,no-store,must-revalidate",
      Pragma: "no-cache",
      "Content-Type": "text/html;charset=utf-8",
      "X-Frame-Options": "SAMEORIGIN",
    });
    return res.send(
      usePopup20sDirectBridgeFlow
        ? buildArticleFunnelPopup20sTikTokBridgePage(
            launchLink,
            canonicalUrl,
            bridgedInfo,
          )
        : buildDirectBridgePage(launchLink, canonicalUrl, bridgedInfo),
    );
  }

  if (
    platform !== "desktop" &&
    info.platform_name === "shopee" &&
    isFacebookInApp
  ) {
    setRedirectDebugHeaders(res, {
      mode: "article-funnel-launch-shopee-facebook-bridge",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: 0,
      code: `article-funnel:${normalizedStageKey}`,
      mode: "article-funnel-launch-shopee-facebook-bridge",
      platform: info.platform_name,
      uaKind,
      status: 200,
      target: targetUrl,
      referer,
      ...articleFunnelLogMeta,
    });
    res.set({
      "Cache-Control": "no-cache,no-store,must-revalidate",
      Pragma: "no-cache",
      "Content-Type": "text/html;charset=utf-8",
      "X-Frame-Options": "SAMEORIGIN",
    });
    return res.send(buildDirectBridgePage(launchLink, canonicalUrl, info));
  }

  if (platform === "desktop") {
    setRedirectDebugHeaders(res, {
      mode: "article-funnel-launch-desktop-redirect",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: 0,
      code: `article-funnel:${normalizedStageKey}`,
      mode: "article-funnel-launch-desktop-redirect",
      platform: info.platform_name,
      uaKind,
      status: 302,
      target: targetUrl,
      referer,
      ...articleFunnelLogMeta,
    });
    return res.redirect(302, targetUrl);
  }

  if (info.platform_name === "shopee") {
    const shopeeTarget = info.deeplink || targetUrl;
    setRedirectDebugHeaders(res, {
      mode: "article-funnel-launch-shopee-direct-redirect",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: 0,
      code: `article-funnel:${normalizedStageKey}`,
      mode: "article-funnel-launch-shopee-direct-redirect",
      platform: info.platform_name,
      uaKind,
      status: 301,
      target: shopeeTarget,
      referer,
      ...articleFunnelLogMeta,
    });
    return res.redirect(301, shopeeTarget);
  }

  if (info.deeplink) {
    setRedirectDebugHeaders(res, {
      mode: "article-funnel-launch-deeplink-bridge",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: 0,
      code: `article-funnel:${normalizedStageKey}`,
      mode: "article-funnel-launch-deeplink-bridge",
      platform: info.platform_name,
      uaKind,
      status: 200,
      target: info.deeplink || targetUrl,
      referer,
      ...articleFunnelLogMeta,
    });
    res.set({
      "Cache-Control": "no-cache,no-store,must-revalidate",
      Pragma: "no-cache",
    });
    return res.send(buildDirectBridgePage(launchLink, canonicalUrl, info));
  }

  setRedirectDebugHeaders(res, {
    mode: "article-funnel-launch-mobile-direct",
    platform: info.platform_name,
  });
  logRedirectDecision({
    requestId: req.requestId,
    linkId: 0,
    code: `article-funnel:${normalizedStageKey}`,
    mode: "article-funnel-launch-mobile-direct",
    platform: info.platform_name,
    uaKind,
    status: 302,
    target: targetUrl,
    referer,
    ...articleFunnelLogMeta,
  });
  return res.redirect(302, targetUrl);
}

async function handleArticleFunnelStageDeeplinkRoute({
  req,
  res,
  config,
  stageKey,
  canonicalUrl,
  tracking = null,
}) {
  const normalizedStageKey = normalizeArticleFunnelStageKey(stageKey);
  const stage = (config.stages || []).find(
    (item) => String(item?.stage_key || "").trim() === normalizedStageKey,
  );
  if (!stage) {
    return res.status(404).send("Khong tim thay popup stage");
  }

  const targetUrl = String(
    stage.target_url || stage.direct_web_url || stage.direct_app_url || "",
  ).trim();
  if (!targetUrl) {
    return res.status(400).send("Stage target khong hop le");
  }

  const ua = req.headers["user-agent"] || "";
  const referer = req.headers["referer"] || "";
  const platform = getMobilePlatform(ua);
  const uaKind = getRedirectUaKind(ua);
  const info = detectPlatformDeep(targetUrl, platform);
  const articleFunnelLogMeta = buildArticleFunnelRedirectMeta(
    tracking,
    normalizedStageKey,
  );
  const isFacebookInApp = isFacebookInAppBrowser(ua);
  const isZaloInApp = /ZaloApp/i.test(ua);
  const isIosInApp = platform === "ios" && (isFacebookInApp || isZaloInApp);
  const launchLink = {
    original_url: targetUrl,
    og_title: config.title || "Article preview",
    og_desc:
      String(config.description || "").trim() ||
      config.title ||
      "Dang mo ung dung dich de tiep tuc xem noi dung.",
    og_image: config.share_image || config.overlay_image || "",
    link_type: info.deeplink ? "deeplink" : "direct",
  };

  if (tracking?.routeSlug) {
    try {
      const database = await getDb();
      await recordArticleFunnelStageClick({
        database,
        req,
        tracking,
        stageKey: normalizedStageKey,
      });
    } catch (error) {
      console.warn(
        "[article-funnel/click-track:go]",
        String(error?.message || error || "").trim() || "unknown error",
      );
    }
  }

  if (
    platform !== "desktop" &&
    info.platform_name === "shopee" &&
    isFacebookInApp
  ) {
    setRedirectDebugHeaders(res, {
      mode: "article-funnel-go-shopee-facebook-bridge",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: 0,
      code: `article-funnel-go:${normalizedStageKey}`,
      mode: "article-funnel-go-shopee-facebook-bridge",
      platform: info.platform_name,
      uaKind,
      status: 200,
      target: info.fallback || targetUrl,
      referer,
      ...articleFunnelLogMeta,
    });
    res.set({
      "Cache-Control": "no-cache,no-store,must-revalidate",
      Pragma: "no-cache",
      "Content-Type": "text/html;charset=utf-8",
      "X-Frame-Options": "SAMEORIGIN",
    });
    return res.send(
      buildShopeeFacebookBridgePage(launchLink, canonicalUrl, info),
    );
  }

  if (platform === "desktop") {
    setRedirectDebugHeaders(res, {
      mode: "article-funnel-go-desktop-redirect",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: 0,
      code: `article-funnel-go:${normalizedStageKey}`,
      mode: "article-funnel-go-desktop-redirect",
      platform: info.platform_name,
      uaKind,
      status: 302,
      target: targetUrl,
      referer,
      ...articleFunnelLogMeta,
    });
    return res.redirect(302, targetUrl);
  }

  if (
    isIosInApp &&
    info.platform_name === "tiktok" &&
    normalizedStageKey === "20s"
  ) {
    const resolvedTargets = resolveTikTokIosInAppTargets(
      stage,
      targetUrl,
      info,
    );
    const iosInAppTarget = String(
      stage.direct_ios_fb_url ||
        resolvedTargets.appTarget ||
        resolvedTargets.browserFallback ||
        info.fallback ||
        targetUrl,
    ).trim();
    setRedirectDebugHeaders(res, {
      mode: "article-funnel-go-tiktok-ios-inapp-direct",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: 0,
      code: `article-funnel-go:${normalizedStageKey}`,
      mode: "article-funnel-go-tiktok-ios-inapp-direct",
      platform: info.platform_name,
      uaKind,
      status: 302,
      target: iosInAppTarget,
      referer,
      ...articleFunnelLogMeta,
    });
    return res.redirect(302, iosInAppTarget);
  }

  if (info.platform_name === "shopee") {
    const shopeeTarget = info.deeplink || targetUrl;
    setRedirectDebugHeaders(res, {
      mode: "article-funnel-go-shopee-direct-redirect",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: 0,
      code: `article-funnel-go:${normalizedStageKey}`,
      mode: "article-funnel-go-shopee-direct-redirect",
      platform: info.platform_name,
      uaKind,
      status: 301,
      target: shopeeTarget,
      referer,
      ...articleFunnelLogMeta,
    });
    return res.redirect(301, shopeeTarget);
  }

  if (info.deeplink || launchLink.link_type === "deeplink") {
    setRedirectDebugHeaders(res, {
      mode: "article-funnel-go-deeplink-bridge",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: 0,
      code: `article-funnel-go:${normalizedStageKey}`,
      mode: "article-funnel-go-deeplink-bridge",
      platform: info.platform_name,
      uaKind,
      status: 200,
      target: info.deeplink || targetUrl,
      referer,
      ...articleFunnelLogMeta,
    });
    res.set({
      "Cache-Control": "no-cache,no-store,must-revalidate",
      Pragma: "no-cache",
    });
    return res.send(buildDirectBridgePage(launchLink, canonicalUrl, info));
  }

  setRedirectDebugHeaders(res, {
    mode: "article-funnel-go-mobile-direct",
    platform: info.platform_name,
  });
  logRedirectDecision({
    requestId: req.requestId,
    linkId: 0,
    code: `article-funnel-go:${normalizedStageKey}`,
    mode: "article-funnel-go-mobile-direct",
    platform: info.platform_name,
    uaKind,
    status: 302,
    target: targetUrl,
    referer,
    ...articleFunnelLogMeta,
  });
  return res.redirect(302, targetUrl);
}

function buildArticleFunnelPreviewPage(
  config,
  canonicalUrl,
  launchBasePath = "",
  trackingContext = null,
  bridgeBasePath = "",
  deeplinkBasePath = "",
  snapshotToken = "",
) {
  const title = esc(config.title || "Article preview");
  const description = esc(String(config.description || "").trim());
  const shareImage = String(config.share_image || "").trim();
  const groupLabel = esc(config.group_label || "Group facebook");
  const groupUrl = esc(config.group_url || "");
  const backupLabel = esc(config.backup_label || "Page phu");
  const backupUrl = esc(config.backup_url || "");
  const ogImageTag = shareImage
    ? `<meta property="og:image" content="${esc(shareImage)}" />
<meta name="twitter:image" content="${esc(shareImage)}" />`
    : "";
  const blocks = JSON.stringify(config.blocks || []);
  const stages = JSON.stringify(
    (config.stages || []).map((stage) => ({
      ...stage,
      use_inline_launch: shouldUseArticleFunnelInlineLaunch(stage),
      use_deeplink_route: shouldUseArticleFunnelDeeplinkRoute(stage),
    })),
  );
  const defaultOverlayImage = JSON.stringify(
    config.overlay_image || shareImage || "",
  );
  const launchBasePathJson = JSON.stringify(
    String(launchBasePath || "").trim(),
  );
  const bridgeBasePathJson = JSON.stringify(
    String(bridgeBasePath || "").trim(),
  );
  const deeplinkBasePathJson = JSON.stringify(
    String(deeplinkBasePath || "").trim(),
  );
  const trackingRouteSlugJson = JSON.stringify(
    String(
      trackingContext?.routeSlug || trackingContext?.route_slug || "",
    ).trim() || null,
  );
  const snapshotTokenJson = JSON.stringify(String(snapshotToken || "").trim());
  const showPopupTestButtonJson = JSON.stringify(
    Boolean(
      trackingContext?.showPopupTestButton ||
      trackingContext?.show_popup_test_button,
    ),
  );

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${title}</title>
<meta name="description" content="${description || title}" />
<meta name="robots" content="noindex, nofollow" />
<link rel="canonical" href="${esc(canonicalUrl)}" />
<meta property="og:type" content="article" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${description || title}" />
<meta property="og:url" content="${esc(canonicalUrl)}" />
<meta property="og:site_name" content="BocLink Article Preview" />
${ogImageTag}
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${title}" />
<meta name="twitter:description" content="${description || title}" />
<style>
  :root{color-scheme:light;--page-gutter:clamp(18px,5vw,120px);--content-width:650px}
  *{box-sizing:border-box}
  html{scroll-behavior:smooth}
  body{margin:0;background:#fff;color:#000;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
  html.popup-open,body.popup-open{overflow:hidden;overscroll-behavior:none}
  body.popup-open{position:fixed;width:100%;left:0;right:0}
  a{color:inherit}
  .article{min-height:100vh;padding:48px var(--page-gutter) 60px;background:#fff}
  .article-inner{width:min(100%,1440px);margin:0 auto}
  .article-column{width:min(100%,var(--content-width));margin:0 auto}
  .article-title{margin:0;font-size:clamp(42px,7vw,58px);line-height:1.2;letter-spacing:-.045em;font-weight:400;text-wrap:balance}
  .article-description{margin:34px 0 0;font-size:18px;line-height:1.6;color:#000;white-space:pre-wrap}
  .article-blocks{margin-top:24px;display:grid;gap:24px}
  .article-paragraph{margin:0;font-size:18px;line-height:1.6;color:#000;white-space:pre-wrap}
  .article-media{margin:0}
  .article-media img,.article-media video{display:block;width:100%;height:auto;background:#111}
  .article-media iframe{display:block;width:100%;min-height:420px;border:0;aspect-ratio:9/16;background:#000}
  .article-caption{padding:10px 0 0;color:rgba(0,0,0,.66);font-size:13px;line-height:1.5}
  .sensitive-wrap{position:relative;overflow:hidden;background:#101010}
  .sensitive-wrap[data-sensitive-kind="video"]{background:#000;aspect-ratio:var(--sensitive-ratio,auto)}
  .sensitive-wrap img,.sensitive-wrap video{filter:blur(10px);transform:scale(1);transform-origin:center;transition:filter .5s ease,transform .5s ease}
  .sensitive-wrap[data-sensitive-kind="video"] video{width:100%;min-height:220px;object-fit:contain;background:#000}
  .sensitive-wrap.revealed img,.sensitive-wrap.revealed video{filter:none;transform:scale(1)}
  .sensitive-wrap::after{display:none}
  .reveal-btn{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);min-width:min(60%,294px);max-width:calc(100% - 32px);padding:15px 30px;border:0;border-radius:8px;background:rgba(0,0,0,.8);box-shadow:0 4px 6px rgba(0,0,0,.1);color:#fff;font:inherit;font-weight:700;line-height:1.08;text-align:center;cursor:pointer;z-index:2}
  .reveal-btn:hover{background:rgba(0,0,0,1)}
  .sensitive-wrap[data-sensitive-kind="video"] .reveal-btn{width:min(calc(100% - 40px),340px);min-width:0;padding:14px 24px 13px;border-radius:10px;font-size:clamp(17px,1.55vw,20px);font-weight:700;letter-spacing:-.02em}
  .follow-box{margin-top:72px;padding-top:28px;border-top:1px solid rgba(0,0,0,.22);display:grid;gap:18px}
  .follow-row{font-size:18px;line-height:1.6;color:#000;word-break:break-word}
  .follow-row.is-centered{text-align:center}
  .follow-row strong{font-weight:700}
  .follow-row a{text-decoration:underline;text-underline-offset:3px}
  .overlay{position:fixed;inset:0;display:none;align-items:center;justify-content:center;padding:18px;background:rgba(0,0,0,.86);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);z-index:30}
  .overlay.show{display:flex}
  .overlay-stack{position:relative;width:min(100%,352px);min-height:320px}
  .overlay-card{position:absolute;inset:auto 0 0 0;width:min(100%,328px);margin:0 auto;border-radius:22px;overflow:hidden;background:#fff;box-shadow:0 32px 70px rgba(0,0,0,.44)}
  .overlay-image-hit{display:block;cursor:pointer}
  .overlay-card img{display:block;width:100%;height:auto}
  .overlay-close{position:absolute;top:10px;right:10px;width:36px;height:36px;border:0;border-radius:999px;background:rgba(15,23,42,.82);color:#fff;font:inherit;font-weight:800;cursor:pointer;z-index:2}
  .popup-test-fab{position:fixed;right:18px;bottom:18px;z-index:20;display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:12px 16px;border:0;border-radius:999px;background:rgba(15,23,42,.92);box-shadow:0 18px 42px rgba(15,23,42,.28);color:#fff;font:600 14px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;cursor:pointer}
  .popup-test-fab[hidden]{display:none}
  .popup-test-fab:hover{background:#0f172a}
  .facebook-inapp-gate{position:fixed;inset:0;z-index:100;overflow:auto;padding:42px 18px 56px;background:#10151f;color:#f8fafc}
  .facebook-inapp-gate[hidden]{display:none}
  .facebook-inapp-gate-shell{width:min(100%,430px);margin:0 auto}
  .facebook-inapp-callout{position:relative;display:grid;justify-items:center;margin:0 -2px 88px;padding-right:42px}
  .facebook-inapp-callout-copy{width:100%;padding:16px 12px 17px;border-radius:20px;background:#f8fafc;box-shadow:0 16px 32px rgba(0,0,0,.22);color:#141923;text-align:center}
  .facebook-inapp-callout-copy strong,.facebook-inapp-callout-copy span{display:block;font-size:15px;font-weight:900;line-height:1.25;letter-spacing:-.025em}
  .facebook-inapp-callout-copy span{margin-top:5px;color:#f22e54}
  .facebook-inapp-callout-external{display:inline-grid;place-items:center;width:20px;height:20px;margin-left:4px;border-radius:3px;background:#3f93d0;color:#f8fafc;font-size:14px;vertical-align:1px}
  .facebook-inapp-callout-arrow{position:absolute;right:-2px;top:-2px;width:58px;height:62px;overflow:visible}
  .facebook-inapp-callout-arrow path{fill:none;stroke:#f22e54;stroke-width:6;stroke-linecap:round;stroke-linejoin:round}
  .facebook-inapp-gate-card{padding:42px 28px 34px;border-radius:38px;background:#f8fafc;box-shadow:0 28px 68px rgba(0,0,0,.32);color:#141923;text-align:center}
  .facebook-inapp-gate-kicker{display:none}
  .facebook-inapp-gate h2{margin:0;color:#141923;font-size:clamp(32px,9vw,44px);line-height:1.1;letter-spacing:-.055em}
  .facebook-inapp-gate-lead{margin:22px 0 0;color:#5d6879;font-size:18px;line-height:1.52;letter-spacing:-.015em}
  .facebook-inapp-gate-lead strong{color:#141923}
  .facebook-inapp-steps{display:grid;gap:25px;margin:31px 0 0;text-align:left}
  .facebook-inapp-step{display:grid;grid-template-columns:42px minmax(0,1fr);gap:16px;align-items:start;color:#141923;font-size:18px;font-weight:800;line-height:1.28}
  .facebook-inapp-step-number{display:grid;place-items:center;width:42px;height:42px;border-radius:999px;background:#f0f2f7;color:#141923;font-size:18px}
  .facebook-inapp-step-copy{display:grid;gap:7px;padding-top:4px}
  .facebook-inapp-step-copy small{color:#667183;font-size:16px;font-weight:500;line-height:1.48}
  .facebook-inapp-step-highlight{display:inline-block;padding:2px 8px;border-radius:7px;background:#eef0f5;color:#141923;font-weight:900;white-space:nowrap}
  .facebook-inapp-gate-open{width:100%;min-height:62px;margin:32px 0 0;border:0;border-radius:18px;background:#141923;box-shadow:none;color:#f8fafc;font:800 18px/1.1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;cursor:pointer}
  .facebook-inapp-gate-open:focus-visible{outline:3px solid #3b82f6;outline-offset:3px}
  .facebook-inapp-gate-note{display:none}
  @media (max-width: 900px){
    .article{padding-top:28px}
    .article-description{margin-top:26px}
    .follow-box{margin-top:56px}
  }
  @media (max-width: 640px){
    .article{padding-inline:18px}
    .reveal-btn{width:calc(100% - 32px);min-width:0}
    .popup-test-fab{right:14px;bottom:14px;padding:11px 14px;font-size:13px}
    .facebook-inapp-gate{padding:28px 12px 40px}
    .facebook-inapp-callout{margin-bottom:64px;padding-right:36px}
    .facebook-inapp-callout-copy{padding:14px 8px 15px;border-radius:18px}
    .facebook-inapp-callout-copy strong,.facebook-inapp-callout-copy span{font-size:14px}
    .facebook-inapp-callout-arrow{right:-4px;width:52px;height:56px}
    .facebook-inapp-gate-card{padding:36px 24px 30px;border-radius:34px}
    .facebook-inapp-gate h2{font-size:34px}
    .facebook-inapp-gate-lead{font-size:17px}
    .facebook-inapp-step{font-size:17px}
    .facebook-inapp-step-copy small{font-size:15px}
  }
</style>
</head>
<body>
  <div class="article">
    <div class="article-inner">
      <div class="article-column">
        <h1 class="article-title">${title}</h1>
        ${description ? `<p class="article-description">${description}</p>` : ""}
        <div class="article-blocks" id="previewBlocks"></div>
        <div class="follow-box">
          <div class="follow-row"><strong>${groupLabel}</strong>: <a href="${groupUrl}" target="_blank" rel="noopener">${groupUrl}</a></div>
          <div class="follow-row"><strong>${backupLabel}</strong>: <a href="${backupUrl}" target="_blank" rel="noopener">${backupUrl}</a></div>
        </div>
      </div>
    </div>
  </div>
  <div class="overlay" id="overlay"><div class="overlay-stack" id="overlayStack"></div></div>
  <button type="button" class="popup-test-fab" id="popupTest20sBtn" hidden>Mở popup TikTok 2s</button>
  <section class="facebook-inapp-gate" id="facebookInAppGate" hidden aria-live="polite">
    <div class="facebook-inapp-gate-shell">
      <div class="facebook-inapp-callout">
        <div class="facebook-inapp-callout-copy"><strong>NHẤN DẤU 3 CHẤM (...) Ở ĐÂY <b class="facebook-inapp-callout-external" aria-hidden="true">↗</b></strong><span>RỒI CHỌN MỞ BẰNG TRÌNH DUYỆT BÊN NGOÀI</span></div>
        <svg class="facebook-inapp-callout-arrow" aria-hidden="true" viewBox="0 0 58 62"><path d="M4 51c20-1 34-12 42-33M32 18h14v15" /></svg>
      </div>
      <div class="facebook-inapp-gate-card">
        <p class="facebook-inapp-gate-kicker">Xem trải nghiệm đầy đủ</p>
        <h2>Mở bằng trình duyệt<br>bên ngoài</h2>
        <p class="facebook-inapp-gate-lead">Để trải nghiệm xem tốt nhất vui lòng truy cập trình duyệt bên ngoài. Bấm <strong>Mở (Open)</strong> trên thông báo xuất hiện để tiếp tục xem.</p>
        <button type="button" class="facebook-inapp-gate-open" id="facebookInAppGateOpenBtn">Mở trình duyệt bên ngoài</button>
        <div class="facebook-inapp-steps">
          <div class="facebook-inapp-step"><span class="facebook-inapp-step-number">1</span><span class="facebook-inapp-step-copy">Nếu thông báo không hiện<small>Bấm biểu tượng <b class="facebook-inapp-step-highlight">3 CHẤM (...)</b> ở góc trên bên phải màn hình.</small></span></div>
          <div class="facebook-inapp-step"><span class="facebook-inapp-step-number">2</span><span class="facebook-inapp-step-copy">Chuyển sang Safari<small>Chọn <strong>Mở bằng trình duyệt bên ngoài</strong> hoặc <strong>Open in Safari</strong>.</small></span></div>
        </div>
      </div>
    </div>
  </section>
<script>
(function(){
  var blocks = ${blocks};
  var stages = ${stages};
  var defaultOverlayImage = ${defaultOverlayImage};
  var launchBasePath = ${launchBasePathJson};
  var bridgeBasePath = ${bridgeBasePathJson};
  var deeplinkBasePath = ${deeplinkBasePathJson};
  var trackingRouteSlug = ${trackingRouteSlugJson};
  var snapshotToken = ${snapshotTokenJson};
  var canShowPopupTestButton = ${showPopupTestButtonJson};
  var pendingStages = [];
  var popupScrollY = 0;
  var overlayEl = document.getElementById('overlay');
  var overlayStackEl = document.getElementById('overlayStack');
  var previewBlocksEl = document.getElementById('previewBlocks');
  var popupTest20sBtn = document.getElementById('popupTest20sBtn');
  var facebookInAppGate = document.getElementById('facebookInAppGate');
  var facebookInAppGateOpenBtn = document.getElementById('facebookInAppGateOpenBtn');

  function lockPageScroll() {
    if (document.body.classList.contains('popup-open')) return;
    popupScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    document.documentElement.classList.add('popup-open');
    document.body.classList.add('popup-open');
    document.body.style.top = '-' + popupScrollY + 'px';
  }

  function unlockPageScroll() {
    if (!document.body.classList.contains('popup-open')) return;
    document.documentElement.classList.remove('popup-open');
    document.body.classList.remove('popup-open');
    document.body.style.top = '';
    window.scrollTo(0, popupScrollY);
  }

  function getUserAgent() {
    return navigator.userAgent || '';
  }

  function isIOSDevice() {
    return /iphone|ipad|ipod/i.test(getUserAgent());
  }

  function isAndroidDevice() {
    return /android/i.test(getUserAgent());
  }

  function isSupportedMobileDevice() {
    return isIOSDevice() || isAndroidDevice();
  }

  function isFacebookInAppBrowser() {
    return /FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(getUserAgent());
  }

  function isInAppBrowser() {
    return /FBAN|FBAV|FB_IAB|FBIOS|FB4A|ZaloApp|Instagram|Line|TikTok|MicroMessenger/i.test(getUserAgent());
  }

  function shouldGateFacebookInAppVisit() {
    return (
      (isFacebookInAppBrowser() && isSupportedMobileDevice()) ||
      (isAndroidDevice() && isInAppBrowser())
    );
  }

  function hasTikTokIosInAppDirectLaunch(stage) {
    if (!stage) return false;
    var targetUrl = String(stage.direct_ios_fb_url || '').trim();
    if (!targetUrl) return false;
    try {
      var hostname = new URL(targetUrl).hostname.toLowerCase();
      return hostname === 'vt.tiktok.com' ||
        hostname === 'vm.tiktok.com' ||
        hostname === 'tiktokv.com' ||
        hostname === 'www.tiktokv.com';
    } catch (_) {
      return false;
    }
  }

  function shouldBypassFacebookInAppGateForTikTokPopup() {
    if (!isIOSDevice()) return false;
    return stages.some(function(stage) {
      return String(stage.stage_key || '') === '20s' &&
        String(stage.direct_platform || '').toLowerCase() === 'tiktok' &&
        hasTikTokIosInAppDirectLaunch(stage);
    });
  }

  function tryOpenExternalBrowserFromFacebook() {
    if (!isInAppBrowser() || location.protocol !== 'https:') return false;
    if (isIOSDevice()) {
      var safariUrl = 'x-safari-https://' + location.host + location.pathname + location.search + location.hash;
      setTimeout(function(){
        try { window.location.href = safariUrl; } catch (_) {}
      }, 250);
      return true;
    }
    if (isAndroidDevice()) {
      var androidIntentUrl = 'intent://' + location.host + location.pathname + location.search + '#Intent;scheme=https;action=android.intent.action.VIEW;S.browser_fallback_url=' + encodeURIComponent(location.href) + ';end';
      try { window.location.href = androidIntentUrl; } catch (_) { return false; }
      return true;
    }
    return false;
  }

  facebookInAppGateOpenBtn.addEventListener('click', function() {
    tryOpenExternalBrowserFromFacebook();
  });

  function getPopupDismissCookieScope() {
    var routeScope = String(trackingRouteSlug || '').trim();
    if (routeScope) return routeScope;
    try {
      return String(window.location.pathname || '').trim() || 'article';
    } catch (_) {
      return 'article';
    }
  }
  function getPopupDismissCookieName(stageKey) {
    return 'popup_closed_' + encodeURIComponent(getPopupDismissCookieScope()) + '_' + encodeURIComponent(String(stageKey || ''));
  }

  function getPopupDismissStorageKey(stageKey) {
    return 'popup_closed_until_' + encodeURIComponent(getPopupDismissCookieScope()) + '_' + encodeURIComponent(String(stageKey || ''));
  }

  function getNextVietnamMidnightTimestamp(nowMs) {
    var vnOffsetMs = 7 * 60 * 60 * 1000;
    var referenceMs = Number(nowMs || Date.now());
    var vnNow = new Date(referenceMs + vnOffsetMs);
    return Date.UTC(
      vnNow.getUTCFullYear(),
      vnNow.getUTCMonth(),
      vnNow.getUTCDate() + 1,
      0,
      0,
      0,
      0,
    ) - vnOffsetMs;
  }

  function getPopupDismissUntil(stageKey) {
    var cookieKey = getPopupDismissCookieName(stageKey) + '=';
    var hasCookie = document.cookie
      .split(';')
      .map(function(part) { return part.trim(); })
      .some(function(part) { return part.indexOf(cookieKey) === 0; });
    if (hasCookie) {
      return getNextVietnamMidnightTimestamp(Date.now());
    }
    try {
      var storedValue = window.localStorage
        ? window.localStorage.getItem(getPopupDismissStorageKey(stageKey))
        : '';
      var dismissUntil = Number(storedValue || 0);
      return Number.isFinite(dismissUntil) ? dismissUntil : 0;
    } catch (_) {
      return 0;
    }
  }

  function setPopupDismissCookie(stageKey) {
    var expiresAt = new Date(getNextVietnamMidnightTimestamp(Date.now()));
    document.cookie =
      getPopupDismissCookieName(stageKey) +
      '=yes; expires=' +
      expiresAt.toUTCString() +
      '; path=/';
    try {
      if (window.localStorage) {
        window.localStorage.setItem(
          getPopupDismissStorageKey(stageKey),
          String(expiresAt.getTime()),
        );
      }
    } catch (_) {}
  }

  function hasPopupDismissCookie(stageKey) {
    return getPopupDismissUntil(stageKey) > Date.now();
  }

  function escHtml(value){
    return String(value||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function renderBlocks(){
    previewBlocksEl.innerHTML = blocks.map(function(block){
      if (block.type === 'paragraph') {
        return '<p class="article-paragraph">'+escHtml(block.text||'')+'</p>';
      }
      if (block.type === 'video') {
        return '<figure class="article-media"><video controls preload="metadata" src="'+escHtml(block.src||'')+'"></video>'+(block.caption?'<figcaption class="article-caption">'+escHtml(block.caption)+'</figcaption>':'')+'</figure>';
      }
      if (block.type === 'video-embed') {
        return '<figure class="article-media"><iframe src="'+escHtml(block.src||'')+'" title="Embedded video" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media; web-share" allowfullscreen></iframe>'+(block.caption?'<figcaption class="article-caption">'+escHtml(block.caption)+'</figcaption>':'')+'</figure>';
      }
      if (block.type === 'sensitive-video') {
        return '<figure class="article-media"><div class="sensitive-wrap" data-sensitive-wrap data-sensitive-kind="video"><video preload="auto" playsinline muted src="'+escHtml(block.src||'')+'"></video><button class="reveal-btn" type="button" data-reveal-sensitive>Video nhạy cảm, muốn xem thì nhấn vào?</button></div>'+(block.caption?'<figcaption class="article-caption">'+escHtml(block.caption)+'</figcaption>':'')+'</figure>';
      }
      if (block.type === 'sensitive-image') {
        return '<figure class="article-media"><div class="sensitive-wrap" data-sensitive-wrap data-sensitive-kind="image"><img src="'+escHtml(block.src||'')+'" alt="" /><button class="reveal-btn" type="button" data-reveal-sensitive>Hình ảnh nhạy cảm, muốn xem thì nhấn vào?</button></div>'+(block.caption?'<figcaption class="article-caption">'+escHtml(block.caption)+'</figcaption>':'')+'</figure>';
      }
      return '<figure class="article-media"><img src="'+escHtml(block.src||'')+'" alt="" />'+(block.caption?'<figcaption class="article-caption">'+escHtml(block.caption)+'</figcaption>':'')+'</figure>';
    }).join('');
  }

  function syncSensitiveWraps(){
    Array.from(previewBlocksEl.querySelectorAll('[data-sensitive-wrap]')).forEach(function(wrap){
      var media = wrap.querySelector('img,video');
      if (!media) return;
      if (media.tagName === 'VIDEO') {
        primeSensitiveVideo(media);
      }
      var revealed = !wrap.querySelector('[data-reveal-sensitive]');
      if (revealed) {
        wrap.classList.add('revealed');
        media.style.filter = 'none';
        media.style.transform = 'scale(1)';
        return;
      }
      wrap.classList.remove('revealed');
      media.style.filter = 'blur(10px)';
      media.style.transform = 'scale(1)';
    });
  }

  function syncSensitiveVideoFrame(wrap){
    if (!wrap || String(wrap.getAttribute('data-sensitive-kind') || '') !== 'video') return;
    var media = wrap.querySelector('video');
    if (!media) return;
    if (media.videoWidth && media.videoHeight) {
      wrap.style.setProperty('--sensitive-ratio', media.videoWidth + ' / ' + media.videoHeight);
    }
  }

  function primeSensitiveVideo(video){
    if (!video || video.dataset.framePrimed === 'true') return;
    video.dataset.framePrimed = 'true';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    var wrap = video.closest('[data-sensitive-wrap]');
    var syncWrap = function(){
      syncSensitiveVideoFrame(wrap);
    };
    var primeFrame = function(){
      syncWrap();
      if (!video.duration || video.duration <= 0) return;
      if (video.currentTime > 0.01) return;
      try {
        video.currentTime = Math.min(0.08, Math.max(video.duration - 0.02, 0.01));
      } catch (_) {}
    };
    video.addEventListener('loadedmetadata', syncWrap);
    video.addEventListener('loadeddata', primeFrame);
    video.addEventListener('seeked', function(){
      syncWrap();
      video.pause();
    });
    if (video.readyState >= 1) syncWrap();
    if (video.readyState >= 2) {
      primeFrame();
    }
  }

  function revealSensitiveWrap(wrap){
    if(!wrap) return;
    wrap.classList.add('revealed');
    var media = wrap.querySelector('img,video');
    if (media) {
      media.style.filter = 'none';
      media.style.transform = 'scale(1)';
      if (String(wrap.getAttribute('data-sensitive-kind') || '') === 'video' && media.tagName === 'VIDEO') {
        media.setAttribute('controls', '');
        var playPromise = media.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(function(){});
        }
      }
    }
    var button = wrap.querySelector('[data-reveal-sensitive]');
    if (button) {
      button.remove();
    }
  }

  function getStackStyle(index,total){
    var depthFromTop = total-index-1;
    var offset = depthFromTop*16;
    var scale = 1-depthFromTop*0.035;
    var opacity = Math.max(0.48,1-depthFromTop*0.14);
    return 'transform: translateY('+offset+'px) scale('+scale+'); opacity:'+opacity+'; z-index:'+(index+1)+';';
  }

  function shouldEnablePopupDebugMode() {
    try {
      var params = new URLSearchParams(window.location.search || '');
      return params.get('popup_debug') === '1' ||
        (Boolean(params.get('popup_test')) && Boolean(params.get('popup_test_token')));
    } catch (_) {
      return false;
    }
  }

  function appendPopupDebugQuery(rawUrl) {
    if (!rawUrl || !shouldEnablePopupDebugMode()) return rawUrl;
    try {
      var parsed = new URL(rawUrl, window.location.origin);
      parsed.searchParams.set('popup_debug', '1');
      if (
        rawUrl.charAt(0) === '/' &&
        parsed.origin === window.location.origin
      ) {
        return parsed.pathname + parsed.search + parsed.hash;
      }
      return parsed.toString();
    } catch (_) {
      var joiner = rawUrl.indexOf('?') === -1 ? '?' : '&';
      return rawUrl + joiner + 'popup_debug=1';
    }
  }

  function appendSnapshotQuery(rawUrl) {
    if (!rawUrl || !snapshotToken) return rawUrl;
    try {
      var parsed = new URL(rawUrl, window.location.origin);
      parsed.searchParams.set(${JSON.stringify(ARTICLE_FUNNEL_SNAPSHOT_QUERY_KEY)}, snapshotToken);
      if (
        rawUrl.charAt(0) === '/' &&
        parsed.origin === window.location.origin
      ) {
        return parsed.pathname + parsed.search + parsed.hash;
      }
      return parsed.toString();
    } catch (_) {
      var joiner = rawUrl.indexOf('?') === -1 ? '?' : '&';
      return rawUrl + joiner + ${JSON.stringify(ARTICLE_FUNNEL_SNAPSHOT_QUERY_KEY)} + '=' + encodeURIComponent(snapshotToken);
    }
  }

  function getLaunchUrl(stage){
    var stageKey = encodeURIComponent(String(stage && stage.stage_key || ''));
    var basePath =
      stage && stage.use_deeplink_route
        ? (deeplinkBasePath || launchBasePath || location.pathname)
        : (launchBasePath || location.pathname);
    return appendSnapshotQuery(
      appendPopupDebugQuery(basePath + '/' + stageKey)
    );
  }

  function shouldUseDedicatedBridgeRoute(stage) {
    return false;
  }

  function getBridgeUrl(stage){
    var stageKey = encodeURIComponent(String(stage && stage.stage_key || ''));
    return (bridgeBasePath || '')
      ? appendSnapshotQuery(
          appendPopupDebugQuery(bridgeBasePath + '/' + stageKey)
        )
      : '';
  }

  function getStageOpenUrl(stage) {
    return shouldUseDedicatedBridgeRoute(stage)
      ? (getBridgeUrl(stage) || getLaunchUrl(stage))
      : getLaunchUrl(stage);
  }

  function buildStageTrackPayload(stage) {
    if (!stage || !trackingRouteSlug) return null;
    var stageKey = String(stage.stage_key || '').trim();
    if (!stageKey) return null;
    return {
      route_slug: trackingRouteSlug,
      stage_key: stageKey
    };
  }

  function trackStageClickInBackground(stage) {
    var payload = buildStageTrackPayload(stage);
    if (!payload) return false;
    try {
      var body = JSON.stringify(payload);
      if (navigator.sendBeacon && typeof Blob === 'function') {
        try {
          var beaconBody = new Blob([body], { type: 'application/json' });
          if (navigator.sendBeacon('/api/article-funnel/track-click', beaconBody)) {
            return true;
          }
        } catch (_) {}
      }
      if (window.fetch) {
        fetch('/api/article-funnel/track-click', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: body,
          keepalive: true,
          credentials: 'same-origin'
        }).catch(function(){});
        return true;
      }
    } catch (_) {}
    return false;
  }

  function getStageByKey(stageKey){
    return stages.find(function(stage){
      return String(stage && stage.stage_key || '') === String(stageKey || '');
    }) || null;
  }

  function shouldUseLaunchRouteDirectly() {
    return isIOSDevice() && isInAppBrowser();
  }

  function shouldUseNativeLaunchRoute(stage) {
    if (!stage) return false;
    return shouldUseDedicatedBridgeRoute(stage) &&
      isIOSDevice() &&
      isInAppBrowser();
  }

  function shouldUseNativeAnchorLaunch(stage) {
    if (!stage) return false;
    return isIOSDevice() && isInAppBrowser() && stage.direct_platform === 'shopee';
  }

  function getNativeAnchorHref(stage) {
    if (!stage) return '';
    if (stage.use_inline_launch) {
      if (
        String(stage.direct_platform || '').toLowerCase() === 'tiktok' &&
        String(stage.stage_key || '') === '20s'
      ) {
        if (isIOSDevice()) {
          return isInAppBrowser()
            ? (stage.direct_ios_fb_url || getNativePopupDirectAppLaunchUrl(stage) || stage.direct_ios_browser_url || stage.direct_web_url || stage.target_url || '')
            : (stage.direct_ios_browser_url || stage.direct_web_url || stage.target_url || '');
        }
        return isAndroidDevice()
          ? (
              isInAppBrowser()
                ? (stage.direct_android_url || stage.direct_web_url || stage.target_url || "")
                : (stage.direct_android_url || stage.direct_web_url || stage.target_url || "")
            )
          : (stage.direct_web_url || stage.direct_android_url || stage.target_url || "");
      }
      return stage.direct_web_url || stage.target_url || '';
    }
    return getStageOpenUrl(stage) || stage.direct_web_url || '#';
  }

  function getNativeAnchorTarget(stage) {
    return '_self';
  }

  function getNativeAnchorRel(stage) {
    return 'noreferrer';
  }

  function getNativePopupDirectAppLaunchUrl(stage) {
    if (!stage) return '';
    var launchCandidates = [
      stage.direct_ios_url,
      stage.direct_app_url,
    ];
    for (var index = 0; index < launchCandidates.length; index += 1) {
      var directAppLaunchUrl = String(launchCandidates[index] || '').trim();
      if (directAppLaunchUrl && !/^https?:\\/\\//i.test(directAppLaunchUrl)) {
        return directAppLaunchUrl;
      }
    }
    return '';
  }

  function navigateWindowLocation(targetUrl, options) {
    if (!targetUrl) return false;
    var settings = options && typeof options === 'object' ? options : {};
    var preferTopLevel = Boolean(settings.preferTopLevel);
    var replace = Boolean(settings.replace);
    var navWindow =
      preferTopLevel && window.top && window.top !== window
        ? window.top
        : window;
    try {
      if (replace) {
        navWindow.location.replace(targetUrl);
      } else {
        navWindow.location.href = targetUrl;
      }
      return true;
    } catch (_) {
      if (!replace) {
        return openViaAnchor(
          targetUrl,
          settings.targetName || '_self',
          settings.relValue,
        );
      }
      return false;
    }
  }

  function openViaAnchor(targetUrl, targetName, relValue) {
    if (!targetUrl) return false;
    try {
      var anchor = document.createElement('a');
      anchor.href = targetUrl;
      anchor.rel = relValue || 'noreferrer noopener';
      anchor.target = targetName || '_self';
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      setTimeout(function() {
        try { anchor.remove(); } catch (_) {}
      }, 0);
      return true;
    } catch (_) {
      return false;
    }
  }

  function buildAndroidIntentUrl(targetUrl, packageName, fallbackUrl) {
    if (!targetUrl || !packageName) return '';
    try {
      var parsed = new URL(targetUrl);
      var noScheme = targetUrl.replace(/^https?:\\/\\//i, '');
      var fallback = fallbackUrl || targetUrl;
      return 'intent://' + noScheme +
        '#Intent;scheme=' + parsed.protocol.replace(':', '') +
        ';package=' + packageName +
        ';S.browser_fallback_url=' + encodeURIComponent(fallback) +
        ';end';
    } catch (_) {
      return '';
    }
  }

  function scheduleLaunchFallback(fallbackUrl, delayMs, options) {
    if (!fallbackUrl) return;
    var didLeave = false;
    var finished = false;
    var blurTimer = null;
    var fallbackDelay = delayMs || 1600;
    var settings = options && typeof options === 'object' ? options : {};
    var preferTopLevel = Boolean(settings.preferTopLevel);

    function markLeft() {
      didLeave = true;
    }

    function clearBlurTimer() {
      if (!blurTimer) return;
      clearTimeout(blurTimer);
      blurTimer = null;
    }

    function cleanup() {
      if (finished) return;
      finished = true;
      clearBlurTimer();
      window.removeEventListener('pagehide', markLeft, true);
      window.removeEventListener('blur', onBlur, true);
      window.removeEventListener('focus', onFocus, true);
      document.removeEventListener('visibilitychange', onVisibilityChange, true);
    }

    function onVisibilityChange() {
      if (document.hidden) {
        clearBlurTimer();
        markLeft();
      }
    }

    function onBlur() {
      clearBlurTimer();
      blurTimer = setTimeout(function() {
        blurTimer = null;
        if (document.hidden || !document.hasFocus()) {
          markLeft();
        }
      }, Math.max(600, Math.min(1200, fallbackDelay - 250)));
    }

    function onFocus() {
      clearBlurTimer();
    }

    window.addEventListener('pagehide', markLeft, true);
    window.addEventListener('blur', onBlur, true);
    window.addEventListener('focus', onFocus, true);
    document.addEventListener('visibilitychange', onVisibilityChange, true);

    setTimeout(function() {
      cleanup();
      if (!didLeave && !document.hidden) {
        if (!navigateWindowLocation(fallbackUrl, {
          preferTopLevel: preferTopLevel,
          replace: true,
        })) {
          window.location.replace(fallbackUrl);
        }
      }
    }, fallbackDelay);
  }

  function launchDirectTarget(stage) {
    if (!stage) return false;
    var isIOS = isIOSDevice();
    var isAndroid = isAndroidDevice();
    var isFacebookInApp = isFacebookInAppBrowser();
    var isInApp = isInAppBrowser();
    var targetUrl = stage.direct_web_url || stage.target_url || stage.direct_app_url || '';

    if (stage.direct_platform === 'shopee') {
      if (isAndroid) {
        var shopeeIntentUrl =
          stage.direct_android_intent_url ||
          buildAndroidIntentUrl(
            stage.direct_android_url || stage.direct_web_url,
            stage.direct_android_package || 'com.shopee.vn',
            stage.direct_web_url
          );
        if (shopeeIntentUrl) {
          openViaAnchor(shopeeIntentUrl);
        } else if (stage.direct_app_url) {
          openViaAnchor(stage.direct_app_url);
        } else if (targetUrl) {
          openViaAnchor(targetUrl);
        }
        scheduleLaunchFallback(stage.direct_web_url, 1600);
        return true;
      }
      if (isIOS) {
        var shouldForceShopeeWebFirst =
          isInApp && String(stage.stage_key || '') === '3s';
        var shouldSuppressShopeeInAppFallback =
          shouldForceShopeeWebFirst && isInApp;
        var shopeeInAppWebTarget =
          stage.direct_ios_browser_url ||
          stage.direct_web_url ||
          stage.target_url ||
          '';
        var shopeeDirectAppTarget = !shouldForceShopeeWebFirst && isInApp
          ? getNativePopupDirectAppLaunchUrl(stage)
          : '';
        var iosTarget = shouldForceShopeeWebFirst
          ? (
              isFacebookInApp
                ? (stage.direct_ios_fb_url || shopeeInAppWebTarget || stage.direct_ios_url)
                : (shopeeInAppWebTarget || stage.direct_ios_fb_url || stage.direct_ios_url)
            )
          : isInApp
          ? (stage.direct_ios_fb_url || stage.direct_web_url || stage.direct_ios_url)
          : (stage.direct_ios_browser_url || stage.direct_ios_url || stage.direct_web_url);
        if (shopeeDirectAppTarget) {
          navigateWindowLocation(shopeeDirectAppTarget, {
            preferTopLevel: true,
          });
        } else if (iosTarget) {
          if (isInApp) {
            navigateWindowLocation(iosTarget, {
              preferTopLevel: true,
            });
            } else {
              openViaAnchor(iosTarget, '_self', 'noopener');
            }
          }
        if (!shouldSuppressShopeeInAppFallback) {
          scheduleLaunchFallback(
            stage.direct_web_url,
            isInApp ? 1500 : 1600,
            { preferTopLevel: isInApp },
          );
        }
        return true;
      }
      if (stage.direct_web_url) {
        openViaAnchor(stage.direct_web_url);
        return true;
      }
    }

    if (stage.direct_platform === 'tiktok') {
      var isTikTokPopup20s = String(stage.stage_key || '') === '20s';
      var tiktokBrowserTarget =
        stage.direct_ios_browser_url || stage.direct_web_url || targetUrl;
      var tiktokAndroidBrowserTarget =
        stage.direct_android_browser_url || tiktokBrowserTarget;
      var tiktokTarget = isTikTokPopup20s
        ? (
            isIOS
              ? (
                  isInApp
                    ? (stage.direct_ios_fb_url || tiktokBrowserTarget)
                    : tiktokBrowserTarget
                )
              : isAndroid
                ? (
                    tiktokAndroidBrowserTarget || stage.direct_android_url || stage.direct_app_url
                  )
                : tiktokBrowserTarget
          )
        : (
            isIOS
              ? (
                  isInApp
                    ? (stage.direct_ios_fb_url || stage.direct_ios_url || stage.direct_app_url || stage.direct_web_url)
                    : (stage.direct_ios_browser_url || stage.direct_ios_url || stage.direct_app_url || stage.direct_web_url)
                )
              : isAndroid
                ? (stage.direct_android_url || stage.direct_app_url || stage.direct_web_url)
                : stage.direct_web_url
          );
      if (!tiktokTarget) return false;
      if (isIOS) {
        var directAppTarget =
          isInApp
            ? getNativePopupDirectAppLaunchUrl(stage)
            : '';
        if (isTikTokPopup20s && isInApp && stage.direct_ios_fb_url) {
          setTimeout(function() {
            openViaAnchor(stage.direct_ios_fb_url, '_blank', 'noopener noreferrer');
          }, 250);
        } else if (isInApp && directAppTarget) {
          navigateWindowLocation(directAppTarget, {
            preferTopLevel: true,
          });
        } else if (isInApp) {
          navigateWindowLocation(tiktokTarget, {
            preferTopLevel: true,
          });
        } else {
          openViaAnchor(tiktokTarget, '_self', 'noopener');
        }
      } else {
        openViaAnchor(tiktokTarget, isInApp ? '_blank' : '_self', 'noopener');
      }
      var shouldScheduleTikTokInAppFallback =
        isInApp &&
        !(isIOS && isTikTokPopup20s && stage.direct_ios_fb_url);
      if (shouldScheduleTikTokInAppFallback) {
        scheduleLaunchFallback(
          tiktokBrowserTarget || stage.direct_web_url,
          1500,
          { preferTopLevel: true },
        );
      }
      return true;
    }

    if (!targetUrl) return false;
    openViaAnchor(targetUrl, isInApp ? '_blank' : '_self', 'noopener');
    return true;
  }

  function renderOverlayStack(){
    if(!pendingStages.length){
      unlockPageScroll();
      overlayEl.classList.remove('show');
      overlayStackEl.innerHTML='';
      return;
    }
    lockPageScroll();
    overlayEl.classList.add('show');
    overlayStackEl.innerHTML = pendingStages.map(function(stage,index){
      var launchUrl = getNativeAnchorHref(stage);
      var targetAttr = getNativeAnchorTarget(stage);
      var relAttr = getNativeAnchorRel(stage);
      var overlayImage = stage.overlay_image || defaultOverlayImage;
      return '<div class="overlay-card" style="'+getStackStyle(index,pendingStages.length)+'">' +
        '<button class="overlay-close" type="button" data-overlay-close="'+escHtml(stage.stage_key)+'">×</button>' +
        '<a class="overlay-image-hit" href="'+escHtml(launchUrl||stage.direct_web_url||"#")+'" target="'+escHtml(targetAttr)+'" rel="'+escHtml(relAttr)+'" data-overlay-launch="'+escHtml(stage.stage_key)+'">' +
          '<img src="'+escHtml(overlayImage)+'" alt="" />' +
        '</a>' +
      '</div>';
    }).join('');
  }

  function removeStage(stageKey){
    pendingStages = pendingStages.filter(function(stage){ return stage.stage_key !== stageKey; });
    renderOverlayStack();
  }

  function queueStageOverlay(stage) {
    if (!stage || !stage.delay_ms || !isSupportedMobileDevice()) return;
    if (hasPopupDismissCookie(stage.stage_key)) return;
    setTimeout(function(){
      if (hasPopupDismissCookie(stage.stage_key)) return;
      pendingStages.push(stage);
      renderOverlayStack();
    }, stage.delay_ms);
  }

  function openStageForTesting(stageKey) {
    var stage = getStageByKey(stageKey);
    if (!stage) return false;
    pendingStages = pendingStages.filter(function(item){
      return String(item && item.stage_key || '') !== String(stage.stage_key || '');
    });
    pendingStages.push(stage);
    renderOverlayStack();
    return true;
  }

  function handleStageLaunch(stageKey, fallbackUrl) {
    var stage = getStageByKey(stageKey);
    if (!stage) return;
    var launchUrl = fallbackUrl || getStageOpenUrl(stage) || stage.direct_web_url || stage.target_url || '';
    setPopupDismissCookie(stageKey);
    removeStage(stageKey);
    if (stage.use_inline_launch) {
      trackStageClickInBackground(stage);
      if (launchDirectTarget(stage)) {
        return;
      }
    }
    if (launchUrl) {
      if (shouldUseNativeLaunchRoute(stage) &&
          openViaAnchor(
            launchUrl,
            getNativeAnchorTarget(stage),
            getNativeAnchorRel(stage)
          )) {
        return;
      }
      window.location.href = launchUrl;
    }
  }

  function triggerOverlayStageLaunch(stageKey, fallbackUrl) {
    var stage = getStageByKey(stageKey);
    if (!stage) return;
    var nativeLaunchUrl = getNativeAnchorHref(stage) || getStageOpenUrl(stage) || fallbackUrl || ((stage && stage.direct_web_url) || (stage && stage.target_url) || '');
    if (shouldUseNativeLaunchRoute(stage)) {
      setPopupDismissCookie(stageKey);
      removeStage(stageKey);
      if (openViaAnchor(
            nativeLaunchUrl,
            getNativeAnchorTarget(stage),
            getNativeAnchorRel(stage)
          )) {
        return;
      }
      if (nativeLaunchUrl) {
        window.location.href = nativeLaunchUrl;
      }
      return;
    }
    handleStageLaunch(stageKey, fallbackUrl);
  }

  overlayStackEl.addEventListener('click', function(event){
    var closeButton = event.target.closest('[data-overlay-close]');
    if(closeButton){
      event.preventDefault();
      var closeStageKey = closeButton.getAttribute('data-overlay-close') || '';
      var closeStage = getStageByKey(closeStageKey);
      var closeFallbackUrl = getNativeAnchorHref(closeStage) || getStageOpenUrl(closeStage) || ((closeStage && closeStage.direct_web_url) || (closeStage && closeStage.target_url) || '');
      triggerOverlayStageLaunch(closeStageKey, closeFallbackUrl);
      return;
    }
    var launchButton = event.target.closest('[data-overlay-launch]');
    if(launchButton){
      event.preventDefault();
      var stageKey = launchButton.getAttribute('data-overlay-launch') || '';
      var stage = getStageByKey(stageKey);
      var fallbackUrl = launchButton.getAttribute('href') || getStageOpenUrl(stage);
      triggerOverlayStageLaunch(stageKey, fallbackUrl);
    }
  });

  previewBlocksEl.addEventListener('click', function(event){
    var button = event.target.closest('[data-reveal-sensitive]');
    if (!button) return;
    var wrap =
      button.parentElement && button.parentElement.hasAttribute('data-sensitive-wrap')
        ? button.parentElement
        : null;
    revealSensitiveWrap(wrap);
    queueMicrotask(syncSensitiveWraps);
    event.preventDefault();
    event.stopPropagation();
  }, true);

  var sensitiveWrapObserver = new MutationObserver(function(){
    syncSensitiveWraps();
  });
  sensitiveWrapObserver.observe(previewBlocksEl, {
    childList: true,
    subtree: true
  });

  renderBlocks();
  syncSensitiveWraps();
  if (shouldGateFacebookInAppVisit() && !shouldBypassFacebookInAppGateForTikTokPopup()) {
    facebookInAppGate.hidden = false;
    if (isIOSDevice()) tryOpenExternalBrowserFromFacebook();
    return;
  }
  stages.forEach(queueStageOverlay);
  if (popupTest20sBtn) {
    popupTest20sBtn.hidden = !canShowPopupTestButton || !getStageByKey('20s');
    if (canShowPopupTestButton) {
      popupTest20sBtn.addEventListener('click', function(){
        openStageForTesting('20s');
      });
    }
  }
})();
</script>
</body>
</html>`;
}

async function promoteAdminIfNeeded(database, user) {
  const isAdmin = user.role === "admin" || isAdminEmail(user.email);
  if (isAdmin && (user.role !== "admin" || user.plan !== "admin")) {
    await database.updateUserRole(user.id, "admin");
    await database.updateUserPlan(user.id, "admin");
    user.role = "admin";
    user.plan = "admin";
  }
  return isAdmin;
}

async function issueAuthSession(req, res, user, isAdmin = false) {
  const database = await getDb();
  if (req.guestSessionId) {
    await database.claimGuestLinks(req.guestSessionId, user.id);
  }
  await database.recordLoginEvent({
    userId: user.id,
    ...buildLoginDeviceContext(req),
  });
  const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, {
    expiresIn: "30d",
  });
  res.cookie("token", token, {
    ...AUTH_COOKIE_OPTIONS,
    maxAge: 30 * 24 * 3600 * 1000,
  });
  res.json({ user: buildAuthUserPayload(user, isAdmin) });
}

function maybeStartTwoFactorChallenge(res, user) {
  const secret = readEnabledTwoFactorSecret(user);
  if (!secret) return false;
  res.status(202).json(buildTwoFactorChallengeResponse(user));
  return true;
}

async function verifyGoogleCredential(credential) {
  if (!GOOGLE_CLIENT_ID) {
    throw new Error("GOOGLE_LOGIN_DISABLED");
  }
  const response = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
  );
  if (!response.ok) {
    throw new Error("INVALID_GOOGLE_TOKEN");
  }
  const payload = await response.json();
  if (payload.aud !== GOOGLE_CLIENT_ID) {
    throw new Error("INVALID_GOOGLE_AUDIENCE");
  }
  if (payload.email_verified !== "true") {
    throw new Error("GOOGLE_EMAIL_UNVERIFIED");
  }
  return payload;
}

async function verifySupabaseAccessToken(accessToken) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("SUPABASE_LOGIN_DISABLED");
  }
  const response = await fetch(
    `${SUPABASE_URL.replace(/\/$/, "")}/auth/v1/user`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: SUPABASE_SERVICE_ROLE_KEY,
      },
    },
  );
  if (!response.ok) {
    throw new Error("INVALID_SUPABASE_TOKEN");
  }
  return response.json();
}

const AUTH_EMAIL_MAX_LENGTH = 320;
const AUTH_PASSWORD_MAX_LENGTH = 128;
const AUTH_NAME_MAX_LENGTH = 100;

function normalizeAuthEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function isValidAuthEmail(value) {
  return (
    value.length <= AUTH_EMAIL_MAX_LENGTH &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  );
}

const PASSWORD_RESET_RESPONSE =
  "Nếu địa chỉ email này đã đăng ký, BocLink đã gửi liên kết đặt lại mật khẩu. Hãy kiểm tra cả thư rác.";
const passwordResetRequestBuckets = new Map();
const passwordChangeAttemptBuckets = new Map();

function allowPasswordResetRequest(req) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const key = String(req.ip || req.socket?.remoteAddress || "unknown");
  const recent = (passwordResetRequestBuckets.get(key) || []).filter(
    (timestamp) => now - timestamp < windowMs,
  );
  if (recent.length >= 5) {
    passwordResetRequestBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  passwordResetRequestBuckets.set(key, recent);
  if (passwordResetRequestBuckets.size > 5000) {
    for (const [bucketKey, timestamps] of passwordResetRequestBuckets) {
      if (!timestamps.some((timestamp) => now - timestamp < windowMs)) {
        passwordResetRequestBuckets.delete(bucketKey);
      }
      if (passwordResetRequestBuckets.size <= 4000) break;
    }
  }
  return true;
}

function getPasswordChangeAttemptKey(req, userId) {
  const address = String(req.ip || req.socket?.remoteAddress || "unknown");
  return `${userId}:${address}`;
}

function allowPasswordChangeAttempt(req, userId) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const key = getPasswordChangeAttemptKey(req, userId);
  const recent = (passwordChangeAttemptBuckets.get(key) || []).filter(
    (timestamp) => now - timestamp < windowMs,
  );
  if (recent.length >= 5) {
    passwordChangeAttemptBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  passwordChangeAttemptBuckets.set(key, recent);
  if (passwordChangeAttemptBuckets.size > 5000) {
    for (const [bucketKey, timestamps] of passwordChangeAttemptBuckets) {
      if (!timestamps.some((timestamp) => now - timestamp < windowMs)) {
        passwordChangeAttemptBuckets.delete(bucketKey);
      }
      if (passwordChangeAttemptBuckets.size <= 4000) break;
    }
  }
  return true;
}

app.post("/api/auth/password-reset-requests", async (req, res) => {
  const email = normalizeAuthEmail(req.body?.email);
  if (!isValidAuthEmail(email)) {
    return res.status(400).json({ error: "Email chưa đúng định dạng" });
  }
  if (!allowPasswordResetRequest(req)) {
    return res.status(429).json({
      error: "Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau 15 phút.",
    });
  }
  if (!RESEND_API_KEY || !PASSWORD_RESET_FROM) {
    return res.status(503).json({
      error: "Dịch vụ gửi email đặt lại mật khẩu chưa được cấu hình.",
    });
  }

  try {
    const database = await getDb();
    const user = await database.getUserByEmail(email);
    if (!user) return res.json({ ok: true, message: PASSWORD_RESET_RESPONSE });

    const token = createPasswordResetToken();
    const created = await database.createPasswordResetToken({
      userId: user.id,
      tokenHash: hashPasswordResetToken(token),
      expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString(),
    });
    if (created) {
      try {
        await sendPasswordResetEmail({
          apiKey: RESEND_API_KEY,
          from: PASSWORD_RESET_FROM,
          to: user.email,
          baseUrl: resolvePasswordResetBaseUrl({
            configuredBaseUrl: PASSWORD_RESET_BASE_URL,
            requestProtocol: req.protocol,
            requestHost: req.get("host"),
            isProduction: process.env.NODE_ENV === "production",
          }),
          token,
          name: user.name,
        });
      } catch (error) {
        console.error("[password-reset] Email delivery failed", error?.message);
      }
    }
    return res.json({ ok: true, message: PASSWORD_RESET_RESPONSE });
  } catch (error) {
    console.error("[password-reset] Request failed", error?.message);
    return res.status(500).json({ error: "Không thể xử lý yêu cầu lúc này." });
  }
});

app.post("/api/auth/password-resets", async (req, res) => {
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  const password =
    typeof req.body?.password === "string" ? req.body.password : "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return res.status(400).json({ error: "Liên kết đặt lại không hợp lệ hoặc đã hết hạn." });
  }
  if (password.length < 8 || password.length > AUTH_PASSWORD_MAX_LENGTH) {
    return res.status(400).json({ error: "Mật khẩu mới phải có từ 8 đến 128 ký tự." });
  }

  try {
    const database = await getDb();
    const passwordHash = await bcrypt.hash(password, 12);
    const consumed = await database.consumePasswordResetToken({
      tokenHash: hashPasswordResetToken(token),
      passwordHash,
    });
    if (!consumed) {
      return res.status(400).json({ error: "Liên kết đặt lại không hợp lệ hoặc đã hết hạn." });
    }
    res.clearCookie("token", AUTH_COOKIE_OPTIONS);
    return res.json({ ok: true, message: "Mật khẩu đã được cập nhật." });
  } catch (error) {
    console.error("[password-reset] Consume failed", error?.message);
    return res.status(500).json({ error: "Không thể cập nhật mật khẩu lúc này." });
  }
});

app.patch("/api/auth/password", requireAuth, async (req, res) => {
  const currentUser = req.currentUser;
  const currentPassword =
    typeof req.body?.current_password === "string"
      ? req.body.current_password
      : "";
  const newPassword =
    typeof req.body?.new_password === "string" ? req.body.new_password : "";

  if (!currentPassword || !newPassword) {
    return res
      .status(400)
      .json({ error: "Mật khẩu hiện tại và mật khẩu mới là bắt buộc." });
  }
  if (newPassword.length < 8 || newPassword.length > AUTH_PASSWORD_MAX_LENGTH) {
    return res
      .status(400)
      .json({ error: "Mật khẩu mới phải có từ 8 đến 128 ký tự." });
  }
  if (currentPassword.length > AUTH_PASSWORD_MAX_LENGTH) {
    return res.status(400).json({ error: "Mật khẩu hiện tại không đúng." });
  }
  if (newPassword === currentPassword) {
    return res
      .status(400)
      .json({ error: "Mật khẩu mới phải khác mật khẩu hiện tại." });
  }
  if (!allowPasswordChangeAttempt(req, currentUser.id)) {
    return res.status(429).json({
      error: "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút.",
    });
  }

  try {
    const currentPasswordMatches = await bcrypt.compare(
      currentPassword,
      currentUser.password,
    );
    if (!currentPasswordMatches) {
      return res.status(401).json({ error: "Mật khẩu hiện tại không đúng." });
    }

    const database = await getDb();
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await database.changeUserPassword(
      currentUser.id,
      passwordHash,
      new Date().toISOString(),
    );
    passwordChangeAttemptBuckets.delete(
      getPasswordChangeAttemptKey(req, currentUser.id),
    );
    res.clearCookie("token", AUTH_COOKIE_OPTIONS);
    return res.json({
      ok: true,
      message: "Mật khẩu đã được thay đổi. Vui lòng đăng nhập lại.",
    });
  } catch (error) {
    console.error("[password-change] Failed", error?.message);
    return res.status(500).json({ error: "Không thể đổi mật khẩu lúc này." });
  }
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const email = normalizeAuthEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const name = String(req.body?.name || "").trim();
    if (!email || !password)
      return res.status(400).json({ error: "Email và mật khẩu là bắt buộc" });
    if (!isValidAuthEmail(email))
      return res.status(400).json({ error: "Email chưa đúng định dạng" });
    if (password.length < 6)
      return res
        .status(400)
        .json({ error: "Mật khẩu phải có ít nhất 6 ký tự" });
    if (password.length > AUTH_PASSWORD_MAX_LENGTH)
      return res.status(400).json({ error: "Mật khẩu không được quá 128 ký tự" });
    if (name.length > AUTH_NAME_MAX_LENGTH)
      return res.status(400).json({ error: "Họ tên không được quá 100 ký tự" });
    const database = await getDb();
    const normalEmail = email;
    const hashed = await bcrypt.hash(password, 10);
    const isAdmin = isAdminEmail(normalEmail);
    const user = await database.createUser(
      normalEmail,
      hashed,
      name,
      isAdmin ? "admin" : "user",
    );
    if (req.guestSessionId) {
      await database.claimGuestLinks(req.guestSessionId, user.id);
    }
    return issueAuthSession(req, res, user, isAdmin);
  } catch (e) {
    if (e.message === "EMAIL_EXISTS")
      return res.status(400).json({ error: "Email này đã được đăng ký" });
    console.error(e);
    res.status(500).json({ error: "Lỗi server: " + e.message });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = normalizeAuthEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!email || !password)
      return res.status(400).json({ error: "Email và mật khẩu là bắt buộc" });
    if (!isValidAuthEmail(email) || password.length > AUTH_PASSWORD_MAX_LENGTH)
      return res.status(401).json({ error: "Email hoặc mật khẩu không đúng" });
    const database = await getDb();
    const user = await database.getUserByEmail(email);
    if (!user)
      return res.status(401).json({ error: "Email hoặc mật khẩu không đúng" });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok)
      return res.status(401).json({ error: "Email hoặc mật khẩu không đúng" });
    const isAdmin = user.role === "admin" || isAdminEmail(user.email);
    if (isAdmin && (user.role !== "admin" || user.plan !== "admin")) {
      await database.updateUserRole(user.id, "admin");
      await database.updateUserPlan(user.id, "admin");
      user.role = "admin";
      user.plan = "admin";
    }
    if (maybeStartTwoFactorChallenge(res, user)) {
      return;
    }
    return issueAuthSession(req, res, user, isAdmin);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Lỗi server: " + e.message });
  }
});

app.post("/api/auth/google", async (req, res) => {
  try {
    const { credential } = req.body || {};
    if (!credential) {
      return res
        .status(400)
        .json({ error: "Thiếu thông tin đăng nhập Google" });
    }
    const payload = await verifyGoogleCredential(credential);
    const email = (payload.email || "").toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ error: "Google không trả về email" });
    }

    const database = await getDb();
    let user = await database.getUserByEmail(email);
    const name =
      (
        payload.name ||
        payload.given_name ||
        email.split("@")[0] ||
        ""
      ).trim() || null;
    const isAdmin = isAdminEmail(email);

    if (!user) {
      const tempPassword = await bcrypt.hash(
        crypto.randomBytes(32).toString("hex"),
        10,
      );
      user = await database.createUser(
        email,
        tempPassword,
        name,
        isAdmin ? "admin" : "user",
      );
    } else if (!user.name && name) {
      await database.updateUserName(user.id, name);
      user.name = name;
    }

    const effectiveIsAdmin = await promoteAdminIfNeeded(database, user);
    if (maybeStartTwoFactorChallenge(res, user)) {
      return;
    }
    return issueAuthSession(req, res, user, effectiveIsAdmin || isAdmin);
  } catch (e) {
    console.error(e);
    if (e.message === "GOOGLE_LOGIN_DISABLED") {
      return res
        .status(503)
        .json({ error: "Đăng nhập bằng Google chưa được cấu hình" });
    }
    if (
      e.message === "INVALID_GOOGLE_TOKEN" ||
      e.message === "INVALID_GOOGLE_AUDIENCE" ||
      e.message === "GOOGLE_EMAIL_UNVERIFIED"
    ) {
      return res.status(401).json({ error: "Google login không hợp lệ" });
    }
    res.status(500).json({ error: "Lỗi đăng nhập Google: " + e.message });
  }
});

app.post("/api/auth/supabase", async (req, res) => {
  try {
    const { access_token: accessToken } = req.body || {};
    if (!accessToken) {
      return res.status(400).json({ error: "Thiếu access token từ Supabase" });
    }

    const supabaseUser = await verifySupabaseAccessToken(accessToken);
    const email = String(supabaseUser.email || "")
      .toLowerCase()
      .trim();
    if (!email) {
      return res.status(400).json({ error: "Supabase không trả về email" });
    }

    const database = await getDb();
    let user = await database.getUserByEmail(email);
    const metadata =
      supabaseUser.user_metadata || supabaseUser.userMetadata || {};
    const name =
      String(
        metadata.full_name ||
          metadata.name ||
          metadata.username ||
          supabaseUser.display_name ||
          email.split("@")[0] ||
          "",
      ).trim() || null;
    const isAdmin = isAdminEmail(email);

    if (!user) {
      const tempPassword = await bcrypt.hash(
        crypto.randomBytes(32).toString("hex"),
        10,
      );
      user = await database.createUser(
        email,
        tempPassword,
        name,
        isAdmin ? "admin" : "user",
      );
    } else if (!user.name && name) {
      await database.updateUserName(user.id, name);
      user.name = name;
    }

    if (req.guestSessionId) {
      await database.claimGuestLinks(req.guestSessionId, user.id);
    }

    const effectiveIsAdmin = await promoteAdminIfNeeded(database, user);
    if (maybeStartTwoFactorChallenge(res, user)) {
      return;
    }
    return issueAuthSession(req, res, user, effectiveIsAdmin || isAdmin);
  } catch (e) {
    if (e.message === "SUPABASE_LOGIN_DISABLED") {
      return res
        .status(503)
        .json({ error: "Supabase chưa được cấu hình trên máy chủ" });
    }
    if (e.message === "INVALID_SUPABASE_TOKEN") {
      return res.status(401).json({ error: "Đăng nhập Supabase không hợp lệ" });
    }
    console.error(e);
    res.status(500).json({ error: "Lỗi đăng nhập Supabase: " + e.message });
  }
});

app.post("/api/auth/logout", (_, res) => {
  res.clearCookie("token", AUTH_COOKIE_OPTIONS);
  res.json({ ok: true });
});

app.post("/api/auth/logout-all", requireAuth, async (req, res) => {
  try {
    const currentUser = req.currentUser || (await resolveUser(req));
    if (!currentUser) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    await database.revokeUserSessions(currentUser.id, new Date().toISOString());
    res.clearCookie("token", AUTH_COOKIE_OPTIONS);
    res.json({ ok: true });
  } catch (e) {
    res
      .status(500)
      .json({ error: "Không thể đăng xuất tất cả thiết bị: " + e.message });
  }
});

app.get("/api/auth/me", async (req, res) => {
  const user = await resolveUser(req);
  if (!user) return res.json({ user: null });
  res.json({
    user: buildAuthUserPayload(
      user,
      user.role === "admin" || isAdminEmail(user.email),
    ),
  });
});

app.patch("/api/auth/me", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const body = req.body || {};
    const updates = {};
    if (Object.prototype.hasOwnProperty.call(body, "name")) {
      updates.name =
        String(body.name || "")
          .trim()
          .slice(0, 80) || null;
    }
    if (Object.prototype.hasOwnProperty.call(body, "phone")) {
      const phoneInput = String(body.phone || "").trim();
      const phone = phoneInput ? normalizePhoneInput(phoneInput) : null;
      if (phoneInput && !phone) {
        return res
          .status(400)
          .json({ error: "Số điện thoại chưa đúng định dạng" });
      }
      updates.phone = phone;
    }
    if (Object.prototype.hasOwnProperty.call(body, "avatar_url")) {
      const avatarInput = String(body.avatar_url || "").trim();
      const avatarUrl = avatarInput
        ? normalizeAvatarUrlInput(avatarInput)
        : null;
      if (avatarInput && !avatarUrl) {
        return res
          .status(400)
          .json({ error: "Avatar phải là URL hợp lệ hoặc ảnh đã upload" });
      }
      updates.avatar_url = avatarUrl;
    }
    if (Object.prototype.hasOwnProperty.call(body, "affiliate_shopee_url")) {
      const shopeeAffiliateInput = String(
        body.affiliate_shopee_url || "",
      ).trim();
      const shopeeAffiliateUrl = shopeeAffiliateInput
        ? await normalizeSavedShopeeAffiliateUrl(shopeeAffiliateInput)
        : null;
      if (shopeeAffiliateInput && !shopeeAffiliateUrl) {
        return res
          .status(400)
          .json({ error: "Link affiliate Shopee chưa hợp lệ" });
      }
      updates.affiliate_shopee_url = shopeeAffiliateUrl;
    }
    if (Object.prototype.hasOwnProperty.call(body, "affiliate_tiktok_url")) {
      const tiktokAffiliateInput = String(
        body.affiliate_tiktok_url || "",
      ).trim();
      const tiktokAffiliateUrl = tiktokAffiliateInput
        ? normalizeAffiliatePresetUrl(tiktokAffiliateInput, "tiktok")
        : null;
      if (tiktokAffiliateInput && !tiktokAffiliateUrl) {
        return res
          .status(400)
          .json({ error: "Link affiliate TikTok chưa hợp lệ" });
      }
      updates.affiliate_tiktok_url = tiktokAffiliateUrl;
    }
    if (
      Object.prototype.hasOwnProperty.call(
        body,
        "affiliate_tiktok_ios_lab_vt_url",
      )
    ) {
      const tiktokIosLabVtInput = String(
        body.affiliate_tiktok_ios_lab_vt_url || "",
      ).trim();
      const tiktokIosLabVtUrl = tiktokIosLabVtInput
        ? normalizeTikTokLabIosVtUrl(tiktokIosLabVtInput)
        : null;
      if (tiktokIosLabVtInput && !tiktokIosLabVtUrl) {
        return res.status(400).json({
          error:
            "Link TikTok VT cho Lab iPhone/Facebook phải là vt.tiktok.com hoặc vm.tiktok.com",
        });
      }
      updates.affiliate_tiktok_ios_lab_vt_url = tiktokIosLabVtUrl;
    }
    if (
      Object.prototype.hasOwnProperty.call(body, "lab_shared_settings") ||
      Object.prototype.hasOwnProperty.call(body, "lab_shared_settings_json") ||
      Object.prototype.hasOwnProperty.call(body, "affiliate_shopee_sources")
    ) {
      const existingSettings = normalizeUserSettingsBundle(
        user.lab_shared_settings_json || {},
      );
      const nextSettings = {
        ...existingSettings,
      };
      if (
        Object.prototype.hasOwnProperty.call(body, "lab_shared_settings") ||
        Object.prototype.hasOwnProperty.call(body, "lab_shared_settings_json")
      ) {
        const sharedSettingsInput =
          body.lab_shared_settings_json || body.lab_shared_settings || {};
        const rawTikTokIosLabVtUrl = String(
          sharedSettingsInput?.tiktokIosLabVtUrl || "",
        ).trim();
        if (
          rawTikTokIosLabVtUrl &&
          !normalizeTikTokLabIosVtUrl(rawTikTokIosLabVtUrl)
        ) {
          return res.status(400).json({
            error:
              "Link TikTok VT cho Lab iPhone/Facebook phải là vt.tiktok.com hoặc vm.tiktok.com",
          });
        }
        Object.assign(
          nextSettings,
          normalizeUserLabSharedSettings(sharedSettingsInput),
        );
      }
      if (
        Object.prototype.hasOwnProperty.call(body, "affiliate_shopee_sources")
      ) {
        nextSettings.affiliate_shopee_sources =
          await normalizeUserAffiliateShopeeSourcesResolved(
            body.affiliate_shopee_sources || [],
          );
        if (
          !Object.prototype.hasOwnProperty.call(body, "affiliate_shopee_url") &&
          nextSettings.affiliate_shopee_sources.length
        ) {
          const defaultSource =
            nextSettings.affiliate_shopee_sources.find(
              (item) => item.is_default,
            ) || nextSettings.affiliate_shopee_sources[0];
          updates.affiliate_shopee_url =
            defaultSource?.product_url || defaultSource?.url || null;
        }
      }
      updates.lab_shared_settings_json = nextSettings;
    }
    if (!Object.keys(updates).length) {
      return res
        .status(400)
        .json({ error: "Không có thông tin nào để cập nhật" });
    }
    await database.updateUserProfile(user.id, updates);
    const updated = await database.getUserById(user.id);
    if (
      updated.email.toLowerCase() === ADMIN_EMAIL ||
      updated.role === "admin"
    ) {
      updated.plan = "admin";
      updated.role = "admin";
    }
    res.json({
      user: buildAuthUserPayload(
        updated,
        updated.role === "admin" || isAdminEmail(updated.email),
      ),
    });
  } catch (e) {
    res.status(500).json({ error: "Lỗi server: " + e.message });
  }
});

app.delete("/api/auth/me", requireAuth, async (req, res) => {
  try {
    const currentUser = req.currentUser || (await resolveUser(req));
    if (!currentUser) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const deletedCount = await database.deleteUser(currentUser.id);
    if (deletedCount !== 1) {
      return res.status(404).json({ error: "Tài khoản không còn tồn tại" });
    }
    res.clearCookie("token", AUTH_COOKIE_OPTIONS);
    res.json({ ok: true, deleted_count: deletedCount });
  } catch (e) {
    res.status(500).json({ error: "Không thể xóa tài khoản: " + e.message });
  }
});

app.post("/api/affiliate/health", requireAuth, async (req, res) => {
  try {
    const url = String(req.body?.url || "").trim();
    const platform = String(req.body?.platform || "")
      .trim()
      .toLowerCase();
    if (!url) return res.status(400).json({ error: "Thiếu URL để kiểm tra" });
    const normalizedUrl =
      normalizeAffiliatePresetUrl(url, platform) ||
      normalizeAffiliatePresetUrl(url);
    if (!normalizedUrl) {
      return res
        .status(400)
        .json({ error: "Link affiliate không đúng định dạng nền tảng" });
    }
    const result = await fetchAffiliateHealth(normalizedUrl);
    res.json(result);
  } catch (e) {
    res
      .status(500)
      .json({ error: "Không thể kiểm tra link affiliate: " + e.message });
  }
});

app.post("/api/ai/video-metadata", requireAuth, async (req, res) => {
  try {
    const currentUser = req.currentUser || (await resolveUser(req));
    if (!currentUser) return res.status(401).json({ error: "Chưa đăng nhập" });
    const originalUrl = String(req.body?.original_url || "").trim();
    const videoUrl = String(req.body?.video_url || "").trim();
    const imageUrl = String(req.body?.image_url || "").trim();
    const overlayText = String(req.body?.video_overlay_text || "").trim();
    const language =
      String(req.body?.language || "vi")
        .trim()
        .toLowerCase() === "en"
        ? "en"
        : "vi";
    if (!originalUrl && !videoUrl && !imageUrl) {
      return res
        .status(400)
        .json({ error: "Cần ít nhất một nguồn nội dung để AI gợi ý" });
    }
    const suggestion = await generateVideoMetadataSuggestion({
      originalUrl,
      videoUrl,
      imageUrl,
      overlayText,
      language,
      userId: currentUser.id,
    });
    res.json({ ok: true, suggestion });
  } catch (e) {
    if (e.message === "OPENAI_API_KEY_NOT_CONFIGURED") {
      return res
        .status(503)
        .json({ error: "OPENAI_API_KEY chưa được cấu hình trên server" });
    }
    res
      .status(500)
      .json({ error: "Không thể tạo metadata bằng AI: " + e.message });
  }
});

app.get("/api/auth/login-events", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const events = await database.listLoginEvents(
      user.id,
      Number(req.query?.limit || 20),
    );
    res.json({ events });
  } catch (e) {
    res.status(500).json({ error: "Lỗi server: " + e.message });
  }
});

app.post("/api/auth/2fa/setup", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const secret = generateTwoFactorSecret();
    await database.updateUserTwoFactor(user.id, {
      two_factor_pending_secret: encryptSensitiveValue(secret),
    });
    res.json({
      setup: {
        secret,
        manual_entry_key: secret.match(/.{1,4}/g)?.join(" ") || secret,
        otpauth_url: buildTwoFactorProvisioningUri(user, secret),
      },
    });
  } catch (e) {
    res.status(500).json({ error: "Không thể khởi tạo 2FA: " + e.message });
  }
});

app.post("/api/auth/2fa/enable", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const pendingSecret = readPendingTwoFactorSecret(user);
    if (!pendingSecret) {
      return res
        .status(400)
        .json({ error: "Chưa có phiên thiết lập 2FA nào đang mở" });
    }
    if (!verifyTotpCode(pendingSecret, req.body?.code)) {
      return res
        .status(400)
        .json({ error: "Mã 2FA không đúng hoặc đã hết hạn" });
    }
    const database = await getDb();
    await database.updateUserTwoFactor(user.id, {
      two_factor_enabled: true,
      two_factor_secret: encryptSensitiveValue(pendingSecret),
      two_factor_pending_secret: null,
      two_factor_enabled_at: new Date().toISOString(),
    });
    const updated = await database.getUserById(user.id);
    res.json({
      ok: true,
      user: buildAuthUserPayload(
        updated,
        updated.role === "admin" || isAdminEmail(updated.email),
      ),
    });
  } catch (e) {
    res.status(500).json({ error: "Không thể bật 2FA: " + e.message });
  }
});

app.post("/api/auth/2fa/disable", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const secret = readEnabledTwoFactorSecret(user);
    if (!secret) {
      return res.status(400).json({ error: "Tài khoản chưa bật 2FA" });
    }
    if (!verifyTotpCode(secret, req.body?.code)) {
      return res
        .status(400)
        .json({ error: "Mã 2FA không đúng hoặc đã hết hạn" });
    }
    const database = await getDb();
    await database.updateUserTwoFactor(user.id, {
      two_factor_enabled: false,
      two_factor_secret: null,
      two_factor_pending_secret: null,
      two_factor_enabled_at: null,
    });
    const updated = await database.getUserById(user.id);
    res.json({
      ok: true,
      user: buildAuthUserPayload(
        updated,
        updated.role === "admin" || isAdminEmail(updated.email),
      ),
    });
  } catch (e) {
    res.status(500).json({ error: "Không thể tắt 2FA: " + e.message });
  }
});

app.post("/api/auth/2fa/login", async (req, res) => {
  try {
    const payload = parseTwoFactorChallengeToken(req.body?.challenge_token);
    const database = await getDb();
    const user = await database.getUserById(payload.userId);
    if (!user) {
      return res.status(401).json({ error: "Phiên xác minh đã hết hạn" });
    }
    if (user.role === "admin" || isAdminEmail(user.email)) {
      user.plan = "admin";
      user.role = "admin";
    }
    const secret = readEnabledTwoFactorSecret(user);
    if (!secret) {
      return res.status(400).json({ error: "Tài khoản chưa bật 2FA" });
    }
    if (!verifyTotpCode(secret, req.body?.code)) {
      return res
        .status(400)
        .json({ error: "Mã 2FA không đúng hoặc đã hết hạn" });
    }
    const isAdmin = user.role === "admin" || isAdminEmail(user.email);
    return issueAuthSession(req, res, user, isAdmin);
  } catch (e) {
    if (
      e.message === "INVALID_TWO_FACTOR_CHALLENGE" ||
      /jwt/i.test(e.message || "")
    ) {
      return res
        .status(401)
        .json({ error: "Phiên xác minh 2FA không còn hợp lệ" });
    }
    res
      .status(500)
      .json({ error: "Không thể hoàn tất đăng nhập 2FA: " + e.message });
  }
});

app.get("/api/billing/config", requireAuth, async (req, res) => {
  const user = await resolveUser(req);
  if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
  const database = await getDb();
  const requests = await database.listPaymentRequestsByUser(user.id, 5);
  res.json({
    config: getPaymentConfig(),
    requests,
  });
});

app.post("/api/billing/requests", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const planMeta = getBillingPlanMeta(req.body?.plan);
    if (!planMeta) {
      return res.status(400).json({ error: "Gói thanh toán không hợp lệ" });
    }
    if (!canPurchaseBillingPlan(getEffectiveUserPlan(user), planMeta.code)) {
      return res.status(409).json({
        error: "Không thể thanh toán để chuyển xuống gói thấp hơn hoặc thay đổi gói admin",
      });
    }
    const database = await getDb();
    const activeRequest = await database.getLatestActivePaymentRequestByUser(
      user.id,
    );
    if (activeRequest?.status === "submitted") {
      return res.status(409).json({
        error: "Bạn đã có yêu cầu thanh toán đang chờ admin duyệt",
        request: activeRequest,
        config: getPaymentConfig(),
        active: true,
      });
    }
    if (activeRequest?.status === "awaiting_payment") {
      const transferNote = buildPaymentTransferNote(
        user,
        planMeta.code,
        activeRequest.reference_code,
      );
      const reusedRequest = await database.updatePaymentRequest(
        activeRequest.id,
        {
          plan: planMeta.code,
          amount: planMeta.amount,
          currency: "VND",
          period_months: planMeta.period_months,
          transfer_note: transferNote,
          payer_note:
            String(req.body?.payer_note || activeRequest.payer_note || "")
              .trim()
              .slice(0, 240) || null,
        },
      );
      return res.status(200).json({
        request: reusedRequest,
        config: getPaymentConfig(),
        reused: true,
      });
    }
    const referenceCode = `PAY${Date.now().toString(36).toUpperCase()}${nanoid(4).toUpperCase()}`;
    const transferNote = buildPaymentTransferNote(
      user,
      planMeta.code,
      referenceCode,
    );
    const request = await database.createPaymentRequest({
      user_id: user.id,
      user_email: user.email,
      user_name: user.name || null,
      plan: planMeta.code,
      amount: planMeta.amount,
      currency: "VND",
      period_months: planMeta.period_months,
      status: "awaiting_payment",
      reference_code: referenceCode,
      transfer_note: transferNote,
      payer_note:
        String(req.body?.payer_note || "")
          .trim()
          .slice(0, 240) || null,
    });
    res.status(201).json({
      request,
      config: getPaymentConfig(),
    });
  } catch (e) {
    if (e.message === "PAYMENT_REQUEST_ACTIVE_EXISTS") {
      return res.status(409).json({
        error: "Bạn đã có yêu cầu thanh toán đang hoạt động. Vui lòng tải lại trang.",
      });
    }
    res
      .status(500)
      .json({ error: "Không thể tạo yêu cầu thanh toán: " + e.message });
  }
});

app.patch("/api/billing/requests/:id/submit", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const requestId = Number(req.params.id);
    const database = await getDb();
    const request = await database.getPaymentRequestById(requestId);
    if (!request || Number(request.user_id) !== Number(user.id)) {
      return res
        .status(404)
        .json({ error: "Không tìm thấy yêu cầu thanh toán" });
    }
    if (request.status === "submitted") {
      return res
        .status(409)
        .json({ error: "Yêu cầu này đã được gửi chờ admin duyệt" });
    }
    if (request.status !== "awaiting_payment") {
      return res.status(400).json({
        error: "Chỉ yêu cầu đang chờ thanh toán mới được gửi xác nhận",
      });
    }
    const updated = await database.updatePaymentRequest(requestId, {
      status: "submitted",
      payer_note:
        String(req.body?.payer_note || request.payer_note || "")
          .trim()
          .slice(0, 240) || null,
      submitted_at: new Date().toISOString(),
    });
    res.json({ request: updated });
  } catch (e) {
    res
      .status(500)
      .json({ error: "Không thể gửi xác nhận thanh toán: " + e.message });
  }
});

app.get("/api/team/workspace", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const context = await resolveWorkspaceContext(database, user);
    if (!context)
      return res.status(404).json({ error: "Không tìm thấy workspace" });
    res.json(buildTeamWorkspacePayload(context, user));
  } catch (e) {
    res.status(500).json({ error: "Không thể tải workspace: " + e.message });
  }
});

app.post("/api/team/members", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const context = await resolveWorkspaceContext(database, user);
    if (!context)
      return res.status(404).json({ error: "Không tìm thấy workspace" });
    if (
      !canManageWorkspaceMembers(context.membership, context.workspace, user)
    ) {
      return res
        .status(403)
        .json({ error: "Chỉ owner mới có thể mời thành viên" });
    }
    const email = String(req.body?.email || "")
      .trim()
      .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Email mời không hợp lệ" });
    }
    const role = normalizeInvitableWorkspaceRole(req.body?.role);
    const members = await database.listWorkspaceMembers(context.workspace.id);
    if (members.length >= getWorkspaceSeatLimitForUser(user)) {
      return res.status(403).json({
        error: "Workspace đã chạm giới hạn seat của gói hiện tại",
        upgrade: true,
      });
    }
    const existing = await database.getWorkspaceMemberByWorkspaceAndEmail(
      context.workspace.id,
      email,
    );
    if (existing) {
      return res.status(400).json({ error: "Email này đã có trong workspace" });
    }
    const invitedUser = await database.getUserByEmail(email);
    await database.upsertWorkspaceMember(context.workspace.id, {
      user_id: invitedUser?.id || null,
      email,
      display_name: invitedUser?.name || email.split("@")[0],
      role,
      status: "pending",
      invited_by: user.id,
      joined_at: null,
    });
    const nextContext = await resolveWorkspaceContext(database, user);
    res.json(buildTeamWorkspacePayload(nextContext, user));
  } catch (e) {
    res.status(500).json({ error: "Không thể mời thành viên: " + e.message });
  }
});

app.patch("/api/team/members/:id", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const context = await resolveWorkspaceContext(database, user);
    if (!context)
      return res.status(404).json({ error: "Không tìm thấy workspace" });
    if (
      !canManageWorkspaceMembers(context.membership, context.workspace, user)
    ) {
      return res
        .status(403)
        .json({ error: "Chỉ owner mới có thể cập nhật thành viên" });
    }
    const memberId = Number(req.params.id);
    const member = await database.getWorkspaceMemberById(memberId);
    if (
      !member ||
      Number(member.workspace_id) !== Number(context.workspace.id)
    ) {
      return res.status(404).json({ error: "Không tìm thấy thành viên" });
    }
    if (normalizeWorkspaceRole(member.role) === "owner") {
      return res.status(400).json({ error: "Không thể đổi trạng thái owner" });
    }
    const requestedStatus = normalizeWorkspaceStatus(req.body?.status);
    if (
      normalizeWorkspaceStatus(member.status) === "pending" &&
      requestedStatus !== "pending"
    ) {
      return res.status(400).json({
        error: "Lời mời đang chờ user xác nhận, owner không thể tự kích hoạt",
      });
    }
    await database.updateWorkspaceMember(memberId, {
      status: requestedStatus,
      joined_at:
        requestedStatus === "active"
          ? member.joined_at || new Date().toISOString()
          : member.joined_at,
    });
    const nextContext = await resolveWorkspaceContext(database, user);
    res.json(buildTeamWorkspacePayload(nextContext, user));
  } catch (e) {
    res
      .status(500)
      .json({ error: "Không thể cập nhật thành viên: " + e.message });
  }
});

app.delete("/api/team/members/:id", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const context = await resolveWorkspaceContext(database, user);
    if (!context)
      return res.status(404).json({ error: "Không tìm thấy workspace" });
    if (
      !canManageWorkspaceMembers(context.membership, context.workspace, user)
    ) {
      return res
        .status(403)
        .json({ error: "Chỉ owner mới có thể gỡ thành viên" });
    }
    const memberId = Number(req.params.id);
    const member = await database.getWorkspaceMemberById(memberId);
    if (
      !member ||
      Number(member.workspace_id) !== Number(context.workspace.id)
    ) {
      return res.status(404).json({ error: "Không tìm thấy thành viên" });
    }
    if (normalizeWorkspaceRole(member.role) === "owner") {
      return res
        .status(400)
        .json({ error: "Không thể gỡ owner khỏi workspace" });
    }
    await database.deleteWorkspaceMember(memberId);
    const nextContext = await resolveWorkspaceContext(database, user);
    res.json(buildTeamWorkspacePayload(nextContext, user));
  } catch (e) {
    res.status(500).json({ error: "Không thể gỡ thành viên: " + e.message });
  }
});

app.post("/api/team/templates", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const context = await resolveWorkspaceContext(database, user);
    if (!context)
      return res.status(404).json({ error: "Không tìm thấy workspace" });
    if (!canManageWorkspaceTemplates(context.membership)) {
      return res
        .status(403)
        .json({ error: "Vai trò hiện tại không thể tạo mẫu chung" });
    }
    const sourceLinkIds = Array.isArray(req.body?.source_link_ids)
      ? req.body.source_link_ids
      : [req.body?.source_link_id];
    const normalizedSourceLinkIds = [
      ...new Set(
        sourceLinkIds
          .map((value) => Number(value))
          .filter((value) => Number.isInteger(value) && value > 0),
      ),
    ];
    if (!normalizedSourceLinkIds.length) {
      return res.status(400).json({ error: "Thiếu link nguồn để tạo mẫu" });
    }
    if (normalizedSourceLinkIds.length > 5) {
      return res
        .status(400)
        .json({ error: "Chỉ được chọn tối đa 5 link nguồn mỗi lần" });
    }
    const requestedMediaLinkId = Number(req.body?.media_link_id);
    const uploadedMediaKind = String(req.body?.uploaded_media_kind || "")
      .trim()
      .toLowerCase();
    const uploadedMediaUrl = String(req.body?.uploaded_media_url || "").trim();
    const uploadedMediaThumb = String(
      req.body?.uploaded_media_thumb || "",
    ).trim();
    const hasUploadedMedia =
      (uploadedMediaKind === "video" || uploadedMediaKind === "image") &&
      !!uploadedMediaUrl;
    if (
      !hasUploadedMedia &&
      Number.isInteger(requestedMediaLinkId) &&
      requestedMediaLinkId > 0 &&
      !normalizedSourceLinkIds.includes(requestedMediaLinkId)
    ) {
      return res
        .status(400)
        .json({ error: "Media đại diện phải nằm trong nhóm link đã chọn" });
    }
    const requestedName = String(req.body?.name || "").trim();
    const sourceLinks = [];
    for (const sourceLinkId of normalizedSourceLinkIds) {
      const sourceLink = await database.getLinkById(sourceLinkId);
      if (!sourceLink) {
        return res.status(404).json({ error: "Không tìm thấy link nguồn" });
      }
      const canUseSourceLink =
        Number(sourceLink.user_id || 0) === Number(user.id) ||
        (sourceLink.workspace_id &&
          Number(sourceLink.workspace_id) === Number(context.workspace.id));
      if (!canUseSourceLink) {
        return res
          .status(403)
          .json({ error: "Bạn không có quyền dùng link này làm mẫu" });
      }
      sourceLinks.push(sourceLink);
    }
    const primarySourceLink = sourceLinks[0];
    const mediaLink = hasUploadedMedia
      ? null
      : sourceLinks.find((link) => Number(link.id) === requestedMediaLinkId) ||
        sourceLinks.find((link) => link.video_url || link.og_image) ||
        null;
    if (
      !hasUploadedMedia &&
      (!mediaLink || (!mediaLink.video_url && !mediaLink.og_image))
    ) {
      return res.status(400).json({
        error:
          "Can it nhat 1 link da chon co video hoac anh preview, hoac ban tai media tu may",
      });
    }
    const baseTemplateName =
      requestedName ||
      mediaLink?.og_title ||
      mediaLink?.alias ||
      mediaLink?.short_code ||
      primarySourceLink?.og_title ||
      "Template";
    const templateName = formatWorkspaceDisplayName(
      baseTemplateName,
      "Template",
    );
    await database.createWorkspaceTemplate({
      workspace_id: context.workspace.id,
      created_by_user_id: user.id,
      source_link_id: primarySourceLink?.id || null,
      media_link_id: mediaLink?.id || null,
      source_link_ids_json: normalizedSourceLinkIds,
      name: templateName,
      og_title: mediaLink?.og_title || templateName,
      og_desc: mediaLink?.og_desc || null,
      og_image:
        uploadedMediaKind === "image"
          ? uploadedMediaUrl
          : uploadedMediaKind === "video"
            ? uploadedMediaThumb || mediaLink?.og_image || null
            : mediaLink?.og_image || null,
      link_type:
        mediaLink?.link_type || primarySourceLink?.link_type || "direct",
      video_url:
        uploadedMediaKind === "video"
          ? uploadedMediaUrl
          : mediaLink?.video_url || null,
      video_overlay_text: mediaLink?.video_overlay_text || null,
      domain_hostname:
        mediaLink?.domain_hostname ||
        primarySourceLink?.domain_hostname ||
        null,
    });
    const nextContext = await resolveWorkspaceContext(database, user);
    res.json(buildTeamWorkspacePayload(nextContext, user));
  } catch (e) {
    res.status(500).json({ error: "Không thể tạo mẫu chung: " + e.message });
  }
});

app.patch("/api/team/templates/:id", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const context = await resolveWorkspaceContext(database, user);
    if (!context)
      return res.status(404).json({ error: "Không tìm thấy workspace" });
    const templateId = Number(req.params.id);
    if (!Number.isInteger(templateId) || templateId < 1) {
      return res.status(400).json({ error: "Thiếu mẫu chung cần sửa" });
    }
    const template = await database.getWorkspaceTemplateById(templateId);
    if (
      !template ||
      Number(template.workspace_id || 0) !== Number(context.workspace.id)
    ) {
      return res.status(404).json({ error: "Không tìm thấy mẫu chung" });
    }
    if (!canEditWorkspaceTemplate(context.membership, template, user)) {
      return res
        .status(403)
        .json({ error: "Chi nguoi tao mau moi duoc sua mau chung" });
    }
    const sourceLinkId = Number(req.body?.source_link_id);
    if (!Number.isInteger(sourceLinkId) || sourceLinkId < 1) {
      return res
        .status(400)
        .json({ error: "Thiếu link nguồn để cập nhật mẫu" });
    }
    const sourceLink = await database.getLinkById(sourceLinkId);
    if (!sourceLink)
      return res.status(404).json({ error: "Không tìm thấy link nguồn" });
    const canUseSourceLink =
      Number(sourceLink.user_id || 0) === Number(user.id) ||
      (sourceLink.workspace_id &&
        Number(sourceLink.workspace_id) === Number(context.workspace.id));
    if (!canUseSourceLink) {
      return res
        .status(403)
        .json({ error: "Bạn không có quyền dùng link này làm mẫu" });
    }
    const templateName = formatWorkspaceDisplayName(
      req.body?.name ||
        sourceLink.og_title ||
        sourceLink.alias ||
        sourceLink.short_code ||
        "Template",
      "Template",
    );
    await database.updateWorkspaceTemplate(template.id, {
      source_link_id: sourceLink.id,
      name: templateName,
      og_title: sourceLink.og_title || null,
      og_desc: sourceLink.og_desc || null,
      og_image: sourceLink.og_image || null,
      link_type: sourceLink.link_type || "direct",
      video_url: sourceLink.video_url || null,
      video_overlay_text: sourceLink.video_overlay_text || null,
      domain_hostname: sourceLink.domain_hostname || null,
    });
    const nextContext = await resolveWorkspaceContext(database, user);
    res.json(buildTeamWorkspacePayload(nextContext, user));
  } catch (e) {
    res.status(500).json({ error: "Không thể sửa mẫu chung: " + e.message });
  }
});

app.delete("/api/team/templates/:id", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const context = await resolveWorkspaceContext(database, user);
    if (!context)
      return res.status(404).json({ error: "Không tìm thấy workspace" });
    const templateId = Number(req.params.id);
    if (!Number.isInteger(templateId) || templateId < 1) {
      return res.status(400).json({ error: "Thiếu mẫu chung cần xóa" });
    }
    const template = await database.getWorkspaceTemplateById(templateId);
    if (
      !template ||
      Number(template.workspace_id || 0) !== Number(context.workspace.id)
    ) {
      return res.status(404).json({ error: "Không tìm thấy mẫu chung" });
    }
    if (!canEditWorkspaceTemplate(context.membership, template, user)) {
      return res
        .status(403)
        .json({ error: "Chi nguoi tao mau moi duoc xoa mau chung" });
    }
    await database.deleteWorkspaceTemplate(template.id);
    const nextContext = await resolveWorkspaceContext(database, user);
    res.json(buildTeamWorkspacePayload(nextContext, user));
  } catch (e) {
    res.status(500).json({ error: "Không thể xóa mẫu chung: " + e.message });
  }
});

app.post("/api/team/invitations/:id/accept", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const memberId = Number(req.params.id);
    const member = await database.getWorkspaceMemberById(memberId);
    if (!member)
      return res.status(404).json({ error: "Không tìm thấy lời mời" });
    const normalizedEmail = String(user.email || "")
      .trim()
      .toLowerCase();
    const canAccept =
      (member.user_id && Number(member.user_id) === Number(user.id)) ||
      (normalizedEmail &&
        String(member.email || "")
          .trim()
          .toLowerCase() === normalizedEmail);
    if (!canAccept) {
      return res
        .status(403)
        .json({ error: "Bạn không thể xác nhận lời mời này" });
    }
    if (normalizeWorkspaceStatus(member.status) !== "pending") {
      return res
        .status(400)
        .json({ error: "Lời mời này không còn ở trạng thái chờ" });
    }
    await database.updateWorkspaceMember(memberId, {
      user_id: user.id,
      display_name:
        user.name ||
        member.display_name ||
        normalizedEmail.split("@")[0] ||
        "Member",
      status: "active",
      joined_at: member.joined_at || new Date().toISOString(),
    });
    const context = await resolveWorkspaceContext(database, user);
    if (!context)
      return res.status(404).json({ error: "Không tìm thấy workspace" });
    res.json(buildTeamWorkspacePayload(context, user));
  } catch (e) {
    res
      .status(500)
      .json({ error: "Không thể chấp nhận lời mời: " + e.message });
  }
});

app.post("/api/team/invitations/:id/decline", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const memberId = Number(req.params.id);
    const member = await database.getWorkspaceMemberById(memberId);
    if (!member)
      return res.status(404).json({ error: "Không tìm thấy lời mời" });
    const normalizedEmail = String(user.email || "")
      .trim()
      .toLowerCase();
    const canDecline =
      (member.user_id && Number(member.user_id) === Number(user.id)) ||
      (normalizedEmail &&
        String(member.email || "")
          .trim()
          .toLowerCase() === normalizedEmail);
    if (!canDecline) {
      return res
        .status(403)
        .json({ error: "Bạn không thể từ chối lời mời này" });
    }
    if (normalizeWorkspaceStatus(member.status) !== "pending") {
      return res
        .status(400)
        .json({ error: "Lời mời này không còn ở trạng thái chờ" });
    }
    await database.deleteWorkspaceMember(memberId);
    const context = await resolveWorkspaceContext(database, user);
    if (!context)
      return res.status(404).json({ error: "Không tìm thấy workspace" });
    res.json(buildTeamWorkspacePayload(context, user));
  } catch (e) {
    res.status(500).json({ error: "Không thể từ chối lời mời: " + e.message });
  }
});

app.get("/api/bio/me", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const existing = await database.getBioProfileByUserId(user.id);
    const parsedSource = parseBioLinkSource(existing?.link_source);
    const fallbackSlug = normalizeBioSlug(
      existing?.slug ||
        user.name ||
        user.email?.split("@")[0] ||
        `user-${user.id}`,
      `user-${user.id}`,
    );
    const profile = existing
      ? {
          ...existing,
          link_source: parsedSource.mode,
          link_order: parsedSource.order,
        }
      : {
          user_id: user.id,
          slug: fallbackSlug,
          title: user.name || "",
          subtitle: "Link-in-bio page được tạo từ BocLink.click.",
          avatar: (user.name || "D").charAt(0).toUpperCase(),
          accent: "#3b82f6",
          link_count: 5,
          link_source: "recent",
          link_order: [],
          is_published: true,
        };
    res.json({ profile });
  } catch (e) {
    res.status(500).json({ error: "Lỗi server: " + e.message });
  }
});

app.patch("/api/bio/me", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Chưa đăng nhập" });
    const database = await getDb();
    const rawSlug = normalizeBioSlug(
      req.body?.slug,
      user.email?.split("@")[0] || `user-${user.id}`,
    );
    if (!rawSlug) return res.status(400).json({ error: "Slug không hợp lệ" });
    const taken = await database.getBioProfileBySlug(rawSlug);
    if (taken && taken.user_id !== user.id)
      return res.status(400).json({ error: "Slug này đã được dùng" });
    const linkOrder = normalizeBioLinkOrder(req.body?.link_order);
    const profile = await database.upsertBioProfile(user.id, {
      slug: rawSlug,
      title: String(req.body?.title || "")
        .trim()
        .slice(0, 120),
      subtitle: String(req.body?.subtitle || "")
        .trim()
        .slice(0, 220),
      avatar: String(req.body?.avatar || "")
        .trim()
        .slice(0, 220),
      accent: String(req.body?.accent || "#3b82f6").trim(),
      link_count: Number(req.body?.link_count || 5),
      link_source: serializeBioLinkSource(
        String(req.body?.link_source || "recent").trim(),
        linkOrder,
      ),
      link_order: linkOrder,
      is_published: req.body?.is_published !== false,
    });
    const parsedSource = parseBioLinkSource(profile.link_source);
    res.json({
      profile: {
        ...profile,
        link_source: parsedSource.mode,
        link_order: parsedSource.order,
      },
    });
  } catch (e) {
    res.status(500).json({ error: "Lỗi server: " + e.message });
  }
});

app.post(
  "/api/upload-image",
  requireAuth,
  upload.single("image"),
  async (req, res) => {
    const user = await resolveUser(req);
    const plan = user?.plan || "free";
    const uploadScope = String(req.query?.scope || "")
      .trim()
      .toLowerCase();
    const isAvatarUpload = uploadScope === "avatar";
    if (!isAvatarUpload && !PLANS[plan]?.upload)
      return res
        .status(403)
        .json({ error: "Tính năng này yêu cầu gói Pro", upgrade: true });
    if (!req.file)
      return res
        .status(400)
        .json({ error: "Không có file hoặc định dạng không hợp lệ" });
    try {
      if (R2_IMAGE_OK && req.file.buffer) {
        const result = await uploadImageBufferToR2(req.file.buffer, {
          originalName: req.file.originalname,
          contentType: req.file.mimetype,
        });
        return res.json(result);
      }
      if (CLOUDINARY_OK && req.file.buffer) {
        const result = await uploadToCloudinary(
          req.file.buffer,
          req.file.originalname,
          "image",
        );
        return res.json({
          url: result.secure_url,
          public_id: result.public_id,
          source: "cloudinary",
        });
      } else {
        return res.json({
          url: `/uploads/${req.file.filename}`,
          source: "local",
        });
      }
    } catch (e) {
      console.error("[upload-image]", e.message);
      return res.status(500).json({ error: "Upload thất bại: " + e.message });
    }
  },
);

app.get("/api/upload-video/signature", requireAuth, async (req, res) => {
  const user = await resolveUser(req);
  const plan = user?.plan || "free";
  if (!PLANS[plan]?.videoLink) {
    return res
      .status(403)
      .json({ error: "Tính năng này yêu cầu gói Pro", upgrade: true });
  }
  try {
    if (R2_VIDEO_OK) {
      const signed = await createR2VideoUploadSignature({
        originalName: String(req.query?.filename || "").trim(),
        contentType: String(req.query?.content_type || "").trim(),
      });
      return res.json({
        provider: "r2",
        upload_url: signed.uploadUrl,
        public_url: signed.publicUrl,
        key: signed.key,
        content_type: signed.contentType,
        max_bytes: CLOUDINARY_VIDEO_MAX_BYTES,
      });
    }
    if (!CLOUDINARY_OK) {
      return res.status(503).json({
        error: "Chưa cấu hình upload video trực tiếp",
      });
    }
    const signed = createCloudinaryVideoUploadSignature();
    return res.json({
      provider: "cloudinary",
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      folder: CLOUDINARY_VIDEO_FOLDER,
      timestamp: signed.timestamp,
      public_id: signed.publicId,
      signature: signed.signature,
      max_bytes: CLOUDINARY_VIDEO_MAX_BYTES,
    });
  } catch (e) {
    console.error("[upload-video-signature]", e.message);
    if (e.message === "VIDEO_TYPE_NOT_SUPPORTED") {
      return res.status(400).json({
        error: "Định dạng video chưa được hỗ trợ",
      });
    }
    return res.status(500).json({
      error: "Không tạo được cấu hình upload video",
    });
  }
});

async function handleAdminInit(req, res) {
  const user = await resolveUser(req);
  if (!user || !isAdminEmail(user.email)) {
    return res
      .status(403)
      .json({ error: "Không có quyền – cần đăng nhập bằng admin email trước" });
  }
  const database = await getDb();
  await database.updateUserRole(user.id, "admin");
  await database.updateUserPlan(user.id, "admin");
  res.json({
    ok: true,
    message: `✅ User ${user.email} đã được set role=admin, plan=admin`,
  });
}
app.get("/api/admin/init", handleAdminInit);
app.post("/api/admin/init", handleAdminInit);

async function checkAdmin(req, res) {
  const user = await resolveUser(req);
  if (!user || (user.role !== "admin" && !isAdminEmail(user.email))) {
    res.status(403).json({ error: "Không có quyền truy cập" });
    return null;
  }
  if (isAdminEmail(user.email) && user.role !== "admin") {
    const database = await getDb();
    await database.updateUserRole(user.id, "admin");
    await database.updateUserPlan(user.id, "admin");
  }
  return user;
}

app.get("/api/admin/users", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    const users = await database.getAllUsers();
    res.json({
      users,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/admin/users/:id/links", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId < 1) {
      return res.status(400).json({ error: "User không hợp lệ" });
    }
    const database = await getDb();
    const targetUser = await database.getUserById(userId);
    if (!targetUser) {
      return res.status(404).json({ error: "Không tìm thấy người dùng" });
    }
    const publicBaseUrl = await getPublicBaseUrl();
    const links = (await database.getLinksByUserId(userId)).map((link) => ({
      ...attachVideoOverlayPublicFields(link),
      short_url: buildLinkShortUrl(link, publicBaseUrl),
    }));
    return res.json({ links });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.patch(
  "/api/admin/users/:userId/links/:linkId/tiktok-source",
  requireAdmin,
  async (req, res) => {
    const adminUser = await checkAdmin(req, res);
    if (!adminUser) return;
    try {
      const userId = Number(req.params.userId);
      const linkId = Number(req.params.linkId);
      const enabled = req.body?.enabled;
      if (
        !Number.isInteger(userId) ||
        userId < 1 ||
        !Number.isInteger(linkId) ||
        linkId < 1 ||
        typeof enabled !== "boolean"
      ) {
        return res
          .status(400)
          .json({ error: "Yêu cầu chuyển URL không hợp lệ" });
      }

      const database = await getDb();
      const link = await database.getLinkById(linkId);
      if (!link || Number(link.user_id) !== userId) {
        return res
          .status(404)
          .json({ error: "Không tìm thấy link của người dùng này" });
      }

      const update = buildAdminTikTokSourceOverrideUpdate(
        link,
        adminUser.affiliate_tiktok_url,
        enabled,
      );
      if (!update) {
        return res.status(400).json({
          error: enabled
            ? "Hãy lưu URL affiliate TikTok mặc định trong Tài khoản trước"
            : "Link này không có URL nguồn cũ để khôi phục",
        });
      }

      await database.updateLink(linkId, update);
      const updated = await database.getLinkById(linkId);
      const publicBaseUrl = await getPublicBaseUrl();
      return res.json({
        link: {
          ...attachVideoOverlayPublicFields(updated),
          short_url: buildLinkShortUrl(updated, publicBaseUrl),
        },
      });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  },
);

app.get(
  "/api/admin/users/location-analytics",
  requireAdmin,
  async (req, res) => {
    if (!(await checkAdmin(req, res))) return;
    try {
      const database = await getDb();
      const locationAnalytics =
        await database.getAdminUserLocationAnalytics(5000);
      const countries = (locationAnalytics?.countries || []).map((country) => ({
        ...country,
        country_name_en: getCountryEnglishNameFromCode(country.country_code),
      }));
      res.json({
        locationAnalytics: {
          total_users_with_location: Number(
            locationAnalytics?.total_users_with_location || 0,
          ),
          total_users_without_location: Number(
            locationAnalytics?.total_users_without_location || 0,
          ),
          countries,
          top_countries: countries.slice(0, 8),
        },
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  },
);

app.get("/api/admin/payments", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    const requests = await database.listPaymentRequests(300);
    res.json({ requests, config: getPaymentConfig() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch("/api/admin/payments/:id", requireAdmin, async (req, res) => {
  const adminUser = await checkAdmin(req, res);
  if (!adminUser) return;
  try {
    const database = await getDb();
    const requestId = Number(req.params.id);
    const action = String(req.body?.status || "")
      .trim()
      .toLowerCase();
    if (!["approved", "rejected"].includes(action)) {
      return res.status(400).json({ error: "Trạng thái duyệt không hợp lệ" });
    }
    const updated = await database.reviewPaymentRequest({
      requestId,
      adminUserId: adminUser.id,
      action,
      adminNote: String(req.body?.admin_note || "").trim().slice(0, 240) || null,
    });
    const requests = await database.listPaymentRequests(300);
    res.json({ request: updated, requests });
  } catch (e) {
    if (/PAYMENT_REQUEST_NOT_FOUND|PAYMENT_USER_NOT_FOUND/.test(e.message || "")) {
      return res.status(404).json({ error: "Không tìm thấy yêu cầu hoặc người dùng thanh toán" });
    }
    if (/PAYMENT_REQUEST_ALREADY_REVIEWED/.test(e.message || "")) {
      return res.status(409).json({
        error: "Yêu cầu đã được xử lý bởi một phiên quản trị khác. Vui lòng tải lại.",
      });
    }
    if (/PAYMENT_PLAN_DOWNGRADE_NOT_ALLOWED/.test(e.message || "")) {
      return res.status(409).json({ error: "Không thể duyệt yêu cầu hạ gói" });
    }
    res.status(500).json({ error: e.message });
  }
});

app.patch("/api/admin/users/:id", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    const { plan, role, can_use_lab: canUseLab, can_use_facebook_publisher: canUseFacebookPublisherAccess } = req.body || {};
    const uid = Number(req.params.id);
    if (!Number.isInteger(uid) || uid < 1) {
      return res.status(400).json({ error: "User không hợp lệ" });
    }
    const targetUser = await database.getUserById(uid);
    if (!targetUser) {
      return res.status(404).json({ error: "Không tìm thấy người dùng" });
    }
    const allowedPlans = new Set(["free", "pro", "business", "admin"]);
    const allowedRoles = new Set(["user", "support", "admin"]);
    const nextPlan = Object.prototype.hasOwnProperty.call(
      req.body || {},
      "plan",
    )
      ? String(plan || "")
          .trim()
          .toLowerCase()
      : "";
    const nextRole = Object.prototype.hasOwnProperty.call(
      req.body || {},
      "role",
    )
      ? String(role || "")
          .trim()
          .toLowerCase()
      : "";
    const hasCanUseLabUpdate = Object.prototype.hasOwnProperty.call(
      req.body || {},
      "can_use_lab",
    );
    const hasFacebookPublisherAccessUpdate = Object.prototype.hasOwnProperty.call(
      req.body || {},
      "can_use_facebook_publisher",
    );

    if (nextPlan && !allowedPlans.has(nextPlan)) {
      return res.status(400).json({ error: "Gói người dùng không hợp lệ" });
    }
    if (nextRole && !allowedRoles.has(nextRole)) {
      return res.status(400).json({ error: "Vai trò người dùng không hợp lệ" });
    }
    if (isAdminEmail(targetUser.email) && nextRole && nextRole !== "admin") {
      return res
        .status(400)
        .json({ error: "Tài khoản admin hệ thống không thể bị hạ quyền" });
    }

    let effectiveRole = nextRole || "";
    let effectivePlan = nextPlan || "";
    if (effectivePlan === "admin") effectiveRole = "admin";
    if (effectiveRole === "admin") effectivePlan = "admin";
    if (
      effectiveRole &&
      effectiveRole !== "admin" &&
      !effectivePlan &&
      String(targetUser.plan || "")
        .trim()
        .toLowerCase() === "admin"
    ) {
      effectivePlan = "free";
    }

    if (effectivePlan) await database.updateUserPlan(uid, effectivePlan);
    if (effectiveRole) await database.updateUserRole(uid, effectiveRole);
    if (hasCanUseLabUpdate) {
      await database.updateUserLabAccess(uid, !!canUseLab);
    }
    if (hasFacebookPublisherAccessUpdate) {
      await database.updateUserFacebookPublisherAccess(uid, !!canUseFacebookPublisherAccess);
    }
    const updated = await database.getUserById(uid);
    res.json({
      user: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        plan: updated.plan,
        role: updated.role,
        can_use_lab: !!updated.can_use_lab,
        can_use_facebook_publisher: !!updated.can_use_facebook_publisher,
      },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/admin/users/bulk-delete", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    const userIds = normalizeUserDeletionIds(req.body?.ids);
    if (!userIds.length) {
      return res.status(400).json({ error: "Chưa chọn người dùng hợp lệ để xóa" });
    }
    const deletedCount = await database.deleteUsers(userIds);
    res.json({ ok: true, deleted_count: deletedCount });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete("/api/admin/users/:id", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    const [uid] = normalizeUserDeletionIds([req.params.id]);
    if (!uid) {
      return res.status(400).json({ error: "ID người dùng không hợp lệ" });
    }
    const deletedCount = await database.deleteUser(uid);
    if (deletedCount !== 1) {
      return res.status(404).json({ error: "Không tìm thấy người dùng" });
    }
    res.json({ ok: true, deleted_count: deletedCount });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/admin/links", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const links = (await database.getAllLinks()).map((l) => ({
      ...attachVideoOverlayPublicFields(l),
      short_url: buildLinkShortUrl(l, publicBaseUrl),
    }));
    res.json({ links });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete("/api/admin/links/:id", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    await database.deleteLink(Number(req.params.id));
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/admin/stats", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    const cacheKey = "admin";
    const cachedEntry = adminStatsResponseCache.get(cacheKey);
    if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
      res.setHeader("Server-Timing", "cache;dur=0");
      return res.json(cachedEntry.payload);
    }
    if (adminStatsResponseInFlight.has(cacheKey)) {
      const payload = await adminStatsResponseInFlight.get(cacheKey);
      res.setHeader("Server-Timing", "shared;dur=0");
      return res.json(payload);
    }

    const requestPromise = (async () => {
      const timings = {};
      const startedAt = Date.now();
      const [totals, today, domains, users, payments] = await Promise.all([
        measureAsyncTiming(
          "adminTotals",
          () => database.getAdminTotals({ includeClickTotal: false }),
          timings,
        ),
        measureAsyncTiming(
          "adminToday",
          () => database.getAdminTodayStats(),
          timings,
        ),
        measureAsyncTiming("domains", () => database.getDomains(), timings),
        measureAsyncTiming("users", () => database.getAllUsers(), timings),
        measureAsyncTiming(
          "payments",
          () => database.listPaymentRequests(300),
          timings,
        ),
      ]);
      const payload = {
        ...totals,
        ...today,
        overview: buildAdminOverviewPayload({
          totals,
          today,
          users,
          payments,
          domains,
          currentTime: new Date(),
        }),
        alerts: buildAdminAlertPayload(domains),
      };
      timings.total = Date.now() - startedAt;
      if (timings.total >= 1500) {
        console.log("[admin-stats] slow request", {
          ...timings,
          users: users.length,
          payments: payments.length,
        });
      }
      return { payload, timings };
    })();

    adminStatsResponseInFlight.set(cacheKey, requestPromise);
    try {
      const { payload, timings } = await requestPromise;
      const serverTimingHeader = formatServerTimingHeader(timings);
      if (serverTimingHeader) {
        res.setHeader("Server-Timing", serverTimingHeader);
      }
      if (ADMIN_STATS_RESPONSE_CACHE_TTL_MS > 0) {
        adminStatsResponseCache.set(cacheKey, {
          payload,
          expiresAt: Date.now() + ADMIN_STATS_RESPONSE_CACHE_TTL_MS,
        });
      }
      return res.json(payload);
    } finally {
      adminStatsResponseInFlight.delete(cacheKey);
    }
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/domains", async (_req, res) => {
  try {
    const database = await getDb();
    const domains = await database.getActiveDomains();
    res.json({
      domains,
      primary:
        domains.find((domain) => domain.is_primary) || domains[0] || null,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/admin/redirects", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const requestedLimit = Number.parseInt(String(req.query.limit || "20"), 10);
    const limit = Math.min(Math.max(requestedLimit || 20, 1), 500);
    const events = await readRecentRedirectLogEntries(limit);
    res.json({
      events,
      limit,
      file: "supabase.redirect_logs",
      storage: "supabase.redirect_logs",
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/admin/domains", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    const domains = await database.getDomains();
    res.json({ domains });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/admin/domains", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    const hostname = normalizeDomainHost(req.body?.hostname);
    const label = String(req.body?.label || "")
      .trim()
      .slice(0, 80);
    const isPrimary =
      req.body?.is_primary === true || req.body?.is_primary === "true";
    const verificationStatus =
      normalizeDomainVerificationStatus(req.body?.verification_status) ||
      "verified";
    const expiresAt = normalizeExpiryDateInput(req.body?.expires_at);
    if (!hostname)
      return res.status(400).json({ error: "Domain không hợp lệ" });
    const existing = (await database.getDomains()).find(
      (d) => d.hostname === hostname,
    );
    if (existing)
      return res.status(400).json({ error: "Domain này đã tồn tại" });
    const domain = await database.addDomain({
      hostname,
      label,
      isPrimary,
      verificationStatus,
      expiresAt,
    });
    if (domain.is_primary) {
      await database.setPrimaryDomain(domain.id);
    } else {
      const primary = await database.getPrimaryDomain();
      if (!primary) await database.setPrimaryDomain(domain.id);
    }
    const domains = await database.getDomains();
    res.json({ domain, domains });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch("/api/admin/domains/:id", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    const domainId = Number(req.params.id);
    const updates = {};
    if (typeof req.body?.label === "string") {
      updates.label = req.body.label.trim().slice(0, 80) || null;
    }
    if (typeof req.body?.is_active === "boolean") {
      updates.is_active = req.body.is_active;
    }
    if (req.body?.hostname) {
      const hostname = normalizeDomainHost(req.body.hostname);
      if (!hostname)
        return res.status(400).json({ error: "Domain không hợp lệ" });
      updates.hostname = hostname;
    }
    if (typeof req.body?.verification_status !== "undefined") {
      const verificationStatus = normalizeDomainVerificationStatus(
        req.body.verification_status,
      );
      if (!verificationStatus) {
        return res
          .status(400)
          .json({ error: "Trang thai verify khong hop le" });
      }
      updates.verification_status = verificationStatus;
    }
    if (typeof req.body?.expires_at !== "undefined") {
      const expiresAt = normalizeExpiryDateInput(req.body.expires_at);
      if (String(req.body.expires_at || "").trim() && !expiresAt) {
        return res.status(400).json({ error: "Ngay het han khong hop le" });
      }
      updates.expires_at = expiresAt;
    }
    const makePrimary =
      req.body?.is_primary === true || req.body?.is_primary === "true";
    if (makePrimary) {
      const domain = await database.setPrimaryDomain(domainId);
      if (!domain)
        return res.status(404).json({ error: "Không tìm thấy domain" });
      if (
        updates.label ||
        updates.hostname ||
        typeof updates.is_active === "boolean"
      ) {
        await database.updateDomain(domainId, updates);
      }
    } else if (Object.keys(updates).length) {
      const domain = await database.updateDomain(domainId, updates);
      if (!domain)
        return res.status(404).json({ error: "Không tìm thấy domain" });
    }
    const domains = await database.getDomains();
    res.json({ domains });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete("/api/admin/domains/:id", requireAdmin, async (req, res) => {
  if (!(await checkAdmin(req, res))) return;
  try {
    const database = await getDb();
    await database.deleteDomain(Number(req.params.id));
    const domains = await database.getDomains();
    res.json({ ok: true, domains });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/shorten", async (req, res) => {
  try {
    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const user = await resolveUser(req);
    const guestSessionId = user ? null : req.guestSessionId;
    let {
      url,
      alias,
      og_title,
      og_desc,
      og_image,
      domain_hostname,
      link_type,
      video_url,
      video_overlay_text,
      video_popup_url_3s,
      video_popup_url_5s,
      video_popup_url_300s,
      team_template_id,
    } = req.body;

    alias = sanitizeAliasInput(alias, 40);
    og_title = normalizeShareTitleInput(og_title, 120);

    if (!url) return res.status(400).json({ error: "URL không hợp lệ" });
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    try {
      new URL(url);
    } catch {
      try {
        url = decodeURIComponent(url);
        new URL(url);
      } catch {
        return res.status(400).json({ error: "URL không hợp lệ" });
      }
    }

    const isAffiliateUrl = isAffiliateShortenUrl(url);
    const userId = user?.id || null;
    const plan = user?.plan || "free";
    const isAdminPlan = plan === "admin" || user?.role === "admin";
    const hasAffiliateAccess =
      plan === "pro" || plan === "business" || isAdminPlan;
    let selectedWorkspaceId = null;
    let selectedTemplateId = null;
    if (isAffiliateUrl && !user) {
      return res.status(401).json({
        error: "Link affiliate cần đăng nhập hoặc đăng ký để rút gọn",
        authRequired: true,
      });
    }
    if (isAffiliateUrl && user && !hasAffiliateAccess) {
      return res.status(403).json({
        error: "Link affiliate Shopee/TikTok yêu cầu gói Pro để rút gọn",
        upgrade: true,
        affiliateUpgradeRequired: true,
        affiliateUrl: true,
      });
    }
    const planCfg = PLANS[plan] || PLANS.free;

    if (planCfg.dailyLimit > 0) {
      const todayCount = await database.countTodayLinks(userId, guestSessionId);
      if (todayCount >= planCfg.dailyLimit)
        return res.status(403).json({
          error: `Đã đạt giới hạn ${planCfg.dailyLimit} link/ngày. Vui lòng nâng cấp.`,
          upgrade: true,
        });
    }

    if (
      !isAffiliateUrl &&
      !planCfg.deeplink &&
      /shopee\.vn|tiktok\.com/i.test(url)
    )
      return res.status(403).json({
        error: "Deeplink Shopee & TikTok yêu cầu gói Pro trở lên",
        upgrade: true,
      });

    link_type = link_type || "direct";
    if (link_type === "video" && !planCfg.videoLink)
      return res
        .status(403)
        .json({ error: "Link Video yêu cầu gói Pro trở lên", upgrade: true });
    if (link_type === "video" && !isShopeeUrl(url)) {
      return res.status(400).json({
        error: "Link video hiện chỉ hỗ trợ URL Shopee",
      });
    }

    if (!planCfg.ogMeta) {
      og_title = null;
      og_desc = null;
      og_image = null;
    }

    const normalizedTemplateId = Number(team_template_id);
    if (
      user &&
      Number.isInteger(normalizedTemplateId) &&
      normalizedTemplateId > 0
    ) {
      const workspaceContext = await resolveWorkspaceContext(database, user, {
        ensureOwnerWorkspace: false,
      });
      if (!workspaceContext) {
        return res
          .status(403)
          .json({ error: "Bạn chưa thuộc workspace nào để dùng mẫu chung" });
      }
      const template =
        await database.getWorkspaceTemplateById(normalizedTemplateId);
      if (
        !template ||
        Number(template.workspace_id) !== Number(workspaceContext.workspace.id)
      ) {
        return res.status(404).json({
          error:
            "Không tìm thấy mẫu chung hoặc bạn không có quyền dùng mẫu này",
        });
      }
      if (workspaceContext.membership.status !== "active") {
        return res.status(403).json({
          error:
            "Chỉ thành viên đang hoạt động mới có thể lấy link từ mẫu chung",
        });
      }
      if (!canUseWorkspaceTemplates(workspaceContext.membership)) {
        return res.status(403).json({
          error: "Chi editor dang hoat dong moi duoc lay link tu mau chung",
        });
      }
      selectedWorkspaceId = template.workspace_id;
      selectedTemplateId = template.id;
      const templateOverlay = attachVideoOverlayPublicFields(template);
      og_title = normalizeShareTitleInput(template.og_title, 120);
      og_desc = template.og_desc || null;
      og_image = template.og_image || null;
      link_type = template.link_type || "direct";
      video_url = template.video_url || null;
      video_overlay_text = templateOverlay.video_overlay_text || null;
      video_popup_url_3s = templateOverlay.video_popup_url_3s || "";
      video_popup_url_5s = templateOverlay.video_popup_url_5s || "";
      video_popup_url_300s = templateOverlay.video_popup_url_300s || "";
      domain_hostname = template.domain_hostname || null;
    }

    if (alias) {
      if (alias.length < 2)
        return res.status(400).json({ error: "Alias phải có ít nhất 2 ký tự" });
      const resolvedAlias = await ensureAvailableAlias(database, alias, {
        allowAutoSuffix:
          Number.isInteger(normalizedTemplateId) && normalizedTemplateId > 0,
      });
      if (!resolvedAlias) {
        return res.status(400).json({ error: "Alias đã được dùng" });
      }
      alias = resolvedAlias;
    } else {
      alias = null;
    }

    if (og_image) {
      try {
        new URL(og_image);
      } catch {
        og_image = null;
      }
    }
    if (video_url) {
      try {
        new URL(video_url);
      } catch {
        video_url = null;
      }
    }
    const storedVideoOverlayText = buildVideoOverlayConfigStorage(
      video_overlay_text,
      {
        "3s": video_popup_url_3s,
        "5s": video_popup_url_5s,
        "300s": video_popup_url_300s,
      },
    );
    if (link_type === "video" && !video_url) {
      return res.status(400).json({
        error: "Link video cần URL video hoặc upload video trước khi tạo",
      });
    }

    let selectedDomainHostname = null;
    if (link_type === "video") {
      selectedDomainHostname = await resolveVideoLinkDomainHostname(database);
      if (!selectedDomainHostname) {
        return res.status(400).json({
          error: `Domain video ${VIDEO_LINK_DOMAIN} chưa được bật hoặc chưa có trong danh sách domain hoạt động`,
        });
      }
    } else if (domain_hostname) {
      selectedDomainHostname = await resolveActiveDomainHostname(
        database,
        domain_hostname,
      );
      if (!selectedDomainHostname) {
        return res
          .status(400)
          .json({ error: "Domain tạo link không còn hoạt động" });
      }
    }

    const shortCode = nanoid(7);
    await database.createLink(
      shortCode,
      url,
      alias,
      og_title,
      og_desc,
      og_image,
      userId,
      link_type,
      video_url || null,
      storedVideoOverlayText,
      guestSessionId,
      selectedDomainHostname,
      {
        workspace_id: selectedWorkspaceId,
        template_id: selectedTemplateId,
        created_from_template: !!selectedTemplateId,
      },
    );
    const code = alias || shortCode;
    const shortBaseUrl = selectedDomainHostname
      ? `https://${selectedDomainHostname}`
      : publicBaseUrl;
    const publicOverlayFields = parseVideoOverlayConfig(storedVideoOverlayText);
    return res.json({
      short_url: buildShortUrl(shortBaseUrl, code),
      short_code: code,
      original_url: url,
      clicks: 0,
      link_type,
      domain_hostname: selectedDomainHostname,
      video_overlay_text: publicOverlayFields.text || "",
      video_popup_url_3s: publicOverlayFields.popup_urls["3s"] || "",
      video_popup_url_5s: publicOverlayFields.popup_urls["5s"] || "",
      video_popup_url_300s: publicOverlayFields.popup_urls["300s"] || "",
      template_id: selectedTemplateId,
      workspace_id: selectedWorkspaceId,
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: "Lỗi server: " + e.message });
  }
});

app.get("/api/links", async (req, res) => {
  try {
    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const user = await resolveUser(req);
    const userId = user?.id || null;
    const guestSessionId = user ? null : req.guestSessionId;
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 100);
    const includeLabs = !!user && canUseArticleFunnelLab(user);
    const [recentLinks, recentLabs] = await Promise.all([
      database.getRecentLinks(userId, guestSessionId, {
        limit,
        select: "stats",
      }),
      includeLabs
        ? database.listArticleFunnelLabs({
            createdByUserId: user.id,
            limit,
          })
        : Promise.resolve([]),
    ]);
    const recentItems = recentLinks.map((link) => ({
      ...link,
      _kind: "standard",
      short_url: buildLinkShortUrl(link, publicBaseUrl),
    }));
    const labItems = recentLabs.slice(0, limit).map((item) => {
      const configJson = normalizeArticleFunnelLabConfigJson(item.config_json);
      const referenceSourceUrl = String(
        configJson.reference_source_url ||
          configJson.referenceSourceUrl ||
          configJson.original_url ||
          "",
      ).trim();
      const platformKey =
        inferAffiliatePlatformFromUrl(referenceSourceUrl) || "generic";
      return {
        id: item.id,
        name: item.name || `Lab ${item.id}`,
        title: item.title || "",
        published_route_slug: item.published_route_slug || "",
        published_url: item.published_route_slug
          ? buildArticleFunnelPublicUrl(
              item.published_route_slug,
              normalizeDomainHost(configJson.source_domain),
              publicBaseUrl,
            )
          : "",
        published_test_20s_url:
          item.published_route_slug && hasArticleFunnelStage(configJson, "20s")
            ? buildArticleFunnelPopupTestUrl(
                item.published_route_slug,
                normalizeDomainHost(configJson.source_domain),
                publicBaseUrl,
                "20s",
                Date.now() + ARTICLE_FUNNEL_POPUP_TEST_TOKEN_TTL_MS,
              )
            : "",
        affiliate_clicks: Math.max(Number(item.affiliate_clicks) || 0, 0),
        reference_source_url: referenceSourceUrl,
        platform_key: platformKey,
        is_pinned: Boolean(configJson.is_pinned || configJson.isPinned),
        created_at: item.created_at || null,
        updated_at: item.updated_at || item.created_at || null,
        _kind: "lab",
      };
    });
    const combinedItems = [...recentItems, ...labItems]
      .sort((a, b) => {
        const pinnedDelta = Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned));
        if (pinnedDelta !== 0) return pinnedDelta;
        return (
          new Date(b.created_at || b.updated_at || 0).getTime() -
          new Date(a.created_at || a.updated_at || 0).getTime()
        );
      })
      .slice(0, limit);
    res.json({
      totalLinks: combinedItems.length,
      recent: combinedItems
        .filter((item) => item._kind === "standard")
        .map(({ _kind, ...item }) => item),
      labs: combinedItems
        .filter((item) => item._kind === "lab")
        .map(({ _kind, ...item }) => item),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/links/:id", async (req, res) => {
  try {
    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const user = await resolveUser(req);
    const guestSessionId = user ? null : req.guestSessionId;
    const link = await database.getLinkById(Number(req.params.id));
    if (!link) return res.status(404).json({ error: "Không tìm thấy link" });
    const isAdmin = user?.role === "admin" || isAdminEmail(user?.email);
    const isGuestOwner =
      !!guestSessionId &&
      !link.user_id &&
      link.guest_session_id === guestSessionId;
    if (!isAdmin && !isGuestOwner && link.user_id && link.user_id !== user?.id)
      return res.status(403).json({ error: "Không có quyền" });
    res.json({
      link: {
        ...attachVideoOverlayPublicFields(link),
        short_url: buildLinkShortUrl(link, publicBaseUrl),
      },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch("/api/links/:id/pin", async (req, res) => {
  try {
    const database = await getDb();
    const user = await resolveUser(req);
    const guestSessionId = user ? null : req.guestSessionId;
    if (!user && !guestSessionId) return res.status(401).json({ error: "Chua dang nhap" });
    const link = await database.getLinkById(Number(req.params.id));
    if (!link) return res.status(404).json({ error: "Khong tim thay link" });
    const isAdmin = user?.role === "admin" || isAdminEmail(user?.email);
    const isGuestOwner = !!guestSessionId && !link.user_id && link.guest_session_id === guestSessionId;
    if (!isAdmin && !isGuestOwner && link.user_id !== user?.id) {
      return res.status(403).json({ error: "Khong co quyen ghim link nay" });
    }
    const isPinned = Boolean(req.body?.is_pinned ?? req.body?.isPinned);
    await database.updateLink(link.id, { is_pinned: isPinned });
    return res.json({ ok: true, is_pinned: isPinned });
  } catch (error) {
    console.error("[links/pin]", error);
    return res.status(500).json({ error: "Khong the cap nhat ghim link" });
  }
});
app.patch("/api/links/:id", async (req, res) => {
  try {
    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const user = await resolveUser(req);
    const guestSessionId = user ? null : req.guestSessionId;
    if (!user && !guestSessionId)
      return res.status(401).json({ error: "Chưa đăng nhập" });
    const link = await database.getLinkById(Number(req.params.id));
    if (!link) return res.status(404).json({ error: "Không tìm thấy link" });
    const isAdmin = user?.role === "admin" || isAdminEmail(user?.email);
    const isGuestOwner =
      !!guestSessionId &&
      !link.user_id &&
      link.guest_session_id === guestSessionId;
    if (!isAdmin && !isGuestOwner && link.user_id !== user?.id)
      return res
        .status(403)
        .json({ error: "Không có quyền chỉnh sửa link này" });
    const {
      og_title,
      og_desc,
      og_image,
      domain_hostname,
      link_type,
      video_url,
      video_overlay_text,
      video_popup_url_3s,
      video_popup_url_5s,
      video_popup_url_300s,
    } = req.body;
    const nextLinkType =
      String(link_type || link.link_type || "direct").trim() || "direct";
    let nextVideoUrl =
      typeof video_url === "string" ? video_url.trim() : video_url;
    if (nextVideoUrl) {
      try {
        new URL(nextVideoUrl);
      } catch {
        nextVideoUrl = null;
      }
    } else {
      nextVideoUrl = null;
    }
    if (nextLinkType === "video" && !nextVideoUrl) {
      return res.status(400).json({
        error: "Link video cần URL video hoặc upload video trước khi lưu",
      });
    }
    if (nextLinkType === "video" && !isShopeeUrl(link.original_url)) {
      return res.status(400).json({
        error: "Link video hiện chỉ hỗ trợ URL Shopee",
      });
    }
    const existingOverlayConfig = parseVideoOverlayConfig(
      link.video_overlay_text,
    );
    const updateFields = {
      og_title: normalizeShareTitleInput(og_title, 120),
      og_desc,
      og_image,
      link_type: nextLinkType,
      video_url: nextVideoUrl,
      video_overlay_text: buildVideoOverlayConfigStorage(
        typeof video_overlay_text === "undefined"
          ? existingOverlayConfig.text
          : video_overlay_text,
        {
          "3s":
            typeof video_popup_url_3s === "undefined"
              ? existingOverlayConfig.popup_urls["3s"]
              : video_popup_url_3s,
          "5s":
            typeof video_popup_url_5s === "undefined"
              ? existingOverlayConfig.popup_urls["5s"]
              : video_popup_url_5s,
          "300s":
            typeof video_popup_url_300s === "undefined"
              ? existingOverlayConfig.popup_urls["300s"]
              : video_popup_url_300s,
        },
      ),
    };
    if (nextLinkType === "video") {
      const nextVideoDomainHostname =
        await resolveVideoLinkDomainHostname(database);
      if (!nextVideoDomainHostname) {
        return res.status(400).json({
          error: `Domain video ${VIDEO_LINK_DOMAIN} chưa được bật hoặc chưa có trong danh sách domain hoạt động`,
        });
      }
      updateFields.domain_hostname = nextVideoDomainHostname;
    } else if (typeof domain_hostname !== "undefined") {
      let nextDomainHostname = null;
      if (String(domain_hostname || "").trim()) {
        nextDomainHostname = await resolveActiveDomainHostname(
          database,
          domain_hostname,
        );
        if (!nextDomainHostname) {
          return res
            .status(400)
            .json({ error: "Domain tạo link không còn hoạt động" });
        }
      }
      updateFields.domain_hostname = nextDomainHostname;
    }
    await database.updateLink(Number(req.params.id), updateFields);
    const updated = await database.getLinkById(Number(req.params.id));
    res.json({
      link: {
        ...attachVideoOverlayPublicFields(updated),
        short_url: buildLinkShortUrl(updated, publicBaseUrl),
      },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/extract-thumb", requireAuth, async (req, res) => {
  const { video_url } = req.body;
  if (!video_url) return res.status(400).json({ error: "Thiếu video_url" });
  const ytMatch = video_url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  if (ytMatch) {
    return res.json({
      thumb: `https://img.youtube.com/vi/${ytMatch[1]}/maxresdefault.jpg`,
      source: "youtube",
    });
  }
  res.json({ thumb: null, source: "local" });
});

app.get("/api/stats/summary", async (req, res) => {
  try {
    const database = await getDb();
    const compactMode = String(req.query.compact || "").trim() === "1";
    const [publicBaseUrl, user] = await Promise.all([
      getPublicBaseUrl(),
      resolveUser(req),
    ]);
    const userId = user?.id || null;
    const guestSessionId = user ? null : req.guestSessionId;
    const cacheKey = `summary:${buildStatsCacheKey(userId, guestSessionId)}:compact:${compactMode ? 1 : 0}`;
    const cachedEntry = statsSummaryResponseCache.get(cacheKey);
    if (
      cachedEntry &&
      cachedEntry.expiresAt > Date.now() &&
      cachedEntry.publicBaseUrl === publicBaseUrl &&
      cachedEntry.plan === (user?.plan || "guest")
    ) {
      return res.json(cachedEntry.payload);
    }
    if (statsSummaryResponseInFlight.has(cacheKey)) {
      const payload = await statsSummaryResponseInFlight.get(cacheKey);
      return res.json(payload);
    }

    const requestPromise = (async () => {
      const timings = {};
      const startedAt = Date.now();
      const [
        totalLinks,
        today,
        analyticsSummaryResult,
        latestLoginEvent,
        workspaceSelection,
        recentLinks,
      ] = await Promise.all([
        measureAsyncTiming(
          "totalLinks",
          async () => {
            const [standardLinks, publishedFunnels] = await Promise.all([
              database.countLinks(userId, guestSessionId),
              userId
                ? database.countPublishedArticleFunnels(userId)
                : Promise.resolve(0),
            ]);
            return Number(standardLinks || 0) + Number(publishedFunnels || 0);
          },
          timings,
        ),
        measureAsyncTiming(
          "today",
          () => database.getTodayStats(userId, guestSessionId),
          timings,
        ),
        measureAsyncTiming(
          "analyticsSummary",
          () =>
            getStatsAnalyticsWithFallback(
              database,
              userId,
              guestSessionId,
              { days: 1, timings },
            ),
          timings,
        ),
        user
          ? measureAsyncTiming(
              "latestLogin",
              () => database.getLatestLoginEvent(user.id),
              timings,
            )
          : Promise.resolve(null),
        user
          ? measureAsyncTiming(
              "workspace",
              () =>
                resolveWorkspaceSelection(database, user, {
                  ensureOwnerWorkspace: false,
                }),
              timings,
            )
          : Promise.resolve(null),
        compactMode
          ? Promise.resolve([])
          : measureAsyncTiming(
              "recentLinks",
              () =>
                database.getRecentLinks(userId, guestSessionId, {
                  limit: Math.min(STATS_RECENT_LINK_LIMIT, 5),
                  select: "stats",
                }),
              timings,
            ),
      ]);
      let analytics = analyticsSummaryResult?.analytics || null;
      const clickRows = analyticsSummaryResult?.alertRows || [];
      let analyticsSource = analyticsSummaryResult?.source || "unknown";
      if (!analytics) {
        analytics = buildStatsAnalyticsWithRecentBuckets(clickRows);
        analyticsSource = "node-fallback";
      }
      const todayKey = getAnalyticsDayKey(new Date());
      const uniqueClicksToday =
        (analytics?.unique_timeline || []).find(
          (item) => item.date === todayKey,
        )?.clicks || 0;
      const alerts = buildStatsAlertPayload({
        planName: user?.plan || "guest",
        linksToday: today.linksToday || 0,
        hasAccount: !!user,
        clickRows:
          analyticsSource === "rpc"
            ? analytics?.recent_buckets || []
            : clickRows,
        latestLoginEvent,
      });
      const workspaceInviteAlert =
        buildWorkspaceInvitationAlert(workspaceSelection);
      if (workspaceInviteAlert) {
        alerts.active = Array.isArray(alerts.active) ? alerts.active : [];
        alerts.active.push(workspaceInviteAlert);
      }
      const recent = recentLinks.map((link) => ({
        ...link,
        short_url: buildLinkShortUrl(link, publicBaseUrl),
      }));
      const payload = {
        totalLinks: Number(totalLinks || 0),
        ...today,
        totalClicks: Number(analytics?.unique_clicks || 0),
        uniqueTotalClicks: Number(analytics?.unique_clicks || 0),
        rawTotalClicks: Number(analytics?.total_clicks || 0),
        clicksToday: uniqueClicksToday,
        uniqueClicksToday,
        rawClicksToday: Number(today.clicksToday || 0),
        recentWindowDays: 1,
        selectedRangeDays: 1,
        recent: compactMode ? [] : recent,
        analytics: compactMode ? null : analytics,
        alerts,
        plan: user?.plan || "guest",
        debug: {
          requestId: req.requestId || null,
          generatedAt: new Date().toISOString(),
          analyticsSource,
          route: "/api/stats/summary",
          compactMode,
        },
      };
      timings.total = Date.now() - startedAt;
      if (timings.total >= 1000) {
        console.log("[stats-summary] slow request", {
          ...timings,
          analyticsSource,
          clickRows: clickRows.length,
          totalClicks: analytics?.unique_clicks || 0,
          totalLinks: totalLinks || 0,
          recentLinks: recent.length,
          hasUser: !!user,
        });
      }
      if (STATS_RESPONSE_CACHE_TTL_MS > 0) {
        statsSummaryResponseCache.set(cacheKey, {
          payload,
          expiresAt: Date.now() + STATS_RESPONSE_CACHE_TTL_MS,
          publicBaseUrl,
          plan: user?.plan || "guest",
        });
      }
      return { payload, timings };
    })();
    statsSummaryResponseInFlight.set(cacheKey, requestPromise);
    try {
      const { payload, timings } = await requestPromise;
      const serverTimingHeader = formatServerTimingHeader(timings);
      if (serverTimingHeader) {
        res.setHeader("Server-Timing", serverTimingHeader);
      }
      return res.json(payload);
    } finally {
      statsSummaryResponseInFlight.delete(cacheKey);
    }
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/stats", async (req, res) => {
  try {
    const database = await getDb();
    const statsRangeDays = normalizeStatsRangeDays(req.query.days, 1);
    const [publicBaseUrl, user] = await Promise.all([
      getPublicBaseUrl(),
      resolveUser(req),
    ]);
    const userId = user?.id || null;
    const guestSessionId = user ? null : req.guestSessionId;
    const cacheKey = `${buildStatsCacheKey(userId, guestSessionId)}:days:${statsRangeDays}`;
    const cachedEntry = statsResponseCache.get(cacheKey);
    if (
      cachedEntry &&
      cachedEntry.expiresAt > Date.now() &&
      cachedEntry.publicBaseUrl === publicBaseUrl &&
      cachedEntry.plan === (user?.plan || "guest")
    ) {
      return res.json(cachedEntry.payload);
    }
    if (statsResponseInFlight.has(cacheKey)) {
      const payload = await statsResponseInFlight.get(cacheKey);
      return res.json(payload);
    }

    const requestPromise = (async () => {
      const timings = {};
      const startedAt = Date.now();
      const [
        totalLinks,
        today,
        analyticsSummaryResult,
        latestLoginEvent,
        workspaceSelection,
        recentLinks,
      ] = await Promise.all([
        measureAsyncTiming(
          "totalLinks",
          async () => {
            const [standardLinks, publishedFunnels] = await Promise.all([
              database.countLinks(userId, guestSessionId),
              userId
                ? database.countPublishedArticleFunnels(userId)
                : Promise.resolve(0),
            ]);
            return Number(standardLinks || 0) + Number(publishedFunnels || 0);
          },
          timings,
        ),
        measureAsyncTiming(
          "today",
          () => database.getTodayStats(userId, guestSessionId),
          timings,
        ),
        measureAsyncTiming(
          "analyticsSummary",
          () =>
            getStatsAnalyticsWithFallback(
              database,
              userId,
              guestSessionId,
              { days: statsRangeDays, timings },
            ),
          timings,
        ),
        user
          ? measureAsyncTiming(
              "latestLogin",
              () => database.getLatestLoginEvent(user.id),
              timings,
            )
          : Promise.resolve(null),
        user
          ? measureAsyncTiming(
              "workspace",
              () =>
                resolveWorkspaceSelection(database, user, {
                  ensureOwnerWorkspace: false,
                }),
              timings,
            )
          : Promise.resolve(null),
        measureAsyncTiming(
          "recentLinks",
          () =>
            database.getRecentLinks(userId, guestSessionId, {
              limit: STATS_RECENT_LINK_LIMIT,
              select: "stats",
            }),
          timings,
        ),
      ]);
      let analytics = analyticsSummaryResult?.analytics || null;
      const clickRows = analyticsSummaryResult?.alertRows || [];
      let analyticsSource = analyticsSummaryResult?.source || "unknown";
      if (!analytics) {
        analytics = await measureAsyncTiming(
          "analyticsFallback",
          () =>
            Promise.resolve(buildStatsAnalyticsWithRecentBuckets(clickRows)),
          timings,
        );
        analyticsSource = "node-fallback";
      }
      const todayKey = getAnalyticsDayKey(new Date());
      const uniqueClicksToday =
        (analytics.unique_timeline || []).find((item) => item.date === todayKey)
          ?.clicks || 0;
      const yesterday = null;
      const alerts = buildStatsAlertPayload({
        planName: user?.plan || "guest",
        linksToday: today.linksToday || 0,
        hasAccount: !!user,
        clickRows:
          analyticsSource === "rpc"
            ? analytics?.recent_buckets || []
            : clickRows,
        latestLoginEvent,
      });
      const workspaceInviteAlert =
        buildWorkspaceInvitationAlert(workspaceSelection);
      if (workspaceInviteAlert) {
        alerts.active = Array.isArray(alerts.active) ? alerts.active : [];
        alerts.active.push(workspaceInviteAlert);
      }
      const recent = recentLinks.map((l) => ({
        ...l,
        short_url: buildLinkShortUrl(l, publicBaseUrl),
      }));
      const payload = {
        totalLinks: Number(totalLinks || 0),
        ...today,
        totalClicks: Number(analytics.unique_clicks || 0),
        uniqueTotalClicks: Number(analytics.unique_clicks || 0),
        rawTotalClicks: Number(analytics.total_clicks || 0),
        clicksToday: Number(uniqueClicksToday || 0),
        uniqueClicksToday: Number(uniqueClicksToday || 0),
        rawClicksToday: Number(today.clicksToday || 0),
        recentWindowDays: statsRangeDays,
        selectedRangeDays: statsRangeDays,
        yesterday,
        recent,
        analytics,
        alerts,
        plan: user?.plan || "guest",
        debug: {
          requestId: req.requestId || null,
          generatedAt: new Date().toISOString(),
          analyticsSource,
          route: "/api/stats",
          selectedRangeDays: statsRangeDays,
          includesYesterdayBreakdown: false,
        },
      };
      timings.total = Date.now() - startedAt;
      if (timings.total >= 1500) {
        console.log("[stats] slow request", {
          ...timings,
          analyticsSource,
          clickRows: clickRows.length,
          recentBuckets: Array.isArray(analytics?.recent_buckets)
            ? analytics.recent_buckets.length
            : 0,
          totalClicks: analytics?.total_clicks || 0,
          totalLinks: totalLinks || 0,
          recentLinks: recentLinks.length,
          hasUser: !!user,
        });
      }
      if (STATS_RESPONSE_CACHE_TTL_MS > 0) {
        statsResponseCache.set(cacheKey, {
          payload,
          expiresAt: Date.now() + STATS_RESPONSE_CACHE_TTL_MS,
          publicBaseUrl,
          plan: user?.plan || "guest",
        });
      }
      return { payload, timings };
    })();
    statsResponseInFlight.set(cacheKey, requestPromise);
    try {
      const { payload, timings } = await requestPromise;
      const serverTimingHeader = formatServerTimingHeader(timings);
      if (serverTimingHeader) {
        res.setHeader("Server-Timing", serverTimingHeader);
      }
      return res.json(payload);
    } finally {
      statsResponseInFlight.delete(cacheKey);
    }
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.delete("/api/links/:id", async (req, res) => {
  const user = await resolveUser(req);
  const guestSessionId = user ? null : req.guestSessionId;
  if (!user && !guestSessionId)
    return res.status(401).json({ error: "Chưa đăng nhập" });
  try {
    const database = await getDb();
    const link = await database.getLinkById(Number(req.params.id));
    if (!link) return res.status(404).json({ error: "Không tìm thấy link" });
    const isAdmin = user?.role === "admin" || isAdminEmail(user?.email);
    const isGuestOwner =
      !!guestSessionId &&
      !link.user_id &&
      link.guest_session_id === guestSessionId;
    if (!isAdmin && !isGuestOwner && link.user_id !== user?.id)
      return res.status(403).json({ error: "Không có quyền xóa link này" });
    await database.deleteLink(Number(req.params.id));
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── REDIRECT ─────────────────────────────────────────────────────────────────

app.get("/go/:code", async (req, res) => {
  const { code } = req.params;
  if (code.includes(".") || /^(api|uploads|admin)/.test(code))
    return res.status(404).send("Not found");

  try {
    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const link =
      (await database.getLinkByAlias(code)) ||
      (await database.getLinkByCode(code));
    if (!link)
      return res
        .status(404)
        .sendFile(path.join(__dirname, "..", "public", "404.html"));

    const ua = req.headers["user-agent"] || "";
    const referer = req.headers["referer"] || "";
    const platform = getMobilePlatform(ua);
    const codeValue = link.alias || link.short_code;
    const uaKind = getRedirectUaKind(ua);
    const linkType = (link.link_type || "direct").trim();
    const resolvedOriginalUrl =
      linkType === "video"
        ? await resolveShopeeShortUrl(link.original_url)
        : link.original_url;
    const launchLink =
      resolvedOriginalUrl === link.original_url
        ? link
        : { ...link, original_url: resolvedOriginalUrl };
    const info = detectPlatformDeep(launchLink.original_url, platform);
    const isFacebookInApp = isFacebookInAppBrowser(ua);

    // Route này chỉ dùng khi người xem bấm overlay video, nên không recordClick
    // để tránh double-count so với lần mở short link ban đầu.

    if (
      platform !== "desktop" &&
      info.platform_name === "shopee" &&
      isFacebookInApp
    ) {
      setRedirectDebugHeaders(res, {
        mode: "video-launch-shopee-facebook-bridge",
        platform: info.platform_name,
      });
      logRedirectDecision({
        requestId: req.requestId,
        linkId: link.id,
        code: codeValue,
        mode: "video-launch-shopee-facebook-bridge",
        platform: info.platform_name,
        uaKind,
        status: 200,
        target: info.fallback || launchLink.original_url,
        referer,
      });
      res.set({
        "Cache-Control": "no-cache,no-store,must-revalidate",
        Pragma: "no-cache",
        "Content-Type": "text/html;charset=utf-8",
        "X-Frame-Options": "SAMEORIGIN",
      });
      return res.send(
        buildShopeeFacebookBridgePage(launchLink, publicBaseUrl, info),
      );
    }

    if (platform === "desktop") {
      setRedirectDebugHeaders(res, {
        mode: "video-launch-desktop-redirect",
        platform: info.platform_name,
      });
      logRedirectDecision({
        requestId: req.requestId,
        linkId: link.id,
        code: codeValue,
        mode: "video-launch-desktop-redirect",
        platform: info.platform_name,
        uaKind,
        status: 302,
        target: launchLink.original_url,
        referer,
      });
      return res.redirect(302, launchLink.original_url);
    }

    if (info.platform_name === "shopee") {
      const shopeeTarget = info.deeplink || launchLink.original_url;
      setRedirectDebugHeaders(res, {
        mode: "video-launch-shopee-direct-redirect",
        platform: info.platform_name,
      });
      logRedirectDecision({
        requestId: req.requestId,
        linkId: link.id,
        code: codeValue,
        mode: "video-launch-shopee-direct-redirect",
        platform: info.platform_name,
        uaKind,
        status: 301,
        target: shopeeTarget,
        referer,
      });
      return res.redirect(301, shopeeTarget);
    }

    if (info.deeplink || linkType === "deeplink") {
      const shortUrl = buildLinkShortUrl(launchLink, publicBaseUrl);
      setRedirectDebugHeaders(res, {
        mode: "video-launch-deeplink-bridge",
        platform: info.platform_name,
      });
      logRedirectDecision({
        requestId: req.requestId,
        linkId: link.id,
        code: codeValue,
        mode: "video-launch-deeplink-bridge",
        platform: info.platform_name,
        uaKind,
        status: 200,
        target: info.deeplink || launchLink.original_url,
        referer,
      });
      res.set({
        "Cache-Control": "no-cache,no-store,must-revalidate",
        Pragma: "no-cache",
      });
      return res.send(buildDirectBridgePage(launchLink, shortUrl, info));
    }

    setRedirectDebugHeaders(res, {
      mode: "video-launch-mobile-direct",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: link.id,
      code: codeValue,
      mode: "video-launch-mobile-direct",
      platform: info.platform_name,
      uaKind,
      status: 302,
      target: launchLink.original_url,
      referer,
    });
    return res.redirect(302, launchLink.original_url);
  } catch (e) {
    console.error(e);
    res.status(500).send("Server error");
  }
});

app.get("/:code", async (req, res) => {
  const { code } = req.params;
  if (code.includes(".") || /^(api|uploads|admin)/.test(code))
    return res.status(404).send("Not found");

  try {
    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const link =
      (await database.getLinkByAlias(code)) ||
      (await database.getLinkByCode(code));
    if (!link)
      return res
        .status(404)
        .sendFile(path.join(__dirname, "..", "public", "404.html"));

    const ua = req.headers["user-agent"] || "";
    const referer = req.headers["referer"] || "";
    const platform = getMobilePlatform(ua);
    const codeValue = link.alias || link.short_code;
    const uaKind = getRedirectUaKind(ua);

    // ── FIX 3: Social bot → trả OG page KHÔNG redirect, KHÔNG count click ──
    if (isSocialBot(ua)) {
      setRedirectDebugHeaders(res, {
        mode: "social-bot-og",
        platform: "bot",
      });
      logRedirectDecision({
        requestId: req.requestId,
        linkId: link.id,
        code: codeValue,
        mode: "social-bot-og",
        platform: "bot",
        uaKind,
        status: 200,
        target: buildLinkShortUrl(link, publicBaseUrl),
        referer,
      });
      res.set({
        "Cache-Control": "no-cache,no-store,must-revalidate",
        Pragma: "no-cache",
        "Content-Type": "text/html;charset=utf-8",
        // Quan trọng: cho phép Facebook đọc App Links meta
        "X-Frame-Options": "SAMEORIGIN",
      });
      return res.send(buildOgPage(link, publicBaseUrl));
      // NOTE: Không recordClick ở đây → tránh đếm lượt click ảo từ bot
    }

    // Count click (chỉ user thật)
    const ip =
      (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
      req.socket?.remoteAddress ||
      "";
    await database.recordClick(
      link.id,
      ip,
      ua,
      req.headers["referer"] || "",
      extractClickGeo(req),
    );

    // ── Video link ──────────────────────────────────────────────────────────
    const linkType = (link.link_type || "direct").trim();
    if (linkType === "video") {
      const resolvedVideoOriginalUrl = await resolveShopeeShortUrl(
        link.original_url,
      );
      const videoLink =
        resolvedVideoOriginalUrl === link.original_url
          ? link
          : { ...link, original_url: resolvedVideoOriginalUrl };
      setRedirectDebugHeaders(res, {
        mode: "video-page",
        platform: "video",
      });
      logRedirectDecision({
        requestId: req.requestId,
        linkId: link.id,
        code: codeValue,
        mode: "video-page",
        platform: "video",
        uaKind,
        status: 200,
        target: videoLink.original_url,
        referer,
      });
      return res.send(buildVideoPage(videoLink));
    }

    const resolvedShopeeOriginalUrl = await resolveShopeeShortUrl(
      link.original_url,
    );
    const redirectLink =
      resolvedShopeeOriginalUrl === link.original_url
        ? link
        : { ...link, original_url: resolvedShopeeOriginalUrl };
    const info = buildRegularTikTokLinkInfo(
      redirectLink.original_url,
      detectPlatformDeep(redirectLink.original_url, platform),
    );
    const isFacebookInApp = isFacebookInAppBrowser(ua);

    if (
      platform !== "desktop" &&
      info.platform_name === "shopee" &&
      isFacebookInApp
    ) {
      setRedirectDebugHeaders(res, {
        mode: "shopee-facebook-bridge",
        platform: info.platform_name,
      });
      logRedirectDecision({
        requestId: req.requestId,
        linkId: link.id,
        code: codeValue,
        mode: "shopee-facebook-bridge",
        platform: info.platform_name,
        uaKind,
        status: 200,
        target: info.fallback || redirectLink.original_url,
        referer,
      });
      res.set({
        "Cache-Control": "no-cache,no-store,must-revalidate",
        Pragma: "no-cache",
        "Content-Type": "text/html;charset=utf-8",
        "X-Frame-Options": "SAMEORIGIN",
      });
      return res.send(
        buildShopeeFacebookBridgePage(redirectLink, publicBaseUrl, info),
      );
    }

    // ── Desktop → redirect thẳng ─────────────────────────────────────────
    if (platform === "desktop") {
      setRedirectDebugHeaders(res, {
        mode: "desktop-redirect",
        platform: info.platform_name,
      });
      logRedirectDecision({
        requestId: req.requestId,
        linkId: link.id,
        code: codeValue,
        mode: "desktop-redirect",
        platform: info.platform_name,
        uaKind,
        status: 302,
        target: redirectLink.original_url,
        referer,
      });
      return res.redirect(302, redirectLink.original_url);
    }

    // ── Shopee mobile → 301 thẳng tới Shopee/App Link ───────────────────
    if (info.platform_name === "shopee") {
      const shopeeTarget = info.deeplink || redirectLink.original_url;
      setRedirectDebugHeaders(res, {
        mode: "shopee-direct-redirect",
        platform: info.platform_name,
      });
      logRedirectDecision({
        requestId: req.requestId,
        linkId: link.id,
        code: codeValue,
        mode: "shopee-direct-redirect",
        platform: info.platform_name,
        uaKind,
        status: 301,
        target: shopeeTarget,
        referer,
      });
      return res.redirect(301, shopeeTarget);
    }

    // ── Mobile có deeplink → DirectBridgePage ────────────────────────────
    if (info.deeplink || linkType === "deeplink") {
      const shortUrl = buildLinkShortUrl(redirectLink, publicBaseUrl);
      setRedirectDebugHeaders(res, {
        mode: "deeplink-bridge",
        platform: info.platform_name,
      });
      logRedirectDecision({
        requestId: req.requestId,
        linkId: link.id,
        code: codeValue,
        mode: "deeplink-bridge",
        platform: info.platform_name,
        uaKind,
        status: 200,
        target: info.deeplink || redirectLink.original_url,
        referer,
      });
      res.set({
        "Cache-Control": "no-cache,no-store,must-revalidate",
        Pragma: "no-cache",
      });
      return res.send(buildDirectBridgePage(redirectLink, shortUrl, info));
    }

    // ── Mobile không có deeplink → redirect thẳng ────────────────────────
    setRedirectDebugHeaders(res, {
      mode: "mobile-direct",
      platform: info.platform_name,
    });
    logRedirectDecision({
      requestId: req.requestId,
      linkId: link.id,
      code: codeValue,
      mode: "mobile-direct",
      platform: info.platform_name,
      uaKind,
      status: 302,
      target: redirectLink.original_url,
      referer,
    });
    return res.redirect(302, redirectLink.original_url);
  } catch (e) {
    console.error(e);
    res.status(500).send("Server error");
  }
});

app.get("/_og/:code", async (req, res) => {
  try {
    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const { code } = req.params;
    const link =
      (await database.getLinkByAlias(code)) ||
      (await database.getLinkByCode(code));
    if (!link) return res.status(404).send("Not found");
    res.set({
      "Cache-Control": "no-cache,no-store,must-revalidate",
      Pragma: "no-cache",
      "Content-Type": "text/html;charset=utf-8",
    });
    return res.send(buildOgPage(link, publicBaseUrl));
  } catch (e) {
    res.status(500).send("Server error");
  }
});

app.post("/api/links/bulk-delete", async (req, res) => {
  const user = await resolveUser(req);
  const guestSessionId = user ? null : req.guestSessionId;
  if (!user && !guestSessionId)
    return res.status(401).json({ error: "Chưa đăng nhập" });
  try {
    const database = await getDb();
    const requestedIds = Array.isArray(req.body?.ids)
      ? [
          ...new Set(
            req.body.ids
              .map((id) => Number(id))
              .filter((id) => Number.isInteger(id) && id > 0),
          ),
        ]
      : [];
    if (!requestedIds.length)
      return res.status(400).json({ error: "Chưa chọn link nào để xóa" });

    const isAdmin = user?.role === "admin" || isAdminEmail(user?.email);
    const linksToCheck = await Promise.all(
      requestedIds.map((linkId) => database.getLinkById(linkId)),
    );
    const deletableIds = linksToCheck
      .filter(Boolean)
      .filter((link) => {
        const isGuestOwner =
          !!guestSessionId &&
          !link.user_id &&
          link.guest_session_id === guestSessionId;
        return isAdmin || isGuestOwner || link.user_id === user?.id;
      })
      .map((link) => Number(link.id));

    if (!deletableIds.length)
      return res.status(403).json({ error: "Không có link hợp lệ để xóa" });

    await database.deleteLinks(deletableIds);
    return res.json({
      ok: true,
      deleted_count: deletableIds.length,
      skipped_count: requestedIds.length - deletableIds.length,
      deleted_ids: deletableIds,
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

app.get("/u/:slug", async (req, res) => {
  try {
    const database = await getDb();
    const publicBaseUrl = await getPublicBaseUrl();
    const slug = normalizeBioSlug(req.params.slug);
    if (!slug)
      return res
        .status(404)
        .sendFile(path.join(__dirname, "..", "public", "404.html"));
    const profile = await database.getBioProfileBySlug(slug);
    if (!profile || profile.is_published === false)
      return res
        .status(404)
        .sendFile(path.join(__dirname, "..", "public", "404.html"));
    const owner = await database.getUserById(profile.user_id);
    const links = await resolvePublicBioLinks(database, profile);
    const canonicalUrl = buildBioShareUrl(publicBaseUrl, slug);
    res.set({
      "Cache-Control": "no-cache,no-store,must-revalidate",
      Pragma: "no-cache",
      "Content-Type": "text/html;charset=utf-8",
    });
    return res.send(buildBioPage(profile, owner, links, canonicalUrl));
  } catch (e) {
    console.error(e);
    return res.status(500).send("Server error");
  }
});

function shouldRedirectUnknownBrowserPath(req) {
  if (req.method !== "GET") return false;
  const pathname = String(req.path || "").trim() || "/";
  if (pathname === "/" || pathname === "/landing") return false;
  if (!pathname.includes("/", 1)) return false;
  if (pathname.includes(".")) return false;
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/go/") ||
    pathname.startsWith("/u/") ||
    pathname.startsWith("/_og/") ||
    pathname === "/login" ||
    pathname === "/register" ||
    pathname.startsWith("/user/")
  ) {
    return false;
  }
  return String(req.headers.accept || "").includes("text/html");
}

app.use((req, res, next) => {
  if (!shouldRedirectUnknownBrowserPath(req)) {
    return next();
  }
  return res.redirect(302, "/");
});

function buildAppLinkMetaTags(
  canonicalUrl,
  webFallbackUrl,
  appLinkOverrideUrl,
  options,
) {
  const webUrl = webFallbackUrl || canonicalUrl;
  const fallbackApp = appLinkOverrideUrl || webFallbackUrl || "";
  const androidUrl = options?.androidUrl || fallbackApp;
  const iosUrl = options?.iosUrl || fallbackApp;
  const hasAndroid = Boolean(androidUrl);
  const hasIos = Boolean(iosUrl);

  const tags = [
    `<meta property="al:web:url" content="${esc(webUrl)}" />`,
    `<meta property="al:web:should_fallback" content="true" />`,
  ];

  if (hasAndroid || hasIos) {
    if (hasAndroid) {
      tags.push(
        `<meta property="al:android:url" content="${esc(androidUrl)}" />`,
      );
      if (options?.androidPackage)
        tags.push(
          `<meta property="al:android:package" content="${esc(options.androidPackage)}" />`,
        );
      if (options?.androidAppName)
        tags.push(
          `<meta property="al:android:app_name" content="${esc(options.androidAppName)}" />`,
        );
    }
    if (hasIos) {
      tags.push(`<meta property="al:ios:url" content="${esc(iosUrl)}" />`);
      if (options?.iosAppName)
        tags.push(
          `<meta property="al:ios:app_name" content="${esc(options.iosAppName)}" />`,
        );
      if (options?.iosAppStoreId)
        tags.push(
          `<meta property="al:ios:app_store_id" content="${esc(options.iosAppStoreId)}" />`,
        );
    }
  }
  return tags.join("\n");
}

function buildBioPage(profile, owner, links, canonicalUrl) {
  const accent = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(profile.accent || "")
    ? profile.accent
    : "#3b82f6";
  const title =
    profile.title?.trim() ||
    owner?.name ||
    owner?.email?.split("@")[0] ||
    "BocLink";
  const subtitle =
    profile.subtitle?.trim() || "Link-in-bio page được tạo từ BocLink.click.";
  const avatar =
    profile.avatar?.trim() || (owner?.name || "R").charAt(0).toUpperCase();
  const pageBase = canonicalUrl.replace(/\/u\/[^/]+$/, "");
  const shortLinks = (links || []).map((l) => {
    return {
      shortUrl: l.short_url || buildLinkShortUrl(l, pageBase),
      originalUrl: l.original_url,
      title: l.og_title || l.original_url,
      clicks: l.clicks || 0,
      type: l.link_type || "direct",
    };
  });
  const isImageAvatar = /^https?:\/\//i.test(avatar);
  const avatarMarkup = isImageAvatar
    ? `<img class="bio-avatar" src="${esc(avatar)}" alt="${esc(title)}" />`
    : `<div class="bio-avatar">${esc(avatar)}</div>`;
  const linksMarkup = shortLinks.length
    ? shortLinks
        .map(
          (l) => `
            <a class="bio-link" href="${esc(l.shortUrl)}" target="_blank" rel="noreferrer">
              <div class="bio-link-title">${esc(l.title)}</div>
              <div class="bio-link-desc">${esc(l.originalUrl)}</div>
              <div class="bio-link-meta">
                <span>${esc(l.type)}</span>
                <span>👁 ${l.clicks.toLocaleString()}</span>
              </div>
            </a>`,
        )
        .join("")
    : `<div class="bio-empty">Chưa có link nào để hiển thị.</div>`;

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(title)} | BocLink</title>
  <meta name="description" content="${esc(subtitle)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(subtitle)}" />
  <meta property="og:image" content="${esc(`${BASE_URL}/og-default.png`)}" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:type" content="profile" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <style>
    :root{color-scheme:dark;--bg:#0d1117;--bg2:#161b27;--bg3:#1e2535;--text:#e2e8f0;--text2:#94a3b8;--border:#2a3347;--accent:${accent};--accent2:#8b5cf6}
    *{box-sizing:border-box} body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:radial-gradient(circle at top, rgba(59,130,246,.22), transparent 35%), linear-gradient(180deg, #0b1020 0%, #090d16 100%);color:var(--text);min-height:100vh}
    a{text-decoration:none;color:inherit}
    .wrap{max-width:760px;margin:0 auto;padding:28px 18px 44px}
    .hero{background:linear-gradient(180deg, rgba(255,255,255,.04), rgba(255,255,255,.02));border:1px solid var(--border);border-radius:28px;padding:22px;box-shadow:0 24px 70px rgba(0,0,0,.25)}
    .cover{height:160px;border-radius:22px;background:linear-gradient(135deg, var(--accent), var(--accent2));margin-bottom:-56px}
    .body{padding:0 4px 10px}
    .bio-avatar{width:112px;height:112px;border-radius:30px;border:5px solid rgba(13,17,23,.9);margin:0 auto;background:linear-gradient(135deg,var(--accent),var(--accent2));display:flex;align-items:center;justify-content:center;font-size:42px;font-weight:900;color:#fff;overflow:hidden;box-shadow:0 18px 30px rgba(0,0,0,.25);object-fit:cover}
    h1{font-size:30px;line-height:1.1;text-align:center;margin:16px 0 8px}
    p.desc{text-align:center;color:var(--text2);margin:0 auto 18px;max-width:560px;line-height:1.6}
    .meta{display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-bottom:18px}
    .pill{padding:8px 12px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid var(--border);color:var(--text2);font-size:12px}
    .links{display:grid;gap:12px;margin-top:18px}
    .bio-link{display:block;background:rgba(255,255,255,.04);border:1px solid var(--border);border-radius:20px;padding:16px 16px 14px;transition:.18s}
    .bio-link:hover{transform:translateY(-2px);border-color:var(--accent);background:rgba(255,255,255,.06)}
    .bio-link-title{font-weight:800;font-size:16px;margin-bottom:4px}
    .bio-link-desc{font-size:13px;color:var(--text2);line-height:1.4;word-break:break-word}
    .bio-link-meta{display:flex;justify-content:space-between;gap:10px;margin-top:10px;color:var(--text2);font-size:11px;text-transform:uppercase;letter-spacing:.06em}
    .bio-empty{padding:18px;border:1px dashed var(--border);border-radius:18px;text-align:center;color:var(--text2);background:rgba(255,255,255,.03)}
    .footer{margin-top:18px;text-align:center;font-size:12px;color:var(--text2)}
    .brand{font-weight:800;color:#fff}
    @media (max-width:520px){.wrap{padding:14px}.hero{padding:16px;border-radius:24px}.cover{height:124px;margin-bottom:-48px} h1{font-size:24px}.bio-avatar{width:92px;height:92px;font-size:34px}}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hero">
      <div class="cover"></div>
      <div class="body">
        ${avatarMarkup}
        <h1>${esc(title)}</h1>
        <p class="desc">${esc(subtitle)}</p>
        <div class="meta">
          <span class="pill">${shortLinks.length.toLocaleString()} link</span>
          <span class="pill">${esc(profile.link_source || "recent")}</span>
          <span class="pill">BocLink Bio</span>
        </div>
        <div class="links">${linksMarkup}</div>
        <div class="footer">Tạo bằng <span class="brand">BocLink</span> · ${owner?.email ? esc(owner.email) : "Public profile"}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function buildShopeeFacebookBridgePage(link, baseUrl, info) {
  const shortUrl = buildLinkShortUrl(link, baseUrl);
  const shortBaseUrl = shortUrl.replace(/\/[^/]+$/, "");
  const title = esc(link.og_title || "BocLink");
  const desc = esc(link.og_desc || "Đang mở Shopee để tiếp tục xem nội dung.");
  const image = link.og_image
    ? esc(link.og_image)
    : `${shortBaseUrl}/og-default.png`;
  const webUrl = info.fallback || link.original_url;
  const appUrl = buildShopeeAppLinkUrl(webUrl);
  const appMeta = buildAppLinkMetaTags(shortUrl, webUrl, appUrl, {
    androidUrl: appUrl,
    androidPackage: SHOPEE_ANDROID_PACKAGE,
    androidAppName: "Shopee",
    iosUrl: appUrl,
    iosAppName: "Shopee",
    iosAppStoreId: SHOPEE_APP_STORE_ID,
  });

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${title}</title>
<meta name="description" content="${desc}" />
<meta name="robots" content="noindex, nofollow" />
<link rel="canonical" href="${esc(shortUrl)}" />
<meta http-equiv="refresh" content="0;url=${esc(webUrl)}" />
<meta property="fb:app_id" content="${FACEBOOK_APP_ID}" />
${appMeta}
<meta property="og:locale" content="vi_VN" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${desc}" />
<meta property="og:url" content="${esc(shortUrl)}" />
<meta property="og:site_name" content="BocLink" />
<meta property="og:image" content="${image}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${title}" />
<meta name="twitter:description" content="${desc}" />
<meta name="twitter:image" content="${image}" />
<style>
  body {
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
    background: #0f172a;
    color: #e2e8f0;
    font: 600 15px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .hint { opacity: 0.72; letter-spacing: 0.01em; }
</style>
</head>
<body>
<div class="hint">Dang mo Shopee...</div>
<script>
(function() {
  var appUrl = ${JSON.stringify(appUrl)};
  var webUrl = ${JSON.stringify(webUrl)};
  var fallbackDelay = /iphone|ipad|ipod/i.test(navigator.userAgent || "") ? 380 : 520;

  if (appUrl) {
    try { window.location.href = appUrl; } catch (_) {}
  }

  setTimeout(function() {
    window.location.replace(webUrl);
  }, fallbackDelay);
})();
</script>
</body>
</html>`;
}

// ─── DIRECT BRIDGE PAGE ───────────────────────────────────────────────────────
// FIX 4: Cải thiện logic để nhảy app ngay, giảm delay, dùng sessionStorage đúng
function buildDirectBridgePage(link, canonicalUrl, info) {
  const title = link.og_title?.trim() || "BocLink";
  const desc =
    link.og_desc?.trim() || "Đang mở ứng dụng gốc để tiếp tục xem nội dung.";
  const image = link.og_image || "";
  const dest = link.original_url;

  const appScheme = info.deeplink || dest;
  const iosScheme = info.deeplink_ios || appScheme;
  const andScheme = info.deeplink_android || appScheme;
  const platform = info.platform_name;
  const bridgeDebug =
    info?.bridge_debug && typeof info.bridge_debug === "object"
      ? info.bridge_debug
      : null;
  const bridgeHeading =
    platform === "tiktok" ? "Dang mo TikTok..." : "Dang mo ung dung...";
  const bridgeStatusDescription =
    platform === "tiktok"
      ? "Trang dang thu mo TikTok. Neu khong mo duoc app, he thong se tu fallback ve web."
      : "Trang dang thu mo ung dung dich. Neu app khong mo duoc, he thong se fallback sang web.";

  // Shopee dùng Universal Link → không cần khai báo al:android/ios:url riêng
  // vì al:web:url đã đủ để OS intercept và mở app
  const appMeta =
    platform === "tiktok"
      ? {
          androidUrl: andScheme,
          androidPackage: TIKTOK_ANDROID_PACKAGE,
          androidAppName: "TikTok",
          iosUrl: iosScheme,
          iosAppName: "TikTok",
          iosAppStoreId: TIKTOK_APP_STORE_ID,
        }
      : platform === "shopee"
        ? {
            // App Links cho Facebook nên trỏ thẳng vào custom scheme của Shopee
            // để tăng khả năng mở app khi user bấm short link trong comment/feed.
            androidUrl: buildShopeeAppLinkUrl(dest),
            androidPackage: SHOPEE_ANDROID_PACKAGE,
            androidAppName: "Shopee",
            iosUrl: buildShopeeAppLinkUrl(dest),
            iosAppName: "Shopee",
            iosAppStoreId: SHOPEE_APP_STORE_ID,
          }
        : undefined;

  const appLinkMeta = buildAppLinkMetaTags(
    canonicalUrl,
    dest,
    appScheme,
    appMeta,
  );
  // Shopee Universal Link → không cần intent:// trick nên androidPkg để trống
  const androidPkg = platform === "tiktok" ? TIKTOK_ANDROID_PACKAGE : "";

  const escJs = (s) =>
    (s || "")
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/'/g, "\\'")
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r");

  const ogImageTag = image
    ? `<meta property="og:image" content="${esc(image)}" />`
    : "";
  const bridgeDebugJson = JSON.stringify(bridgeDebug || null);

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}" />
<meta name="robots" content="noindex, nofollow" />
<link rel="canonical" href="${esc(canonicalUrl)}" />
<meta property="fb:app_id" content="${FACEBOOK_APP_ID}" />
${appLinkMeta}
<meta property="og:locale" content="vi_VN" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(desc)}" />
<meta property="og:url" content="${esc(canonicalUrl)}" />
<meta property="og:site_name" content="BocLink" />
${ogImageTag}
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(desc)}" />
${ogImageTag}
<style>
  :root{color-scheme:light}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;background:#f8fafc;color:#0f172a}
  .bridge-shell{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:28px}
  .bridge-card{width:min(100%,520px);padding:26px 22px;border:1px solid rgba(148,163,184,.32);border-radius:24px;background:#fff;box-shadow:0 24px 60px rgba(15,23,42,.08)}
  .bridge-card h1{margin:0 0 10px;font-size:28px;line-height:1.15;letter-spacing:-.03em}
  .bridge-card p{margin:0;color:#475569;font-size:15px;line-height:1.6}
  .bridge-debug{margin-top:18px;padding-top:18px;border-top:1px solid rgba(148,163,184,.22)}
  .bridge-debug[hidden]{display:none}
  .bridge-debug-meta{display:grid;gap:4px;margin:0 0 14px;color:#334155;font-size:12px;line-height:1.5;word-break:break-word}
  .bridge-debug-meta code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px}
  .bridge-debug-list{margin:0;padding-left:18px;display:grid;gap:8px;color:#0f172a;font-size:13px;line-height:1.5}
  .bridge-debug-list li{word-break:break-word}
</style>
</head>
<body>
<div class="bridge-shell">
  <div class="bridge-card">
    <h1>${esc(bridgeHeading)}</h1>
    <p id="bridgeStatusText">${esc(bridgeStatusDescription)}</p>
    <div class="bridge-debug" id="bridgeDebugPanel" hidden>
      <div class="bridge-debug-meta">
        <div>Request ID: <code id="bridgeDebugRequestId"></code></div>
        <div>Mode: <code id="bridgeDebugMode"></code></div>
      </div>
      <ol class="bridge-debug-list" id="bridgeDebugList"></ol>
    </div>
  </div>
</div>
<script>
(function() {
  var appUrl      = "${escJs(appScheme)}";
  var iosUrl      = "${escJs(iosScheme)}";
  var androidUrl  = "${escJs(andScheme)}";
  var webUrl      = "${escJs(dest)}";
  var canonical   = "${escJs(canonicalUrl)}";
  var androidPkg  = "${escJs(androidPkg)}";
  var platform    = "${escJs(platform)}";
  var iosInAppFallbackUrl = "${escJs(info.ios_inapp_browser_fallback || dest)}";
  var bridgeDebug = ${bridgeDebugJson};
  var bridgeStatusText = document.getElementById('bridgeStatusText');
  var bridgeDebugPanel = document.getElementById('bridgeDebugPanel');
  var bridgeDebugRequestId = document.getElementById('bridgeDebugRequestId');
  var bridgeDebugMode = document.getElementById('bridgeDebugMode');
  var bridgeDebugList = document.getElementById('bridgeDebugList');

  var ua         = navigator.userAgent || '';
  var isIOS      = /iphone|ipad|ipod/i.test(ua);
  var isAndroid  = /android/i.test(ua);
  var isFacebook = /FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua);
  var isZalo     = /ZaloApp/i.test(ua);
  var isInApp    = isFacebook || isZalo;
  var flagKey    = 'rgl_v2_redirected_' + location.pathname;
  var escapedKey = 'rgl_v2_escaped_'    + location.pathname;

  function updateStatusText(text) {
    if (bridgeStatusText && text) {
      bridgeStatusText.textContent = text;
    }
  }

  function formatDebugDetails(details) {
    if (!details || typeof details !== 'object') return '';
    try {
      var parts = Object.keys(details).map(function(key) {
        var value = details[key];
        if (value === undefined || value === null || value === '') return '';
        return key + '=' + String(value);
      }).filter(Boolean);
      return parts.join(' | ');
    } catch (_) {
      return '';
    }
  }

  function appendDebugLine(step, details) {
    if (!(bridgeDebug && bridgeDebug.enabled) || !bridgeDebugList) return;
    var item = document.createElement('li');
    var detailText = formatDebugDetails(details);
    item.textContent = detailText ? (step + ' - ' + detailText) : step;
    bridgeDebugList.appendChild(item);
  }

  function emitBridgeDebug(step, details) {
    appendDebugLine(step, details);
    if (!(bridgeDebug && bridgeDebug.enabled && bridgeDebug.debug_api_url)) return;
    var payload = {
      request_id: bridgeDebug.request_id || '',
      mode: bridgeDebug.mode || '',
      route_slug: bridgeDebug.route_slug || '',
      stage_key: bridgeDebug.stage_key || '',
      page_url: location.href,
      target_url: bridgeDebug.target_url || appUrl || iosUrl || androidUrl || webUrl,
      fallback_url: bridgeDebug.fallback_url || webUrl,
      step: step,
      details: details || {}
    };
    try {
      var body = JSON.stringify(payload);
      if (navigator.sendBeacon && typeof Blob === 'function') {
        try {
          var beaconBody = new Blob([body], { type: 'application/json' });
          if (navigator.sendBeacon(bridgeDebug.debug_api_url, beaconBody)) {
            return;
          }
        } catch (_) {}
      }
      if (window.fetch) {
        fetch(bridgeDebug.debug_api_url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: body,
          keepalive: true,
          credentials: 'same-origin'
        }).catch(function(){});
      }
    } catch (_) {}
  }

  if (bridgeDebug && bridgeDebug.enabled) {
    if (bridgeDebugPanel) bridgeDebugPanel.hidden = false;
    if (bridgeDebugRequestId) bridgeDebugRequestId.textContent = bridgeDebug.request_id || 'n/a';
    if (bridgeDebugMode) bridgeDebugMode.textContent = bridgeDebug.mode || 'n/a';
  }

  window.addEventListener('error', function(event) {
    emitBridgeDebug('window_error', {
      message: event && event.message ? event.message : '',
      source: event && event.filename ? event.filename : '',
      line: event && event.lineno ? event.lineno : '',
      column: event && event.colno ? event.colno : ''
    });
  });
  window.addEventListener('unhandledrejection', function(event) {
    var reason = event && event.reason;
    emitBridgeDebug('unhandled_rejection', {
      reason: reason && reason.message ? reason.message : String(reason || '')
    });
  });
  window.addEventListener('pagehide', function() {
    emitBridgeDebug('pagehide', { hidden: document.hidden ? '1' : '0' });
  }, true);
  document.addEventListener('visibilitychange', function() {
    emitBridgeDebug('visibility_' + (document.hidden ? 'hidden' : 'visible'), {});
  }, true);

  emitBridgeDebug('bridge_page_rendered', {
    platform: platform,
    is_ios: isIOS ? '1' : '0',
    is_android: isAndroid ? '1' : '0',
    is_inapp: isInApp ? '1' : '0'
  });

  function setFlag(key) {
    try { localStorage.setItem(key, Date.now().toString()); } catch(_) {}
  }
  function hasFlag(key) {
    try {
      var val = localStorage.getItem(key);
      if (!val) return false;
      return (Date.now() - parseInt(val, 10)) < 30000;
    } catch(_) { return false; }
  }
  function clearFlag(key) {
    try { localStorage.removeItem(key); } catch(_) {}
  }

  if (platform === 'shopee') {
    updateStatusText('Dang thu mo Shopee...');
    emitBridgeDebug('attempt_open_app', { target: appUrl, branch: 'shopee_universal_link' });
    window.location.href = appUrl;
    emitBridgeDebug('schedule_fallback', { fallback_url: webUrl, delay_ms: '2500' });
    setTimeout(function() {
      if (!document.hidden) {
        updateStatusText('App khong mo duoc, dang chuyen sang web...');
        emitBridgeDebug('fallback_to_web', { fallback_url: webUrl });
        window.location.replace(webUrl);
      }
    }, 2500);
    return;
  }

  if (isInApp && isAndroid) {
    if (hasFlag(escapedKey)) {
      clearFlag(escapedKey);
      window.location.replace(webUrl);
      return;
    }
    setFlag(escapedKey);

    if (platform === 'tiktok') {
      var intentUrl = 'intent://' +
        webUrl.replace(/^https?:\\/\\//, '') +
        '#Intent;scheme=https;package=' + (androidPkg || 'com.ss.android.ugc.trill') +
        ';S.browser_fallback_url=' + encodeURIComponent(webUrl) + ';end';
      updateStatusText('Dang thu mo TikTok tren Android...');
      emitBridgeDebug('attempt_open_app', { target: intentUrl, branch: 'android_inapp_tiktok_intent' });
      window.location.href = intentUrl;
      emitBridgeDebug('schedule_fallback', { fallback_url: webUrl, delay_ms: '2000' });
      setTimeout(function() {
        if (!document.hidden) {
          updateStatusText('TikTok app khong mo duoc, dang quay ve web...');
          emitBridgeDebug('fallback_to_web', { fallback_url: webUrl });
          window.location.replace(webUrl);
        }
      }, 2000);
      return;
    }

    var intentEscape = 'intent://' +
      canonical.replace(/^https?:\\/\\//, '') +
      '#Intent;scheme=https;package=com.android.chrome' +
      ';S.browser_fallback_url=' + encodeURIComponent(canonical) + ';end';
    emitBridgeDebug('attempt_open_app', { target: intentEscape, branch: 'android_inapp_escape' });
    window.location.href = intentEscape;
    emitBridgeDebug('schedule_fallback', { fallback_url: canonical, delay_ms: '1500' });
    setTimeout(function() {
      if (!document.hidden) {
        emitBridgeDebug('fallback_to_web', { fallback_url: canonical });
        window.location.replace(canonical);
      }
    }, 1500);
    return;
  }

  if (isInApp && isIOS) {
    if (hasFlag(escapedKey)) {
      clearFlag(escapedKey);
      window.location.replace(webUrl);
      return;
    }
    setFlag(escapedKey);

    if (platform === 'tiktok') {
      var iosInAppPromptFallbackDelayMs = 4500;
      if (iosUrl && iosUrl !== webUrl) {
        updateStatusText('Dang thu mo TikTok tu Facebook...');
        emitBridgeDebug('attempt_open_app', { target: iosUrl, branch: 'ios_inapp_tiktok' });
        try { window.location.href = iosUrl; } catch (_) {}
      }
      emitBridgeDebug('schedule_fallback', { fallback_url: iosInAppFallbackUrl || webUrl, delay_ms: String(iosInAppPromptFallbackDelayMs) });
      setTimeout(function() {
        if (!document.hidden) {
          var fallbackTarget = iosInAppFallbackUrl || webUrl;
          updateStatusText('TikTok app khong mo duoc, dang chuyen sang web...');
          emitBridgeDebug('fallback_to_web', { fallback_url: fallbackTarget });
          window.location.replace(fallbackTarget);
        }
      }, iosInAppPromptFallbackDelayMs);
      return;
    }

    var target = canonical;
    var a = document.createElement('a');
    a.href = target;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    emitBridgeDebug('open_browser_url', { target: target, branch: 'ios_inapp_browser_escape' });
    a.click();
    document.body.removeChild(a);
    emitBridgeDebug('schedule_fallback', { fallback_url: webUrl, delay_ms: '1500' });
    setTimeout(function() {
      updateStatusText('Dang mo web...');
      emitBridgeDebug('fallback_to_web', { fallback_url: webUrl });
      window.location.replace(webUrl);
    }, 1500);
    return;
  }

  if (hasFlag(flagKey)) return;
  setFlag(flagKey);

  if (isIOS) {
    if (appUrl && appUrl !== webUrl) {
      updateStatusText('Dang thu mo app tren iPhone...');
      emitBridgeDebug('attempt_open_app', { target: iosUrl, branch: 'ios_browser' });
      window.location.href = iosUrl;
      setTimeout(function() {
        if (!document.hidden) {
          updateStatusText('App khong mo duoc, dang chuyen sang web...');
          emitBridgeDebug('fallback_to_web', { fallback_url: webUrl });
          window.location.replace(webUrl);
        }
      }, 1500);
    } else {
      emitBridgeDebug('open_browser_url', { target: webUrl, branch: 'ios_browser_web_only' });
      window.location.replace(webUrl);
    }
    return;
  }

  if (isAndroid) {
    if (androidUrl && androidUrl !== webUrl) {
      var didLeave = false;
      window.addEventListener('blur', function() { didLeave = true; }, { once: true });
      emitBridgeDebug('attempt_open_app', { target: androidUrl, branch: 'android_browser' });
      setTimeout(function() {
        if (!didLeave && !document.hidden) {
          emitBridgeDebug('fallback_to_web', { fallback_url: webUrl });
          window.location.replace(webUrl);
        }
      }, 1500);
      window.location.href = androidUrl;
    } else {
      emitBridgeDebug('open_browser_url', { target: webUrl, branch: 'android_browser_web_only' });
      window.location.replace(webUrl);
    }
    return;
  }

  emitBridgeDebug('open_browser_url', { target: webUrl, branch: 'desktop_fallback' });
  window.location.replace(webUrl);
})();
</script>
</body>
</html>`;
}

function buildArticleFunnelPopup20sTikTokBridgePage(link, canonicalUrl, info) {
  const title = link.og_title?.trim() || "BocLink";
  const desc =
    link.og_desc?.trim() || "Dang mo ung dung goc de tiep tuc xem noi dung.";
  const image = link.og_image || "";
  const browserUrl = String(
    info?.popup20s_browser_url || info?.fallback || link.original_url || "",
  ).trim();
  const iosInAppUrl = String(info?.popup20s_ios_inapp_url || browserUrl).trim();
  const fallbackUrl = browserUrl || String(link.original_url || "").trim();
  const bridgeDebug =
    info?.bridge_debug && typeof info.bridge_debug === "object"
      ? info.bridge_debug
      : null;

  const escJs = (s) =>
    (s || "")
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/'/g, "\\'")
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r");

  const ogImageTag = image
    ? `<meta property="og:image" content="${esc(image)}" />`
    : "";
  const bridgeDebugJson = JSON.stringify(bridgeDebug || null);

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}" />
<meta name="robots" content="noindex, nofollow" />
<link rel="canonical" href="${esc(canonicalUrl)}" />
<meta property="fb:app_id" content="${FACEBOOK_APP_ID}" />
<meta property="og:locale" content="vi_VN" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(desc)}" />
<meta property="og:url" content="${esc(canonicalUrl)}" />
<meta property="og:site_name" content="BocLink" />
${ogImageTag}
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(desc)}" />
${ogImageTag}
<style>
  :root{color-scheme:light}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;background:#f8fafc;color:#0f172a}
  .bridge-shell{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:28px}
  .bridge-card{width:min(100%,520px);padding:26px 22px;border:1px solid rgba(148,163,184,.32);border-radius:24px;background:#fff;box-shadow:0 24px 60px rgba(15,23,42,.08)}
  .bridge-card h1{margin:0 0 10px;font-size:28px;line-height:1.15;letter-spacing:-.03em}
  .bridge-card p{margin:0;color:#475569;font-size:15px;line-height:1.6}
  .bridge-debug{margin-top:18px;padding-top:18px;border-top:1px solid rgba(148,163,184,.22)}
  .bridge-debug[hidden]{display:none}
  .bridge-debug-meta{display:grid;gap:4px;margin:0 0 14px;color:#334155;font-size:12px;line-height:1.5;word-break:break-word}
  .bridge-debug-meta code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px}
  .bridge-debug-list{margin:0;padding-left:18px;display:grid;gap:8px;color:#0f172a;font-size:13px;line-height:1.5}
  .bridge-debug-list li{word-break:break-word}
</style>
</head>
<body>
<div class="bridge-shell">
  <div class="bridge-card">
    <h1>Dang mo TikTok...</h1>
    <p id="bridgeStatusText">Trang dang thu mo TikTok. Neu khong mo duoc app, he thong se fallback ve web.</p>
    <div class="bridge-debug" id="bridgeDebugPanel" hidden>
      <div class="bridge-debug-meta">
        <div>Request ID: <code id="bridgeDebugRequestId"></code></div>
        <div>Mode: <code id="bridgeDebugMode"></code></div>
      </div>
      <ol class="bridge-debug-list" id="bridgeDebugList"></ol>
    </div>
  </div>
</div>
<script>
(function() {
  var browserUrl = "${escJs(browserUrl)}";
  var iosInAppUrl = "${escJs(iosInAppUrl)}";
  var fallbackUrl = "${escJs(fallbackUrl)}";
  var bridgeDebug = ${bridgeDebugJson};
  var bridgeStatusText = document.getElementById('bridgeStatusText');
  var bridgeDebugPanel = document.getElementById('bridgeDebugPanel');
  var bridgeDebugRequestId = document.getElementById('bridgeDebugRequestId');
  var bridgeDebugMode = document.getElementById('bridgeDebugMode');
  var bridgeDebugList = document.getElementById('bridgeDebugList');
  var ua = navigator.userAgent || '';
  var isIOS = /iphone|ipad|ipod/i.test(ua);
  var isFacebook = /FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua);
  var isZalo = /ZaloApp/i.test(ua);
  var isInApp = isFacebook || isZalo;
  var didLeavePage = false;
  var blurTimer = null;

  function updateStatusText(text) {
    if (bridgeStatusText && text) bridgeStatusText.textContent = text;
  }

  function appendDebugLine(step, details) {
    if (!(bridgeDebug && bridgeDebug.enabled) || !bridgeDebugList) return;
    var item = document.createElement('li');
    var text = step;
    if (details && typeof details === 'object') {
      try {
        var parts = Object.keys(details).map(function(key) {
          var value = details[key];
          if (value === undefined || value === null || value === '') return '';
          return key + '=' + String(value);
        }).filter(Boolean);
        if (parts.length) text += ' - ' + parts.join(' | ');
      } catch (_) {}
    }
    item.textContent = text;
    bridgeDebugList.appendChild(item);
  }

  function emitBridgeDebug(step, details) {
    appendDebugLine(step, details);
    if (!(bridgeDebug && bridgeDebug.enabled && bridgeDebug.debug_api_url)) return;
    var payload = {
      request_id: bridgeDebug.request_id || '',
      mode: bridgeDebug.mode || '',
      route_slug: bridgeDebug.route_slug || '',
      stage_key: bridgeDebug.stage_key || '',
      page_url: location.href,
      target_url: bridgeDebug.target_url || iosInAppUrl || browserUrl,
      fallback_url: bridgeDebug.fallback_url || fallbackUrl,
      step: step,
      details: details || {}
    };
    try {
      var body = JSON.stringify(payload);
      if (navigator.sendBeacon && typeof Blob === 'function') {
        try {
          var beaconBody = new Blob([body], { type: 'application/json' });
          if (navigator.sendBeacon(bridgeDebug.debug_api_url, beaconBody)) return;
        } catch (_) {}
      }
      if (window.fetch) {
        fetch(bridgeDebug.debug_api_url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: body,
          keepalive: true,
          credentials: 'same-origin'
        }).catch(function(){});
      }
    } catch (_) {}
  }

  if (bridgeDebug && bridgeDebug.enabled) {
    if (bridgeDebugPanel) bridgeDebugPanel.hidden = false;
    if (bridgeDebugRequestId) bridgeDebugRequestId.textContent = bridgeDebug.request_id || 'n/a';
    if (bridgeDebugMode) bridgeDebugMode.textContent = bridgeDebug.mode || 'n/a';
  }

  emitBridgeDebug('bridge_page_rendered', {
    is_ios: isIOS ? '1' : '0',
    is_inapp: isInApp ? '1' : '0'
  });

  function markLeft() {
    didLeavePage = true;
    emitBridgeDebug('mark_left', {
      hidden: document.hidden ? '1' : '0'
    });
  }

  function clearBlurTimer() {
    if (!blurTimer) return;
    clearTimeout(blurTimer);
    blurTimer = null;
  }

  function onVisibilityChange() {
    if (document.hidden) {
      clearBlurTimer();
      markLeft();
    }
    emitBridgeDebug('visibility_' + (document.hidden ? 'hidden' : 'visible'), {});
  }

  function onBlur() {
    clearBlurTimer();
    blurTimer = setTimeout(function() {
      blurTimer = null;
      if (document.hidden || !document.hasFocus()) {
        markLeft();
      }
    }, 800);
  }

  function onFocus() {
    clearBlurTimer();
    emitBridgeDebug('focus', {});
  }

  window.addEventListener('error', function(event) {
    emitBridgeDebug('window_error', {
      message: event && event.message ? event.message : ''
    });
  });
  window.addEventListener('pagehide', markLeft, true);
  window.addEventListener('pagehide', function() {
    emitBridgeDebug('pagehide', { hidden: document.hidden ? '1' : '0' });
  }, true);
  window.addEventListener('blur', onBlur, true);
  window.addEventListener('focus', onFocus, true);
  document.addEventListener('visibilitychange', onVisibilityChange, true);

  function openSameWindow(targetUrl) {
    if (!targetUrl) return false;
    try {
      window.location.href = targetUrl;
      return true;
    } catch (_) {
      return false;
    }
  }

  if (isIOS && isInApp) {
    var iosInAppPromptFallbackDelayMs = 4500;
    updateStatusText('Dang thu mo TikTok tu Facebook...');
    emitBridgeDebug('attempt_open_app', { target: iosInAppUrl || browserUrl || fallbackUrl });
    openSameWindow(iosInAppUrl || browserUrl || fallbackUrl);
    emitBridgeDebug('schedule_fallback', { fallback_url: fallbackUrl, delay_ms: String(iosInAppPromptFallbackDelayMs) });
    setTimeout(function() {
      if (!didLeavePage && !document.hidden && fallbackUrl) {
        updateStatusText('TikTok app khong mo duoc, dang chuyen sang web...');
        emitBridgeDebug('fallback_to_web', { fallback_url: fallbackUrl });
        window.location.replace(fallbackUrl);
      }
    }, iosInAppPromptFallbackDelayMs);
    return;
  }

  if (browserUrl) {
    emitBridgeDebug('open_browser_url', { target: browserUrl });
    openSameWindow(browserUrl);
    return;
  }

  if (fallbackUrl) {
    emitBridgeDebug('fallback_to_web', { fallback_url: fallbackUrl });
    window.location.replace(fallbackUrl);
  }
})();
</script>
</body>
</html>`;
}

function buildArticleFunnelTikTokInAppBridgePage(
  link,
  canonicalUrl,
  targetUrl,
  iosTargetUrl = "",
) {
  const title = link.og_title?.trim() || "BocLink";
  const desc =
    link.og_desc?.trim() || "Dang mo ung dung goc de tiep tuc xem noi dung.";
  const image = link.og_image || "";
  const dest = String(targetUrl || link.original_url || "").trim();
  const iosDest = String(iosTargetUrl || "").trim() || dest;

  const escJs = (s) =>
    (s || "")
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/'/g, "\\'")
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r");

  const ogImageTag = image
    ? `<meta property="og:image" content="${esc(image)}" />`
    : "";

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}" />
<meta name="robots" content="noindex, nofollow" />
<link rel="canonical" href="${esc(canonicalUrl)}" />
<meta property="fb:app_id" content="${FACEBOOK_APP_ID}" />
<meta property="og:locale" content="vi_VN" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(desc)}" />
<meta property="og:url" content="${esc(canonicalUrl)}" />
<meta property="og:site_name" content="BocLink" />
${ogImageTag}
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(desc)}" />
${ogImageTag}
</head>
<body>
<script>
(function() {
  var webUrl = "${escJs(dest)}";
  var iosUrl = "${escJs(iosDest)}";
  var ua = navigator.userAgent || '';
  var isIOS = /iphone|ipad|ipod/i.test(ua);
  var isFacebook = /FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua);
  var isZalo = /ZaloApp/i.test(ua);
  var isInApp = isFacebook || isZalo;
  var escapedKey = 'rgl_lab_tiktok_inapp_' + location.pathname;

  function setFlag(key) {
    try { localStorage.setItem(key, Date.now().toString()); } catch(_) {}
  }
  function hasFlag(key) {
    try {
      var val = localStorage.getItem(key);
      if (!val) return false;
      return (Date.now() - parseInt(val, 10)) < 30000;
    } catch(_) { return false; }
  }
  function clearFlag(key) {
    try { localStorage.removeItem(key); } catch(_) {}
  }

  function openViaAnchor(targetUrl) {
    if (!targetUrl) return;
    var anchor = document.createElement('a');
    anchor.href = targetUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }

  if (isIOS && isInApp) {
    if (hasFlag(escapedKey)) {
      clearFlag(escapedKey);
      window.location.replace(webUrl);
      return;
    }
    setFlag(escapedKey);
    if (iosUrl && iosUrl !== webUrl) {
      try { window.location.href = iosUrl; } catch (_) {}
    } else {
      openViaAnchor(webUrl);
    }
    setTimeout(function() {
      if (!document.hidden) {
        window.location.replace(webUrl);
      }
    }, 1500);
    return;
  }

  window.location.replace(webUrl);
})();
</script>
</body>
</html>`;
}

// ─── OG PAGE (cho bot crawler) ───────────────────────────────────────────────
function buildOgPage(link, baseUrl) {
  const shortUrl = buildLinkShortUrl(link, baseUrl);
  const shortBaseUrl = shortUrl.replace(/\/[^/]+$/, "");
  const title = esc(link.og_title || "BocLink");
  const desc = esc(link.og_desc || "Nhấn vào link để xem nội dung");
  const image = link.og_image
    ? esc(link.og_image)
    : `${shortBaseUrl}/og-default.png`;
  const dest = link.original_url;
  const isVideoLink = (link.link_type || "direct").trim() === "video";
  const detectedInfo = detectPlatformDeep(dest, "ios");
  const info = isVideoLink
    ? detectedInfo
    : buildRegularTikTokLinkInfo(dest, detectedInfo);
  const appMeta =
    !isVideoLink && info.platform_name !== "generic"
      ? buildAppLinkMetaTags(
          shortUrl,
          dest,
          info.deeplink_ios,
          info.platform_name === "tiktok"
            ? {
                androidUrl: info.deeplink_android,
                androidPackage: TIKTOK_ANDROID_PACKAGE,
                androidAppName: "TikTok",
                iosUrl: info.deeplink_ios,
                iosAppName: "TikTok",
                iosAppStoreId: TIKTOK_APP_STORE_ID,
              }
            : {
                androidUrl: buildShopeeAppLinkUrl(dest),
                androidPackage: SHOPEE_ANDROID_PACKAGE,
                androidAppName: "Shopee",
                iosUrl: buildShopeeAppLinkUrl(dest),
                iosAppName: "Shopee",
                iosAppStoreId: SHOPEE_APP_STORE_ID,
              },
        )
      : "";
  const fbAppIdMeta = isVideoLink
    ? ""
    : `<meta property="fb:app_id" content="${FACEBOOK_APP_ID}" />`;

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
${fbAppIdMeta}
${appMeta}
<title>${title}</title>
<meta name="description" content="${desc}" />
<meta property="og:type"         content="website" />
<meta property="og:url"          content="${esc(shortUrl)}" />
<meta property="og:title"        content="${title}" />
<meta property="og:description"  content="${desc}" />
<meta property="og:image"        content="${image}" />
<meta property="og:image:width"  content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:site_name"    content="BocLink" />
<meta name="twitter:card"        content="summary_large_image" />
<meta name="twitter:title"       content="${title}" />
<meta name="twitter:description" content="${desc}" />
<meta name="twitter:image"       content="${image}" />
</head>
<body>
<script>window.location.href = ${JSON.stringify(dest)};</script>
</body>
</html>`;
}

// ─── VIDEO UPLOAD ─────────────────────────────────────────────────────────────
const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => {
      const dir = require("path").join(__dirname, "..", "public", "uploads");
      try {
        if (!require("fs").existsSync(dir))
          require("fs").mkdirSync(dir, { recursive: true });
      } catch (_) {}
      cb(null, dir);
    },
    filename: (_, file, cb) =>
      cb(
        null,
        nanoid(12) + require("path").extname(file.originalname).toLowerCase(),
      ),
  }),
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_, file, cb) =>
    cb(null, /\.(mp4|webm|mov|avi|mkv)$/i.test(file.originalname)),
});

app.post(
  "/api/upload-video",
  requireAuth,
  videoUploadMw.single("video"),
  async (req, res) => {
    const user = await resolveUser(req);
    const plan = user?.plan || "free";
    if (!PLANS[plan]?.videoLink)
      return res
        .status(403)
        .json({ error: "Tính năng này yêu cầu gói Pro", upgrade: true });
    if (!req.file)
      return res.status(400).json({
        error: "Không có file hoặc định dạng không hợp lệ (mp4, webm, mov)",
      });

    try {
      if (R2_VIDEO_OK && req.file.buffer) {
        const result = await uploadVideoBufferToR2(req.file.buffer, {
          originalName: req.file.originalname,
          contentType: req.file.mimetype,
        });
        return res.json(result);
      }
      if (CLOUDINARY_OK && req.file.buffer) {
        const result = await uploadToCloudinary(
          req.file.buffer,
          req.file.originalname,
          "video",
        );
        return res.json({
          url: buildCloudinaryPlayableVideoUrl(result.secure_url),
          thumb: buildCloudinaryVideoThumbUrl(result),
          public_id: result.public_id,
          source: "cloudinary",
          duration: result.duration,
        });
      } else {
        return res.json({
          url: `/uploads/${req.file.filename}`,
          thumb: null,
          source: "local",
        });
      }
    } catch (e) {
      console.error("[upload-video]", e.message);
      if (e.message === "VIDEO_TYPE_NOT_SUPPORTED") {
        return res.status(400).json({
          error: "Định dạng video chưa được hỗ trợ",
        });
      }
      return res
        .status(500)
        .json({ error: "Upload video thất bại: " + e.message });
    }
  },
);

function buildVideoPage(link) {
  const launchUrl = buildVideoLaunchUrl(link);
  const overlayConfig = parseVideoOverlayConfig(link.video_overlay_text);
  const overlayTextRaw = overlayConfig.text || "";
  const overlayText = esc(
    overlayTextRaw &&
      overlayTextRaw !== "Bấm vào đây để ủng hộ và xem sản phẩm →"
      ? overlayTextRaw
      : "Bấm vào đây để ủng hộ và quay lại để xem tiếp",
  );
  const buildStageLaunchConfig = (targetUrl) => {
    return buildOverlayLaunchConfig(targetUrl || link.original_url || "");
  };
  const overlayStages = [
    {
      id: "overlay-3s",
      stage_key: "3s",
      label: "Mốc 3s",
      delayMs: 3000,
      enabled: true,
      ...buildStageLaunchConfig(
        overlayConfig.popup_urls["3s"] || link.original_url || "",
      ),
    },
    {
      id: "overlay-5s",
      stage_key: "5s",
      label: "Mốc 5s",
      delayMs: 5000,
      enabled: true,
      ...buildStageLaunchConfig(
        overlayConfig.popup_urls["5s"] || link.original_url || "",
      ),
    },
    {
      id: "overlay-300s",
      stage_key: "300s",
      label: "Mốc 300s",
      delayMs: 300000,
      enabled: true,
      ...buildStageLaunchConfig(
        overlayConfig.popup_urls["300s"] || link.original_url || "",
      ),
    },
  ];
  const ogTitle = esc(link.og_title || "Xem video");
  const ogDesc = esc(
    link.og_desc || "Nội dung đang sẵn sàng. Bấm vào màn hình để tiếp tục.",
  );
  const ogImage = esc(link.og_image || "");
  const popupPreviewHtml = ogImage
    ? `<img class="popup-preview-image" src="${ogImage}" alt="${ogTitle}" />`
    : `<div class="popup-preview-fallback">
        <div class="popup-preview-badge">MỞ APP</div>
        <div class="popup-preview-copy">${overlayText}</div>
      </div>`;
  const rawVideoUrl = String(link.video_url || "").trim();
  const videoUrl = buildCloudinaryPlayableVideoUrl(rawVideoUrl);

  let videoHtml = "";
  const ytMatch = rawVideoUrl.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  const ytEmbed = rawVideoUrl.match(/youtube\.com\/embed\/([A-Za-z0-9_-]{11})/);
  if (ytMatch || ytEmbed) {
    const vid = ytMatch ? ytMatch[1] : ytEmbed[1];
    videoHtml = `<iframe id="videoEl"
      src="https://www.youtube.com/embed/${vid}?autoplay=1&mute=1&enablejsapi=1&rel=0&modestbranding=1&playsinline=1"
      frameborder="0" allow="autoplay;encrypted-media;gyroscope;fullscreen"
      style="position:absolute;top:0;left:0;width:100%;height:100%;border:0"></iframe>`;
  } else if (videoUrl) {
    videoHtml = `<video id="videoEl" src="${esc(videoUrl)}"
      ${ogImage ? `poster="${ogImage}"` : ""}
      autoplay muted playsinline webkit-playsinline preload="auto" disableRemotePlayback controls
      style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:contain;background:#111827;border-radius:18px"
      onloadedmetadata="fitVideo(this)" onloadeddata="fitVideo(this)"></video>`;
  } else {
    videoHtml = `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,.4);font-size:16px">Không có video</div>`;
  }

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"/>
<title>${ogTitle}</title>
${ogImage ? `<meta property="og:image" content="${ogImage}"/>` : ""}
<meta property="og:title" content="${ogTitle}"/>
<style>
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html,body{width:100%;min-height:100%;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#111827;background:#efefef}
body{overflow-x:hidden}
.shell{width:min(100%,860px);margin:0 auto;padding:0 0 40px}
.site-bar{padding:18px 24px 10px;background:#fff;font-size:1.12rem;font-weight:700;letter-spacing:-.02em;color:#111827}
.card{position:relative;background:#fff;min-height:100vh}
.content-panel{padding:0 24px 24px}
.content-panel h1{margin:0 0 28px;font-size:2.16rem;line-height:1.2;letter-spacing:-.045em;color:#000;font-weight:700}
.content-panel .lead{margin:0 0 16px;font-size:1rem;line-height:1.6;color:#374151}
.article-copy{font-size:1rem;line-height:1.7;color:#1f2937}
.article-copy p + p{margin-top:12px}
.media-panel{position:relative;width:100%;overflow:hidden;background:#fff;padding:0 24px 22px}
.vbox{position:relative;width:100%;aspect-ratio:16/9;min-height:220px;display:flex;align-items:center;justify-content:center;background:#000}
.video-shell{position:relative;width:100%;background:#000}
@media (min-width:768px){.shell{max-width:760px}.site-bar{padding:18px 32px 12px}.content-panel{padding:0 32px 26px}.content-panel h1{font-size:2.45rem}.media-panel{padding:0 32px 26px}}
.cd-wrap{position:fixed;top:14px;right:14px;z-index:30;display:none !important;align-items:center;justify-content:center}
.countdown-chip{min-width:112px;padding:10px 12px;border-radius:14px;background:rgba(17,24,39,.88);border:1px solid rgba(255,255,255,.18);box-shadow:0 10px 30px rgba(0,0,0,.28)}
.countdown-top{display:flex;align-items:center;justify-content:space-between;gap:10px}
.countdown-label{font-size:11px;font-weight:700;letter-spacing:.02em;color:rgba(243,244,246,.84)}
.cd-num{font-size:17px;font-weight:900;color:#fff}
.countdown-bar{position:relative;width:100%;height:5px;margin-top:7px;border-radius:999px;background:rgba(255,255,255,.15);overflow:hidden}
.cd-prog{position:absolute;left:0;top:0;height:100%;width:0%;border-radius:999px;background:#1d9bf0;transition:width .12s linear}
.overlay{position:fixed;inset:0;z-index:31;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.85);opacity:0;pointer-events:none;transition:opacity .24s}
.overlay.show{opacity:1;pointer-events:all}
.overlay.launching{opacity:0;pointer-events:none}
.overlay-hint{position:relative;width:min(90vw,300px);border-radius:10px;overflow:visible;box-shadow:0 18px 42px rgba(0,0,0,.35)}
.overlay-hint::before,.overlay-hint::after{content:"";position:absolute;inset:0;border-radius:10px;background:#111827;opacity:0;pointer-events:none;z-index:-1;transition:opacity .2s ease,transform .2s ease}
.overlay[data-stack-depth="2"] .overlay-hint::before,.overlay[data-stack-depth="3"] .overlay-hint::before{opacity:1;transform:translateY(10px) scale(.97)}
.overlay[data-stack-depth="3"] .overlay-hint::after{opacity:1;transform:translateY(20px) scale(.94)}
.popup-close-btn{position:absolute;top:1px;right:1px;z-index:4;background:#1d9bf0;color:#fff;border:none;border-radius:50%;width:50px;height:50px;font-size:25px;cursor:pointer;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 10px 24px rgba(29,155,240,.36);opacity:0;pointer-events:none}
.x-btn.show{opacity:1;pointer-events:all}
.popup-preview-image,.popup-preview-fallback{width:100%;display:block;border-radius:10px}
.popup-preview-image{height:auto;background:#d1d5db}
.popup-preview-fallback{aspect-ratio:3/4;background:linear-gradient(180deg,#111827 0%,#1f2937 100%);padding:22px 18px;display:flex;flex-direction:column;justify-content:flex-end;gap:12px}
.popup-preview-badge,.overlay-stage-label,.overlay-stack-badge{display:none !important}
.popup-preview-copy{font-size:1.08rem;line-height:1.35;color:#fff;font-weight:800;text-shadow:0 2px 8px rgba(0,0,0,.28)}
.pf{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);z-index:29;font-size:52px;opacity:0;pointer-events:none;transition:opacity .15s}
.pf.show{opacity:1}
</style>
</head>
<body>
<main class="shell">
  <div class="site-bar">DRAMA</div>
  <section class="card">
    <div class="content-panel">
      <h1>${ogTitle}</h1>
      <p class="lead">${ogDesc}</p>
    </div>
    <div class="media-panel">
      <div class="video-shell">
      <div class="vbox" id="vbox">
        ${videoHtml}
        <div class="pf" id="pf">⏸</div>
        <div class="cd-wrap" id="cdWrap">
          <div class="countdown-chip">
            <div class="countdown-top">
              <span class="countdown-label">Mở tiếp sau</span>
              <span class="cd-num" id="cdNum">3</span>
            </div>
            <div class="countdown-bar">
              <span class="cd-prog" id="cdProg"></span>
            </div>
          </div>
        </div>
        <div class="overlay" id="overlay" onclick="goApp()">
          <div class="overlay-hint">
            <button class="popup-close-btn x-btn" id="xBtn" type="button" onclick="goApp()">X</button>
            <div class="overlay-stage-label" id="overlayStageLabel">Mốc 3s</div>
            ${popupPreviewHtml}
            <div class="overlay-stack-badge" id="overlayStackBadge" hidden>+1 popup đang chờ</div>
          </div>
        </div>
      </div>
      </div>
    </div>
    <div class="content-panel">
      <div class="article-copy">
        <p>${ogDesc}</p>
      </div>
    </div>
  </section>
</main>
<script>
(function(){
  var LAUNCH_URL = ${JSON.stringify(launchUrl)};
  var OVERLAY_STAGES = ${JSON.stringify(overlayStages)}.filter(function(stage){ return !!stage.enabled; });

  var videoEl = document.getElementById('videoEl');
  var overlay = document.getElementById('overlay');
  var xBtn    = document.getElementById('xBtn');
  var cdWrap  = document.getElementById('cdWrap');
  var cdProg  = document.getElementById('cdProg');
  var cdNum   = document.getElementById('cdNum');
  var overlayStageLabel = document.getElementById('overlayStageLabel');
  var overlayStackBadge = document.getElementById('overlayStackBadge');
  var pf      = document.getElementById('pf');
  var shown   = false;
  var launching = false;
  var countdownRaf = 0;
  var activeStageIndex = -1;
  var dismissedStageIds = [];
  var timerOriginMs = Date.now();

  function flashPauseIndicator() {
    if (!pf) return;
    pf.classList.add('show');
    setTimeout(function(){pf.classList.remove('show');},600);
  }

  function getElapsedMs() {
    return Date.now() - timerOriginMs;
  }

  function isStageDismissed(index) {
    var stage = OVERLAY_STAGES[index];
    if (!stage) return true;
    return dismissedStageIds.indexOf(stage.id) >= 0;
  }

  function saveDismissedStage(index) {
    var stage = OVERLAY_STAGES[index];
    if (!stage || isStageDismissed(index)) return;
    dismissedStageIds.push(stage.id);
  }

  function hasRemainingStages() {
    return dismissedStageIds.length < OVERLAY_STAGES.length;
  }

  function getPendingStageIndexes(elapsedMs) {
    return OVERLAY_STAGES.reduce(function(result, stage, index){
      if (!isStageDismissed(index) && elapsedMs >= Number(stage.delayMs || 0)) {
        result.push(index);
      }
      return result;
    }, []);
  }

  function getNextStageIndex(elapsedMs) {
    for (var index = 0; index < OVERLAY_STAGES.length; index += 1) {
      if (!isStageDismissed(index) && elapsedMs < Number(OVERLAY_STAGES[index].delayMs || 0)) {
        return index;
      }
    }
    return -1;
  }

  function stopCountdownLoop() {
    if (!countdownRaf) return;
    cancelAnimationFrame(countdownRaf);
    countdownRaf = 0;
  }

  function hideOverlayUi() {
    overlay.classList.remove('show');
    overlay.classList.remove('launching');
    overlay.dataset.stackDepth = '0';
    xBtn.classList.remove('show');
    if (overlayStageLabel) {
      overlayStageLabel.textContent =
        (OVERLAY_STAGES[0] && OVERLAY_STAGES[0].label) || '';
    }
    if (overlayStackBadge) {
      overlayStackBadge.hidden = true;
      overlayStackBadge.textContent = '';
    }
    shown = false;
    activeStageIndex = -1;
  }

  function primeVideoPlayback() {
    if (!(videoEl && videoEl.tagName === 'VIDEO')) return;
    try {
      videoEl.muted = true;
      videoEl.defaultMuted = true;
      videoEl.playsInline = true;
      videoEl.setAttribute('muted', '');
      videoEl.setAttribute('playsinline', '');
      videoEl.setAttribute('webkit-playsinline', '');
      videoEl.setAttribute('preload', 'auto');
      var playPromise = videoEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(function(){});
      }
    } catch(_){}
  }

  window.fitVideo = function(v) {
    if (!v.videoWidth) return;
    var sw=window.innerWidth, sh=window.innerHeight;
    var isDesktop = sw >= 768;
    var isPortrait = v.videoHeight >= v.videoWidth;
    var maxW;
    var maxH;
    if (isDesktop) {
      maxW = Math.min(sw - 40, isPortrait ? 520 : 960);
      maxH = Math.min(sh - 40, isPortrait ? 820 : 720);
    } else {
      maxW = Math.min(sw - 24, isPortrait ? sw * 0.9 : sw * 0.94);
      maxH = Math.min(sh - 32, isPortrait ? sh * 0.76 : sh * 0.62);
    }
    var scale = Math.min(maxW/v.videoWidth, maxH/v.videoHeight);
    var w = v.videoWidth*scale, h = v.videoHeight*scale;
    var box = document.getElementById('vbox');
    box.style.width = w+'px'; box.style.height = h+'px';
    v.style.width='100%'; v.style.height='100%';
  };
  window.addEventListener('resize', function(){
    if(videoEl && videoEl.tagName==='VIDEO') fitVideo(videoEl);
  });
  if (videoEl && videoEl.tagName === 'VIDEO') {
    videoEl.addEventListener('loadeddata', function(){
      fitVideo(videoEl);
      primeVideoPlayback();
    });
    videoEl.addEventListener('canplay', primeVideoPlayback);
    setTimeout(primeVideoPlayback, 0);
    setTimeout(primeVideoPlayback, 240);
    document.addEventListener('touchstart', function onFirstTouch(){
      primeVideoPlayback();
      document.removeEventListener('touchstart', onFirstTouch, true);
    }, true);
  }

  function renderCountdown(elapsedMs) {
    var nextStageIndex = getNextStageIndex(elapsedMs);
    if (nextStageIndex < 0) {
      cdWrap.style.display = 'none';
      return;
    }
    var nextStage = OVERLAY_STAGES[nextStageIndex];
    var nextDelay = Number(nextStage.delayMs || 0);
    var left = Math.max(0, nextDelay - elapsedMs);
    if (!shown) {
      resumePlayback();
    }
    cdWrap.style.display = 'flex';
    cdProg.style.width = (100 * (1 - left / nextDelay)) + '%';
    cdNum.textContent = String(Math.max(1, Math.ceil(left / 1000)));
  }

  function renderOverlay(pendingIndexes){
    if (!pendingIndexes.length) return;
    var topIndex = pendingIndexes[pendingIndexes.length - 1];
    var stackDepth = Math.min(3, pendingIndexes.length);
    var shouldFlash = !shown || activeStageIndex !== topIndex;
    shown = true;
    activeStageIndex = topIndex;
    overlay.dataset.stackDepth = String(stackDepth);
    overlay.classList.add('show');
    overlay.classList.remove('launching');
    xBtn.classList.add('show');
    cdWrap.style.display='none';
    if (overlayStageLabel) {
      overlayStageLabel.textContent = OVERLAY_STAGES[topIndex].label || 'Mở app';
    }
    if (overlayStackBadge) {
      if (pendingIndexes.length > 1) {
        overlayStackBadge.hidden = false;
        overlayStackBadge.textContent = '+' + String(pendingIndexes.length - 1) + ' popup đang chờ';
      } else {
        overlayStackBadge.hidden = true;
        overlayStackBadge.textContent = '';
      }
    }
    if (shouldFlash) {
      flashPauseIndicator();
    }
    pausePlayback();
  }

  function pausePlayback(){
    try{
      if(videoEl&&videoEl.tagName==='VIDEO') videoEl.pause();
      else if(videoEl&&videoEl.tagName==='IFRAME')
        videoEl.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}','*');
    }catch(_){}
  }

  function resumePlayback(){
    try{
      if(videoEl&&videoEl.tagName==='VIDEO') videoEl.play();
      else if(videoEl&&videoEl.tagName==='IFRAME')
        videoEl.contentWindow.postMessage('{"event":"command","func":"playVideo","args":""}','*');
    }catch(_){}
  }

  function openViaAnchor(targetUrl, targetName, relValue) {
    if (!targetUrl) return false;
    try {
      var anchor = document.createElement('a');
      anchor.href = targetUrl;
      anchor.rel = relValue || 'noreferrer noopener';
      anchor.target = targetName || '_self';
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      setTimeout(function() {
        try { anchor.remove(); } catch (_) {}
      }, 0);
      return true;
    } catch (_) {
      return false;
    }
  }

  function buildAndroidIntentUrl(targetUrl, packageName, fallbackUrl) {
    if (!targetUrl || !packageName) return '';
    try {
      var parsed = new URL(targetUrl);
      var noScheme = targetUrl.replace(/^https?:\\/\\//i, '');
      var fallback = fallbackUrl || targetUrl;
      return 'intent://' + noScheme +
        '#Intent;scheme=' + parsed.protocol.replace(':', '') +
        ';package=' + packageName +
        ';S.browser_fallback_url=' + encodeURIComponent(fallback) +
        ';end';
    } catch (_) {
      return '';
    }
  }

  function launchDirectTarget(stage) {
    if (!stage) return false;
    var ua = navigator.userAgent || '';
    var isIOS = /iphone|ipad|ipod/i.test(ua);
    var isAndroid = /android/i.test(ua);
    var isFacebook = /FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua);
    var isZalo = /ZaloApp/i.test(ua);
    var isInApp = isFacebook || isZalo;

    if (stage.direct_platform === 'shopee') {
      if (isAndroid) {
        var shopeeIntentUrl =
          stage.direct_android_intent_url ||
          buildAndroidIntentUrl(
            stage.direct_android_url || stage.direct_web_url,
            stage.direct_android_package || 'com.shopee.vn',
            stage.direct_web_url
          );
        if (shopeeIntentUrl) {
          openViaAnchor(shopeeIntentUrl);
        } else if (stage.direct_app_url) {
          openViaAnchor(stage.direct_app_url);
        }
        setTimeout(function() {
          if (!document.hidden && stage.direct_web_url) {
            window.location.replace(stage.direct_web_url);
          }
        }, 1600);
        return true;
      }
      if (isIOS) {
        var iosTarget = isInApp
          ? (stage.direct_ios_fb_url || stage.direct_web_url || stage.direct_ios_url)
          : (stage.direct_ios_browser_url || stage.direct_ios_url || stage.direct_web_url);
        if (iosTarget) {
          openViaAnchor(iosTarget, '_blank', 'noopener');
        }
        setTimeout(function() {
          if (!document.hidden && stage.direct_web_url) {
            window.location.replace(stage.direct_web_url);
          }
        }, isInApp ? 1500 : 1600);
        return true;
      }
      if (stage.direct_web_url) {
        openViaAnchor(stage.direct_web_url);
        return true;
      }
    }

    if (stage.direct_platform === 'tiktok') {
      var isTikTokPopup20s = String(stage.stage_key || '') === '20s';
      var tiktokBrowserTarget =
        stage.direct_ios_browser_url || stage.direct_web_url || '';
      var tiktokAndroidBrowserTarget =
        stage.direct_android_browser_url || tiktokBrowserTarget;
      var tiktokTarget = isTikTokPopup20s
        ? (
            isIOS
              ? (
                  isInApp
                    ? (stage.direct_ios_fb_url || tiktokBrowserTarget)
                    : tiktokBrowserTarget
                )
              : isAndroid
                ? (
                    tiktokAndroidBrowserTarget || stage.direct_android_url || stage.direct_app_url
                  )
                : tiktokBrowserTarget
          )
        : (
            isIOS
              ? (stage.direct_ios_url || stage.direct_app_url || stage.direct_web_url)
              : isAndroid
                ? (stage.direct_android_url || stage.direct_app_url || stage.direct_web_url)
                : stage.direct_web_url
          );
      if (!tiktokTarget) return false;
      openViaAnchor(tiktokTarget);
      if (isInApp) {
        setTimeout(function() {
          var fallbackUrl = tiktokBrowserTarget || stage.direct_web_url;
          if (!document.hidden && fallbackUrl) {
            window.location.replace(fallbackUrl);
          }
        }, 1500);
      }
      return true;
    }

    return false;
  }

  function syncUi(){
    var elapsed = getElapsedMs();
    var pendingIndexes = getPendingStageIndexes(elapsed);
    if (pendingIndexes.length) {
      renderOverlay(pendingIndexes);
      return;
    }
    if (shown && !launching) {
      hideOverlayUi();
    }
    renderCountdown(elapsed);
  }

  function tick(){
    syncUi();
    if (!hasRemainingStages()) {
      if (!shown) {
        stopCountdownLoop();
        cdWrap.style.display = 'none';
      }
      return;
    }
    countdownRaf = requestAnimationFrame(tick);
  }

  function startTimerLoop(){
    stopCountdownLoop();
    countdownRaf = requestAnimationFrame(tick);
  }

  function finalizeLaunchUi(){
    launching = false;
    overlay.classList.remove('launching');
    syncUi();
    if (!countdownRaf && hasRemainingStages()) {
      startTimerLoop();
    }
  }

  function goApp(){
    if(launching || activeStageIndex < 0) return;
    var activeStage = OVERLAY_STAGES[activeStageIndex] || null;
    saveDismissedStage(activeStageIndex);
    launching = true;
    overlay.classList.remove('show');
    overlay.classList.add('launching');
    xBtn.classList.remove('show');
    shown = false;
    activeStageIndex = -1;
    setTimeout(function(){
      if (launching && !document.hidden) {
        finalizeLaunchUi();
      }
    }, 1200);
    if (launchDirectTarget(activeStage)) {
      return;
    }
    resumePlayback();
    window.location.href = (activeStage && activeStage.direct_web_url) || LAUNCH_URL;
  }
  window.goApp=goApp;

  document.getElementById('vbox').addEventListener('click', function(e){
    if(hasRemainingStages() || launching) return;
    if(e.target === overlay || e.target === xBtn) return;
    if(overlay.contains(e.target) || xBtn.contains(e.target)) return;
    if(videoEl && videoEl.tagName === 'VIDEO') return;
  });

  window.addEventListener('focus', function(){
    if(!document.hidden&&launching){
      finalizeLaunchUi();
    }
  });

  document.addEventListener('visibilitychange',function(){
    if(!document.hidden&&launching){
      finalizeLaunchUi();
    }
  });

  syncUi();
  if (hasRemainingStages()) startTimerLoop();
})();
</script>
</body>
</html>`;
}

module.exports = app;
module.exports.__testUtils = {
  buildTikTokAppScheme,
  buildTikTokIosFacebookRedirectUrl,
  buildRegularTikTokLinkInfo,
  detectPlatformDeep,
  canonicalizeShopeeProductUrl,
  buildDirectLaunchConfig,
  buildDirectBridgePage,
  buildOgPage,
  buildOverlayLaunchConfig,
  applyArticleFunnelStageDirectOverrides,
  buildArticleFunnelPopup20sDirectBridgeInfo,
  normalizeTikTokLabIosVtUrl,
  applyUserTikTokIosLabVtPreset,
  normalizeUserLabSharedSettings,
  resolveTikTokIosInAppTargets,
  buildArticleFunnelPopup20sTikTokBridgePage,
  decorateArticleFunnelStagesForClient,
  buildArticleFunnelPreviewPage,
  createArticleFunnelPreviewLinkToken,
  resolveArticleFunnelPreviewToken,
  buildArticleFunnelPopupTestUrl,
  isArticleFunnelPopupTestRequestAllowed,
  normalizeArticleFunnelPreviewConfig,
  normalizeArticleFunnelVideoEmbedUrl,
  normalizeArticleFunnelStageKey,
  resolveArticleFunnelConfig,
  shouldUseArticleFunnelInlineLaunch,
  extractArticleFunnelImportPayload,
  fetchArticleFunnelImportPayload,
  buildAdminTikTokSourceOverrideUpdate,
  findArticleFunnelPublishConflict,
  shouldBlockArticleFunnelDesktopRequest,
  sendArticleFunnelDesktopNotFound,
  recordArticleFunnelStageClick,
  shouldAssignGuestSession,
  clearShopeeShortUrlCache,
  resolveShopeeShortUrl,
  canPurchaseBillingPlan,
  getEffectiveUserPlan,
  extractClickGeo,
  buildStatsAnalyticsWithRecentBuckets,
  resolveFacebookPublishedPostId,
  getFacebookPublishParameters,
  getFacebookAttachedMediaParameters,
  normalizeFacebookAccessTasks,
  isValidFacebookInviteEmail,
  buildFacebookPublisherR2ObjectKey,
  isFacebookPublisherR2KeyForUser,
  isFacebookPublicFeedPost,
  extractFacebookPostMediaViews,
  buildFacebookScheduledCommentRows,
  hasFacebookCommentWithText,
};
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () =>
    console.log(`🚀 http://localhost:${PORT}  admin: ${ADMIN_EMAIL}`),
  );
}
