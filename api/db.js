const { createClient } = require('@supabase/supabase-js');
const rawTimeZoneOffset = Number(process.env.APP_TIME_ZONE_OFFSET_MINUTES);
const APP_TIME_ZONE_OFFSET_MINUTES = Number.isFinite(rawTimeZoneOffset) ? rawTimeZoneOffset : 420;
const CLICK_DEDUP_WINDOW_MS = 5 * 60 * 1000;
const ANALYTICS_TIME_ZONE = (process.env.APP_TIME_ZONE || 'Asia/Ho_Chi_Minh').trim();
const regionNamesVi =
  typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['vi'], { type: 'region' })
    : null;
const regionNamesEn =
  typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;
const PLATFORM_ANALYTICS_META = {
  video: {
    key: 'video',
    label: 'Video Overlay',
    color: '#f59e0b',
  },
  shopee: {
    key: 'shopee',
    label: 'Shopee',
    color: '#ee4d2d',
  },
  tiktok: {
    key: 'tiktok',
    label: 'TikTok',
    color: '#69c9d0',
  },
  generic: {
    key: 'generic',
    label: 'Khác',
    color: '#6366f1',
  },
};

let _client = null;

function getDayWindowUtc(date = new Date(), offsetMinutes = APP_TIME_ZONE_OFFSET_MINUTES) {
  const shifted = new Date(date.getTime() + offsetMinutes * 60 * 1000);
  const startUtcMs = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    0, 0, 0, 0,
  ) - offsetMinutes * 60 * 1000;
  const endUtcMs = startUtcMs + 24 * 60 * 60 * 1000 - 1;
  return {
    start: new Date(startUtcMs).toISOString(),
    end: new Date(endUtcMs).toISOString(),
  };
}

function getRollingWindowStartUtc(
  days = 7,
  date = new Date(),
  offsetMinutes = APP_TIME_ZONE_OFFSET_MINUTES,
) {
  const normalizedDays = Math.max(Number(days) || 0, 1);
  const shifted = new Date(date.getTime() + offsetMinutes * 60 * 1000);
  const todayStartUtcMs = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    0, 0, 0, 0,
  ) - offsetMinutes * 60 * 1000;
  const startUtcMs =
    todayStartUtcMs - (normalizedDays - 1) * 24 * 60 * 60 * 1000;
  return new Date(startUtcMs).toISOString();
}

function normalizeClickAnalyticsOptions(input, fallbackLimit = 5000) {
  if (typeof input === 'number') {
    return {
      limit: Math.max(Number(input) || 0, 0) || fallbackLimit,
      days: 0,
      unlimited: false,
    };
  }
  if (input && typeof input === 'object') {
    const unlimited = Boolean(input.unlimited);
    return {
      limit: unlimited ? null : Math.max(Number(input.limit) || 0, 0) || fallbackLimit,
      days: Math.max(Number(input.days) || 0, 0),
      unlimited,
    };
  }
  return {
    limit: fallbackLimit,
    days: 0,
    unlimited: false,
  };
}

function getAnalyticsDayKey(
  value = new Date(),
  offsetMinutes = APP_TIME_ZONE_OFFSET_MINUTES,
) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const shifted = new Date(date.getTime() + offsetMinutes * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const RECENT_LINKS_STATS_SELECT =
  'id,original_url,link_type,clicks,created_at,short_code,alias,domain_hostname,is_pinned';
const USER_AUTH_SELECT = [
  'id',
  'email',
  'password',
  'name',
  'phone',
  'avatar_url',
  'affiliate_shopee_url',
  'affiliate_tiktok_url',
  'affiliate_tiktok_ios_lab_vt_url',
  'lab_shared_settings_json',
  'can_use_lab',
  'can_use_facebook_publisher',
  'plan',
  'plan_started_at',
  'plan_expires_at',
  'role',
  'two_factor_enabled',
  'two_factor_secret',
  'two_factor_pending_secret',
  'two_factor_enabled_at',
  'session_revoked_after',
  'created_at',
].join(',');
const USER_AUTH_LEGACY_SELECT = USER_AUTH_SELECT.split(',')
  .filter((column) => !['plan_started_at', 'plan_expires_at', 'can_use_facebook_publisher'].includes(column))
  .join(',');
const LINK_DETAIL_SELECT = [
  'id',
  'short_code',
  'original_url',
  'admin_tiktok_source_original_url',
  'alias',
  'link_type',
  'og_title',
  'og_desc',
  'og_image',
  'video_url',
  'video_overlay_text',
  'domain_hostname',
  'workspace_id',
  'template_id',
  'created_from_template',
  'user_id',
  'guest_session_id',
  'created_at',
  'clicks',
].join(',');

function normalizeUserDeletionIds(values) {
  const source = Array.isArray(values) ? values : [values];
  return [
    ...new Set(
      source
        .map((value) => {
          if (typeof value === 'number') {
            return Number.isSafeInteger(value) && value > 0 ? value : null;
          }
          if (typeof value !== 'string') return null;
          const trimmed = value.trim();
          if (!/^[1-9]\d*$/.test(trimmed)) return null;
          const id = Number(trimmed);
          return Number.isSafeInteger(id) ? id : null;
        })
        .filter((id) => id !== null),
    ),
  ];
}

function getClient() {
  if (_client) return _client;
  const url = process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) throw new Error('SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY chưa được set');
  _client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  console.log('[db] Supabase connected:', url.substring(0, 40));
  return _client;
}

// ── Helper: ném lỗi nếu Supabase trả error ──────────────────────────────────
function check(error, context='') {
  if (!error) return;
  // Unique violation
  if (error.code === '23505') {
    if (context === 'user') throw new Error('EMAIL_EXISTS');
    if (context === 'payment_request') throw new Error('PAYMENT_REQUEST_ACTIVE_EXISTS');
    throw new Error('SHORT_CODE_EXISTS');
  }
  throw new Error(error.message || JSON.stringify(error));
}

function isMissingRelationError(error, relationName) {
  return Boolean(
    error &&
      new RegExp(`${relationName}|relation .*${relationName}|schema cache`, 'i').test(
        error.message || '',
      ),
  );
}

function isMissingColumnError(error, columnName) {
  const normalizedColumn = String(columnName || '').trim();
  if (!error || !normalizedColumn) return false;
  const escapedColumn = normalizedColumn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const message = String(error.message || '');
  const mentionsColumn = new RegExp(`\\b${escapedColumn}\\b`, 'i').test(message);
  return Boolean(
    mentionsColumn &&
      (error.code === '42703' ||
        error.code === 'PGRST204' ||
        /column|does not exist|schema cache/i.test(message)),
  );
}

function isMissingAnyColumnError(error, columnNames = []) {
  return Array.isArray(columnNames)
    ? columnNames.some((columnName) => isMissingColumnError(error, columnName))
    : false;
}

function isMissingRecordLinkClickRpc(error) {
  return Boolean(
    error &&
      (error.code === 'PGRST202' ||
        /record_link_click.*(?:does not exist|could not find)|function.*record_link_click/i.test(
          error.message || '',
        )),
  );
}

function normalizeLegacyAdminUserRow(row = {}) {
  return {
    ...row,
    phone: row.phone || null,
    avatar_url: row.avatar_url || null,
    can_use_lab: !!row.can_use_lab,
    can_use_facebook_publisher: !!row.can_use_facebook_publisher,
    updated_at: row.updated_at || row.created_at || null,
  };
}

async function fetchPaginatedRows(fetchPage, limit = 1000, pageSize = 1000) {
  const unlimited = limit == null;
  const safeLimit = unlimited ? 0 : Math.max(Number(limit) || 0, 0);
  if (!unlimited && !safeLimit) return { data: [], error: null };

  const safePageSize = unlimited
    ? Math.max(1, Math.min(Number(pageSize) || 1000, 1000))
    : Math.max(
        1,
        Math.min(Number(pageSize) || 1000, safeLimit, 1000),
      );
  const rows = [];
  let from = 0;

  while (unlimited || rows.length < safeLimit) {
    const remaining = unlimited ? safePageSize : safeLimit - rows.length;
    const currentPageSize = Math.min(safePageSize, remaining);
    const result = await fetchPage(from, from + currentPageSize - 1);
    if (result?.error) {
      return { data: rows, error: result.error };
    }
    const pageRows = Array.isArray(result?.data) ? result.data : [];

    rows.push(...pageRows);
    if (pageRows.length < currentPageSize) break;
    from += currentPageSize;
  }

  return { data: rows, error: null };
}

const UNIQUE_CLICK_WINDOW_MS = 30 * 60 * 1000;

function getArticleFunnelAnalyticsVisitorKey(row = {}) {
  const funnelKey =
    Number(row?.article_funnel_id || 0) ||
    String(row?.route_slug || '').trim() ||
    'no-funnel';
  const stageKey = String(row?.stage_key || '').trim() || '3s';
  const ip = String(row?.ip || '').trim() || 'no-ip';
  const ua = String(row?.user_agent || '').trim() || 'no-ua';
  return `${funnelKey}:${stageKey}:${ip}:${ua}`;
}

function buildArticleFunnelClickStats(rows = [], now = new Date()) {
  const todayKey = getAnalyticsDayKey(now);
  const orderedRows = (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.clicked_at)
    .slice()
    .sort(
      (a, b) =>
        Date.parse(a?.clicked_at || '') - Date.parse(b?.clicked_at || ''),
    );
  const lastSeenByVisitor = new Map();
  let totalClicks = 0;
  let uniqueClicks = 0;
  let clicksToday = 0;
  let uniqueClicksToday = 0;

  for (const row of orderedRows) {
    const clickedAtMs = Date.parse(row?.clicked_at || '');
    if (!Number.isFinite(clickedAtMs)) continue;
    const dayKey = getAnalyticsDayKey(clickedAtMs);
    totalClicks += 1;
    if (dayKey === todayKey) {
      clicksToday += 1;
    }

    const visitorKey = getArticleFunnelAnalyticsVisitorKey(row);
    const lastSeenMs = lastSeenByVisitor.get(visitorKey) || 0;
    const isUnique =
      !lastSeenMs || clickedAtMs - lastSeenMs > UNIQUE_CLICK_WINDOW_MS;
    if (!isUnique) continue;
    lastSeenByVisitor.set(visitorKey, clickedAtMs);
    uniqueClicks += 1;
    if (dayKey === todayKey) {
      uniqueClicksToday += 1;
    }
  }

  return {
    totalClicks,
    uniqueClicks,
    clicksToday,
    uniqueClicksToday,
  };
}

function normalizeAnalyticsCountryCode(input) {
  const value = String(input || '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z]{2}$/.test(value)) return null;
  if (value === 'XX' || value === 'T1') return null;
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

function getAnalyticsPlatformMeta(platformKey) {
  const normalizedKey = String(platformKey || '')
    .trim()
    .toLowerCase();
  return PLATFORM_ANALYTICS_META[normalizedKey] || PLATFORM_ANALYTICS_META.generic;
}

function normalizeRecentBuckets(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => {
      const bucketStartedAt = String(row?.bucket_started_at || '').trim();
      const bucketMs = bucketStartedAt ? Date.parse(bucketStartedAt) : NaN;
      if (!Number.isFinite(bucketMs)) return null;
      return {
        bucket_started_at: new Date(bucketMs).toISOString(),
        clicks: Math.max(Number(row?.clicks) || 0, 0),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.bucket_started_at.localeCompare(b.bucket_started_at));
}

function finalizePlatformDistributionRows(
  rows = [],
  totalClicks = 0,
  { unique = false } = {},
) {
  const merged = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const meta = getAnalyticsPlatformMeta(row?.key);
    const entry = merged.get(meta.key) || {
      key: meta.key,
      label: meta.label,
      color: meta.color,
      clicks: 0,
      unique,
    };
    entry.clicks += Math.max(Number(row?.clicks) || 0, 0);
    if (Object.prototype.hasOwnProperty.call(row || {}, 'clicks_today')) {
      entry.clicks_today =
        Math.max(Number(entry.clicks_today) || 0, 0) +
        Math.max(Number(row?.clicks_today) || 0, 0);
    }
    merged.set(meta.key, entry);
  }
  return [...merged.values()]
    .sort((a, b) => b.clicks - a.clicks)
    .map((platform) => ({
      ...platform,
      percent: totalClicks
        ? Math.round((platform.clicks / totalClicks) * 1000) / 10
        : 0,
    }));
}

function decodeAnalyticsGeoText(input) {
  const value = String(input || '').trim();
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function finalizeGeoCountryRows(rows = [], { detailed = false } = {}) {
  return (Array.isArray(rows) ? rows : []).map((row) => {
    const countryCode = normalizeAnalyticsCountryCode(row?.country_code);
    const countryName =
      decodeAnalyticsGeoText(row?.country_name) ||
      getCountryNameFromCode(countryCode) ||
      'Không rõ';
    const normalized = {
      country_code: countryCode,
      country_name: countryName,
      country_name_en: getCountryEnglishNameFromCode(countryCode),
      clicks: Math.max(Number(row?.clicks) || 0, 0),
    };
    if (!detailed) {
      return normalized;
    }
    return {
      ...normalized,
      city: decodeAnalyticsGeoText(row?.city) || 'Không rõ',
      city_clicks: Math.max(Number(row?.city_clicks) || 0, 0),
    };
  });
}

function finalizeClickAnalyticsSummaryPayload(summary = {}) {
  let payload = {};
  if (typeof summary === 'string') {
    try {
      payload = JSON.parse(summary);
    } catch {
      payload = {};
    }
  } else if (summary && typeof summary === 'object' && !Array.isArray(summary)) {
    payload = summary;
  }
  const totalClicks = Math.max(Number(payload.total_clicks) || 0, 0);
  const uniqueClicks = Math.max(Number(payload.unique_clicks) || 0, 0);
  const rawDistribution = finalizePlatformDistributionRows(
    payload?.platforms?.distribution || [],
    totalClicks,
    { unique: false },
  );
  const rawTodayDistribution = finalizePlatformDistributionRows(
    payload?.platforms?.today_distribution || [],
    totalClicks,
    { unique: false },
  );
  const uniqueDistribution = finalizePlatformDistributionRows(
    payload?.platforms?.unique_distribution || [],
    uniqueClicks,
    { unique: true },
  );
  const uniqueTodayDistribution = finalizePlatformDistributionRows(
    payload?.platforms?.unique_today_distribution || [],
    uniqueClicks,
    { unique: true },
  );

  return {
    includes_funnel_clicks: payload.includes_funnel_clicks === true,
    total_clicks: totalClicks,
    unique_clicks: uniqueClicks,
    timeline: Array.isArray(payload.timeline) ? payload.timeline : [],
    unique_timeline: Array.isArray(payload.unique_timeline)
      ? payload.unique_timeline
      : [],
    recent_buckets: normalizeRecentBuckets(payload.recent_buckets),
    geo: {
      tracked_clicks: Math.max(Number(payload?.geo?.tracked_clicks) || 0, 0),
      unknown_clicks: Math.max(Number(payload?.geo?.unknown_clicks) || 0, 0),
      countries: finalizeGeoCountryRows(payload?.geo?.countries || []),
      top_countries: finalizeGeoCountryRows(payload?.geo?.top_countries || [], {
        detailed: true,
      }),
      unique_tracked_clicks: Math.max(
        Number(payload?.geo?.unique_tracked_clicks) || 0,
        0,
      ),
      unique_unknown_clicks: Math.max(
        Number(payload?.geo?.unique_unknown_clicks) || 0,
        0,
      ),
      unique_countries: finalizeGeoCountryRows(
        payload?.geo?.unique_countries || [],
      ),
      unique_top_countries: finalizeGeoCountryRows(
        payload?.geo?.unique_top_countries || [],
        { detailed: true },
      ),
    },
    platforms: {
      distribution: rawDistribution,
      top_platforms: rawDistribution.slice(0, 8),
      today_distribution: rawTodayDistribution,
      today_top_platforms: rawTodayDistribution.slice(0, 8),
      unique_distribution: uniqueDistribution,
      unique_top_platforms: uniqueDistribution.slice(0, 8),
      unique_today_distribution: uniqueTodayDistribution,
      unique_today_top_platforms: uniqueTodayDistribution.slice(0, 8),
    },
  };
}

function getArticleFunnelClickSelectExpr({
  includeAll = false,
  fieldsMode = 'full',
} = {}) {
  const baseColumnsByMode = {
    full:
      'article_funnel_id,route_slug,stage_key,ip,user_agent,referrer,country_code,country_name,city,clicked_at',
    analytics_min:
      'article_funnel_id,route_slug,stage_key,ip,user_agent,country_code,country_name,city,clicked_at',
    stats_min: 'article_funnel_id,stage_key,ip,user_agent,clicked_at',
  };
  const baseColumns =
    baseColumnsByMode[fieldsMode] || baseColumnsByMode.full;
  return includeAll
    ? baseColumns
    : `${baseColumns},article_funnels!inner(created_by_user_id)`;
}

async function init() {
  const sb = getClient();

  async function countArticleFunnelClicks({
    userId = null,
    includeAll = false,
    start = null,
    end = null,
  } = {}) {
    let query = null;
    if (includeAll) {
      query = sb.from('article_funnel_clicks').select('*', {
        count: 'exact',
        head: true,
      });
    } else if (userId) {
      query = sb
        .from('article_funnel_clicks')
        .select('article_funnels!inner(created_by_user_id)', {
          count: 'exact',
          head: true,
        })
        .eq('article_funnels.created_by_user_id', userId);
    } else {
      return 0;
    }

    if (start) query = query.gte('clicked_at', start);
    if (end) query = query.lt('clicked_at', end);
    const { count, error } = await query;
    if (isMissingRelationError(error, 'article_funnel_clicks')) {
      return 0;
    }
    if (isMissingRelationError(error, 'article_funnels')) {
      return 0;
    }
    check(error, 'article_funnel_click_count');
    return count || 0;
  }

  async function countPublishedArticleFunnels({
    userId = null,
    includeAll = false,
    start = null,
    end = null,
  } = {}) {
    if (!includeAll && !userId) return 0;

    let query = sb
      .from('article_funnels')
      .select('*', { count: 'exact', head: true });
    if (!includeAll) {
      query = query.eq('created_by_user_id', userId);
    }
    if (start) query = query.gte('created_at', start);
    if (end) query = query.lt('created_at', end);

    const { count, error } = await query;
    if (isMissingRelationError(error, 'article_funnels')) {
      return 0;
    }
    check(error, 'article_funnel_count');
    return count || 0;
  }

  async function listArticleFunnelClickRows({
    userId = null,
    includeAll = false,
    days = 0,
    limit = 5000,
    fieldsMode = 'full',
  } = {}) {
    if (!includeAll && !userId) return [];
    const unlimited = limit == null;
    const safeLimit = unlimited ? null : Math.max(Number(limit) || 0, 0);
    if (!unlimited && !safeLimit) return [];
    const sinceIso = days > 0 ? getRollingWindowStartUtc(days) : null;
    const selectExpr = getArticleFunnelClickSelectExpr({
      includeAll,
      fieldsMode,
    });
    const result = await fetchPaginatedRows((from, to) => {
      let query = sb
        .from('article_funnel_clicks')
        .select(selectExpr)
        .order('clicked_at', { ascending: false })
        .range(from, to);
      if (sinceIso) query = query.gte('clicked_at', sinceIso);
      if (!includeAll && userId) {
        query = query.eq('article_funnels.created_by_user_id', userId);
      }
      return query;
    }, safeLimit);
    if (isMissingRelationError(result.error, 'article_funnel_clicks')) {
      return [];
    }
    if (isMissingRelationError(result.error, 'article_funnels')) {
      return [];
    }
    check(result.error, 'article_funnel_click_rows');
    const rows = Array.isArray(result.data) ? result.data : [];
    if (fieldsMode === 'stats_min') {
      return rows;
    }
    const articleFunnelIds = [...new Set(
      rows
        .map((row) => Number(row?.article_funnel_id || 0))
        .filter((articleFunnelId) => Number.isInteger(articleFunnelId) && articleFunnelId > 0),
    )];
    if (!articleFunnelIds.length) {
      return rows;
    }

    const { data: funnelConfigs, error: funnelConfigError } = await sb
      .from('article_funnels')
      .select('id,config_json')
      .in('id', articleFunnelIds);
    if (!isMissingRelationError(funnelConfigError, 'article_funnels')) {
      check(funnelConfigError, 'article_funnel_click_row_configs');
    }
    const configByFunnelId = new Map(
      (Array.isArray(funnelConfigs) ? funnelConfigs : []).map((row) => [
        Number(row?.id || 0),
        row?.config_json && typeof row.config_json === 'object' ? row.config_json : {},
      ]),
    );
    return rows.map((row) => {
      const articleFunnelId = Number(row?.article_funnel_id || 0);
      const existingFunnelPayload =
        row?.article_funnels && typeof row.article_funnels === 'object'
          ? row.article_funnels
          : {};
      return {
        ...row,
        article_funnels: {
          ...existingFunnelPayload,
          config_json: configByFunnelId.get(articleFunnelId) || {},
        },
      };
    });
  }

  // Supabase dùng PostgreSQL – tạo bảng qua SQL Editor hoặc migration
  // Không cần tự CREATE TABLE ở đây vì Supabase có UI migration
  // Xem file supabase/schema.sql để tạo bảng

  return {
    async createFacebookScheduledComments(rows = []) {
      const payload = Array.isArray(rows)
        ? rows
            .map((row) => ({
              user_id: Number(row?.user_id),
              page_id: String(row?.page_id || '').trim(),
              page_name: String(row?.page_name || '').trim() || null,
              post_id: String(row?.post_id || '').trim(),
              comment_text: String(row?.comment_text || '').trim(),
              scheduled_for: String(row?.scheduled_for || '').trim(),
            }))
            .filter(
              (row) =>
                Number.isInteger(row.user_id) &&
                row.user_id > 0 &&
                row.page_id &&
                row.post_id &&
                row.comment_text &&
                row.scheduled_for,
            )
        : [];
      if (!payload.length) return [];
      const { data, error } = await sb
        .from('facebook_scheduled_comments')
        .insert(payload)
        .select();
      if (isMissingRelationError(error, 'facebook_scheduled_comments')) {
        throw new Error(
          'DB schema is missing facebook_scheduled_comments. Run migration 20261214_add_facebook_scheduled_comments.sql.',
        );
      }
      check(error, 'facebook_scheduled_comment');
      return data || [];
    },

    async listDueFacebookScheduledComments(now = new Date().toISOString(), limit = 100) {
      const { data, error } = await sb
        .from('facebook_scheduled_comments')
        .select('*')
        .eq('status', 'pending')
        .lte('scheduled_for', now)
        .order('scheduled_for', { ascending: true })
        .limit(Math.min(Math.max(Number(limit) || 1, 1), 100));
      if (isMissingRelationError(error, 'facebook_scheduled_comments')) return [];
      check(error, 'facebook_scheduled_comments_due');
      return data || [];
    },

    async claimFacebookScheduledComment(id, now = new Date().toISOString()) {
      const safeId = Number(id);
      if (!Number.isInteger(safeId) || safeId <= 0) return null;
      const { data: current, error: readError } = await sb
        .from('facebook_scheduled_comments')
        .select('id,attempts,status')
        .eq('id', safeId)
        .eq('status', 'pending')
        .maybeSingle();
      check(readError, 'facebook_scheduled_comment_claim_read');
      if (!current) return null;
      const { data, error } = await sb
        .from('facebook_scheduled_comments')
        .update({
          status: 'processing',
          attempts: Number(current.attempts || 0) + 1,
          processing_started_at: now,
        })
        .eq('id', safeId)
        .eq('status', 'pending')
        .select()
        .maybeSingle();
      check(error, 'facebook_scheduled_comment_claim');
      return data || null;
    },

    async listFacebookScheduledCommentsForUser(userId, limit = 100) {
      const safeUserId = Number(userId);
      if (!Number.isInteger(safeUserId) || safeUserId <= 0) return [];
      const { data, error } = await sb
        .from('facebook_scheduled_comments')
        .select('id,page_id,page_name,post_id,comment_text,scheduled_for,status,attempts,last_error,posted_comment_id,created_at,processing_started_at,posted_at')
        .eq('user_id', safeUserId)
        .order('scheduled_for', { ascending: true })
        .limit(Math.min(Math.max(Number(limit) || 1, 1), 200));
      if (isMissingRelationError(error, 'facebook_scheduled_comments')) return [];
      check(error, 'facebook_scheduled_comments_user');
      return data || [];
    },

    async retryFacebookScheduledComment(id, userId) {
      const safeId = Number(id);
      const safeUserId = Number(userId);
      if (!Number.isInteger(safeId) || safeId <= 0 || !Number.isInteger(safeUserId) || safeUserId <= 0) return null;
      const { data, error } = await sb
        .from('facebook_scheduled_comments')
        .update({
          status: 'pending',
          attempts: 0,
          last_error: null,
          processing_started_at: null,
          posted_comment_id: null,
          posted_at: null,
        })
        .eq('id', safeId)
        .eq('user_id', safeUserId)
        .in('status', ['failed', 'processing'])
        .select()
        .maybeSingle();
      check(error, 'facebook_scheduled_comment_retry');
      return data || null;
    },

    async updateFacebookScheduledComment(id, fields = {}) {
      const safeId = Number(id);
      if (!Number.isInteger(safeId) || safeId <= 0) return null;
      const allowed = [
        'status',
        'last_error',
        'posted_comment_id',
        'posted_at',
        'processing_started_at',
      ];
      const updates = {};
      for (const key of allowed) {
        if (Object.prototype.hasOwnProperty.call(fields, key)) {
          updates[key] = fields[key] ?? null;
        }
      }
      if (!Object.keys(updates).length) return null;
      const { data, error } = await sb
        .from('facebook_scheduled_comments')
        .update(updates)
        .eq('id', safeId)
        .select()
        .maybeSingle();
      check(error, 'facebook_scheduled_comment_update');
      return data || null;
    },

    // ── Users ──────────────────────────────────────────────────────────
    async createUser(email, hashedPwd, name, role = 'user') {
      const { data, error } = await sb
        .from('users')
        .insert({ email, password: hashedPwd, name: name || null, role })
        .select()
        .single();
      check(error, 'user');
      return data;
    },

    async getUserByEmail(email) {
      let { data, error } = await sb
        .from('users')
        .select(USER_AUTH_SELECT)
        .eq('email', email)
        .maybeSingle();
      if (isMissingAnyColumnError(error, ['plan_started_at', 'plan_expires_at', 'can_use_facebook_publisher'])) {
        ({ data, error } = await sb
          .from('users')
          .select(USER_AUTH_LEGACY_SELECT)
          .eq('email', email)
          .maybeSingle());
      }
      check(error, 'user_auth');
      return data;
    },

    async getUserById(id) {
      let { data, error } = await sb
        .from('users')
        .select(USER_AUTH_SELECT)
        .eq('id', id)
        .maybeSingle();
      if (isMissingAnyColumnError(error, ['plan_started_at', 'plan_expires_at', 'can_use_facebook_publisher'])) {
        ({ data, error } = await sb
          .from('users')
          .select(USER_AUTH_LEGACY_SELECT)
          .eq('id', id)
          .maybeSingle());
      }
      check(error, 'user_auth');
      return data;
    },

    async createPasswordResetToken({ userId, tokenHash, expiresAt }) {
      const { data, error } = await sb.rpc('create_password_reset_token', {
        p_user_id: userId,
        p_token_hash: tokenHash,
        p_expires_at: expiresAt,
      });
      check(error, 'password_reset_token');
      return data === true;
    },

    async consumePasswordResetToken({ tokenHash, passwordHash }) {
      const { data, error } = await sb.rpc('consume_password_reset_token', {
        p_token_hash: tokenHash,
        p_password_hash: passwordHash,
      });
      check(error, 'password_reset_token');
      return data === true;
    },

    async changeUserPassword(userId, passwordHash, revokedAt = new Date().toISOString()) {
      const { error: resetTokenError } = await sb
        .from('password_reset_tokens')
        .delete()
        .eq('user_id', userId);
      check(resetTokenError, 'password_reset_token');

      const { error } = await sb
        .from('users')
        .update({ password: passwordHash, session_revoked_after: revokedAt })
        .eq('id', userId);
      check(error, 'user_password');
    },

    async updateUserPlan(userId, plan) {
      const updates = { plan };
      if (plan === 'free' || plan === 'admin') {
        updates.plan_started_at = null;
        updates.plan_expires_at = null;
      }
      let { error } = await sb.from('users').update(updates).eq('id', userId);
      if (isMissingAnyColumnError(error, ['plan_started_at', 'plan_expires_at'])) {
        ({ error } = await sb.from('users').update({ plan }).eq('id', userId));
      }
      check(error);
    },

    async updateUserRole(userId, role) {
      const { error } = await sb.from('users').update({ role }).eq('id', userId);
      check(error);
    },

    async expireUserPlanIfDue(userId) {
      const now = new Date().toISOString();
      const { error } = await sb
        .from('users')
        .update({ plan: 'free', plan_started_at: null, plan_expires_at: null })
        .eq('id', userId)
        .in('plan', ['pro', 'business'])
        .not('plan_expires_at', 'is', null)
        .lte('plan_expires_at', now);
      check(error, 'user_plan_expiry');
    },

    async updateUserLabAccess(userId, canUseLab) {
      const { error } = await sb
        .from('users')
        .update({ can_use_lab: !!canUseLab })
        .eq('id', userId);
      if (isMissingColumnError(error, 'can_use_lab')) {
        throw new Error(
          'DB schema chưa cập nhật cột can_use_lab. Hãy chạy migration 20260716_add_user_lab_access.sql',
        );
      }
      check(error);
    },

    async updateUserFacebookPublisherAccess(userId, canUseFacebookPublisher) {
      const { error } = await sb
        .from('users')
        .update({ can_use_facebook_publisher: !!canUseFacebookPublisher })
        .eq('id', userId);
      if (isMissingColumnError(error, 'can_use_facebook_publisher')) {
        throw new Error(
          'DB schema is missing can_use_facebook_publisher. Run migration 20261213_add_facebook_publisher_access.sql.',
        );
      }
      check(error);
    },

    async updateUserName(userId, name) {
      const { error } = await sb.from('users').update({ name: name || null }).eq('id', userId);
      check(error);
    },

    async updateUserProfile(userId, profile = {}) {
      const payload = {};
      if (Object.prototype.hasOwnProperty.call(profile, 'name')) {
        payload.name = profile.name || null;
      }
      if (Object.prototype.hasOwnProperty.call(profile, 'phone')) {
        payload.phone = profile.phone || null;
      }
      if (Object.prototype.hasOwnProperty.call(profile, 'avatar_url')) {
        payload.avatar_url = profile.avatar_url || null;
      }
      if (Object.prototype.hasOwnProperty.call(profile, 'affiliate_shopee_url')) {
        payload.affiliate_shopee_url = profile.affiliate_shopee_url || null;
      }
      if (Object.prototype.hasOwnProperty.call(profile, 'affiliate_tiktok_url')) {
        payload.affiliate_tiktok_url = profile.affiliate_tiktok_url || null;
      }
      if (Object.prototype.hasOwnProperty.call(profile, 'affiliate_tiktok_ios_lab_vt_url')) {
        payload.affiliate_tiktok_ios_lab_vt_url =
          profile.affiliate_tiktok_ios_lab_vt_url || null;
      }
      if (Object.prototype.hasOwnProperty.call(profile, 'lab_shared_settings_json')) {
        payload.lab_shared_settings_json =
          profile.lab_shared_settings_json &&
          typeof profile.lab_shared_settings_json === 'object' &&
          !Array.isArray(profile.lab_shared_settings_json)
            ? profile.lab_shared_settings_json
            : {};
      }
      if (!Object.keys(payload).length) return;
      const { error } = await sb.from('users').update(payload).eq('id', userId);
      if (isMissingColumnError(error, 'lab_shared_settings_json')) {
        throw new Error(
          'DB schema chưa cập nhật cột lab_shared_settings_json. Hãy chạy migration 20260718_add_user_lab_shared_settings.sql',
        );
      }
      if (isMissingColumnError(error, 'affiliate_tiktok_ios_lab_vt_url')) {
        throw new Error(
          'DB schema chưa cập nhật cột affiliate_tiktok_ios_lab_vt_url. Hãy chạy migration 20261126_add_tiktok_ios_lab_vt_affiliate.sql',
        );
      }
      check(error);
    },

    async revokeUserSessions(userId, revokedAt = new Date().toISOString()) {
      const { error } = await sb
        .from('users')
        .update({ session_revoked_after: revokedAt })
        .eq('id', userId);
      check(error);
    },

    async updateUserTwoFactor(userId, state = {}) {
      const payload = {};
      if (Object.prototype.hasOwnProperty.call(state, 'two_factor_enabled')) {
        payload.two_factor_enabled = !!state.two_factor_enabled;
      }
      if (Object.prototype.hasOwnProperty.call(state, 'two_factor_secret')) {
        payload.two_factor_secret = state.two_factor_secret || null;
      }
      if (Object.prototype.hasOwnProperty.call(state, 'two_factor_pending_secret')) {
        payload.two_factor_pending_secret = state.two_factor_pending_secret || null;
      }
      if (Object.prototype.hasOwnProperty.call(state, 'two_factor_enabled_at')) {
        payload.two_factor_enabled_at = state.two_factor_enabled_at || null;
      }
      if (!Object.keys(payload).length) return;
      const { error } = await sb.from('users').update(payload).eq('id', userId);
      check(error);
    },

    async deleteUser(userId) {
      const [id] = normalizeUserDeletionIds([userId]);
      if (!id) return 0;
      const { data, error } = await sb.rpc('delete_users_with_owned_workspaces', {
        p_user_ids: [id],
      });
      check(error);
      return Number(data) || 0;
    },

    async deleteUsers(userIds) {
      const ids = normalizeUserDeletionIds(userIds);
      if (!ids.length) return 0;
      const { data, error } = await sb.rpc('delete_users_with_owned_workspaces', {
        p_user_ids: ids,
      });
      check(error);
      return Number(data) || 0;
    },

    async getBioProfileByUserId(userId) {
      const { data } = await sb
        .from('bio_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      return data;
    },

    async getBioProfileBySlug(slug) {
      if (!slug) return null;
      const { data } = await sb
        .from('bio_profiles')
        .select('*')
        .eq('slug', slug)
        .maybeSingle();
      return data;
    },

    async upsertBioProfile(userId, profile) {
      const payload = {
        user_id: userId,
        slug: profile.slug,
        title: profile.title || null,
        subtitle: profile.subtitle || null,
        avatar: profile.avatar || null,
        accent: profile.accent || '#3b82f6',
        link_count: Number(profile.link_count || 5),
        link_source: profile.link_source || 'recent',
        is_published: profile.is_published !== false,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await sb
        .from('bio_profiles')
        .upsert(payload, { onConflict: 'user_id' })
        .select()
        .single();
      check(error, 'bio');
      return data;
    },

    async getAllUsers() {
      const requiredColumns = ['id', 'email', 'name', 'plan', 'role', 'created_at'];
      const activeOptionalColumns = [
        'phone',
        'avatar_url',
        'can_use_lab',
        'can_use_facebook_publisher',
        'plan_started_at',
        'plan_expires_at',
        'updated_at',
      ];
      const omittedColumns = [];

      while (true) {
        const selectedColumns = [...requiredColumns, ...activeOptionalColumns].join(',');
        const { data, error } = await sb
          .from('users')
          .select(selectedColumns)
          .order('created_at', { ascending: false });

        if (!error) {
          if (omittedColumns.length) {
            console.warn(
              `[db] users table is missing optional admin columns (${omittedColumns.join(
                ', ',
              )}); using reduced user list until local migrations are updated.`,
            );
          }
          return Array.isArray(data)
            ? data.map((row) => normalizeLegacyAdminUserRow(row))
            : [];
        }

        const missingColumn = activeOptionalColumns.find((columnName) =>
          isMissingColumnError(error, columnName),
        );
        if (!missingColumn) {
          check(error);
        }

        omittedColumns.push(missingColumn);
        const columnIndex = activeOptionalColumns.indexOf(missingColumn);
        if (columnIndex >= 0) {
          activeOptionalColumns.splice(columnIndex, 1);
        }

        if (!activeOptionalColumns.length && isMissingAnyColumnError(error, ['can_use_lab'])) {
          console.warn(
            '[db] users.can_use_lab is missing locally; lab access toggles will appear off until migrations are updated.',
          );
        }
      }
    },

    async createPaymentRequest(payload) {
      const { data, error } = await sb
        .from('payment_requests')
        .insert(payload)
        .select('*')
        .single();
      check(error, 'payment_request');
      return data;
    },

    async updatePaymentRequest(requestId, patch = {}) {
      const { data, error } = await sb
        .from('payment_requests')
        .update(patch)
        .eq('id', requestId)
        .select('*')
        .single();
      check(error, 'payment_request_update');
      return data;
    },

    async getPaymentRequestById(requestId) {
      const paymentRequestColumns = [
        'id',
        'user_id',
        'plan',
        'amount',
        'currency',
        'period_months',
        'status',
        'reference_code',
        'transfer_note',
        'payer_note',
        'admin_note',
        'submitted_at',
        'reviewed_at',
        'reviewed_by',
        'created_at',
      ].join(',');
      const { data, error } = await sb
        .from('payment_requests')
        .select(paymentRequestColumns)
        .eq('id', requestId)
        .maybeSingle();
      check(error, 'payment_request_get');
      return data;
    },

    async listPaymentRequestsByUser(userId, limit = 20) {
      const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
      const paymentRequestColumns = [
        'id',
        'user_id',
        'plan',
        'amount',
        'currency',
        'period_months',
        'status',
        'reference_code',
        'transfer_note',
        'payer_note',
        'admin_note',
        'submitted_at',
        'reviewed_at',
        'reviewed_by',
        'created_at',
      ].join(',');
      const { data, error } = await sb
        .from('payment_requests')
        .select(paymentRequestColumns)
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(safeLimit);
      check(error, 'payment_request_user_list');
      return data || [];
    },

    async getLatestActivePaymentRequestByUser(userId) {
      const paymentRequestColumns = [
        'id',
        'user_id',
        'plan',
        'amount',
        'currency',
        'period_months',
        'status',
        'reference_code',
        'transfer_note',
        'payer_note',
        'admin_note',
        'submitted_at',
        'reviewed_at',
        'reviewed_by',
        'created_at',
      ].join(',');
      const { data, error } = await sb
        .from('payment_requests')
        .select(paymentRequestColumns)
        .eq('user_id', userId)
        .in('status', ['awaiting_payment', 'submitted'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      check(error, 'payment_request_active_latest');
      return data || null;
    },

    async listPaymentRequests(limit = 200) {
      const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 500);
      const paymentRequestColumns = [
        'id',
        'user_id',
        'user_email',
        'user_name',
        'plan',
        'amount',
        'currency',
        'period_months',
        'status',
        'reference_code',
        'transfer_note',
        'payer_note',
        'admin_note',
        'submitted_at',
        'reviewed_at',
        'reviewed_by',
        'created_at',
      ].join(',');
      const { data, error } = await sb
        .from('payment_requests')
        .select(paymentRequestColumns)
        .order('created_at', { ascending: false })
        .limit(safeLimit);
      check(error, 'payment_request_list');
      return data || [];
    },

    async reviewPaymentRequest({ requestId, adminUserId, action, adminNote = null }) {
      const { data, error } = await sb.rpc('review_payment_request', {
        p_request_id: requestId,
        p_admin_user_id: adminUserId,
        p_action: action,
        p_admin_note: adminNote,
      });
      check(error, 'payment_review');
      return Array.isArray(data) ? data[0] || null : data;
    },

    async getWorkspaceByOwnerUserId(ownerUserId) {
      if (!ownerUserId) return null;
      const { data, error } = await sb
        .from('workspaces')
        .select('*')
        .eq('owner_user_id', ownerUserId)
        .maybeSingle();
      check(error, 'workspace_owner');
      return data;
    },

    async getWorkspaceById(workspaceId) {
      if (!workspaceId) return null;
      const { data, error } = await sb
        .from('workspaces')
        .select('*')
        .eq('id', workspaceId)
        .maybeSingle();
      check(error, 'workspace_id');
      return data;
    },

    async createWorkspace(ownerUserId, name) {
      const payload = {
        owner_user_id: ownerUserId,
        name: name || 'Workspace',
      };
      const { data, error } = await sb
        .from('workspaces')
        .insert(payload)
        .select('*')
        .single();
      check(error, 'workspace_create');
      return data;
    },

    async updateWorkspace(workspaceId, fields = {}) {
      const updates = {};
      if (Object.prototype.hasOwnProperty.call(fields, 'name')) {
        updates.name = fields.name || 'Workspace';
      }
      if (!Object.keys(updates).length) return null;
      updates.updated_at = new Date().toISOString();
      const { data, error } = await sb
        .from('workspaces')
        .update(updates)
        .eq('id', workspaceId)
        .select('*')
        .single();
      check(error, 'workspace_update');
      return data;
    },

    async listWorkspaceMembershipsForIdentity(userId, email) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      let query = sb
        .from('workspace_members')
        .select('*, workspaces(*)')
        .order('created_at', { ascending: true });
      if (userId && normalizedEmail) {
        query = query.or(`user_id.eq.${userId},email.eq.${normalizedEmail}`);
      } else if (userId) {
        query = query.eq('user_id', userId);
      } else if (normalizedEmail) {
        query = query.eq('email', normalizedEmail);
      } else {
        return [];
      }
      const { data, error } = await query;
      check(error, 'workspace_memberships_identity');
      return data || [];
    },

    async getWorkspaceMemberById(memberId) {
      if (!memberId) return null;
      const { data, error } = await sb
        .from('workspace_members')
        .select('*')
        .eq('id', memberId)
        .maybeSingle();
      check(error, 'workspace_member_id');
      return data;
    },

    async getWorkspaceMemberByWorkspaceAndEmail(workspaceId, email) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      if (!workspaceId || !normalizedEmail) return null;
      const { data, error } = await sb
        .from('workspace_members')
        .select('*')
        .eq('workspace_id', workspaceId)
        .eq('email', normalizedEmail)
        .maybeSingle();
      check(error, 'workspace_member_email');
      return data;
    },

    async listWorkspaceMembers(workspaceId) {
      if (!workspaceId) return [];
      const { data, error } = await sb
        .from('workspace_members')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: true });
      check(error, 'workspace_member_list');
      return data || [];
    },

    async upsertWorkspaceMember(workspaceId, payload = {}) {
      const insertPayload = {
        workspace_id: workspaceId,
        user_id: payload.user_id || null,
        email: String(payload.email || '').trim().toLowerCase(),
        display_name: payload.display_name || null,
        role: payload.role || 'editor',
        status: payload.status || 'pending',
        invited_by: payload.invited_by || null,
        joined_at: payload.joined_at || null,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await sb
        .from('workspace_members')
        .upsert(insertPayload, { onConflict: 'workspace_id,email' })
        .select('*')
        .single();
      check(error, 'workspace_member_upsert');
      return data;
    },

    async updateWorkspaceMember(memberId, fields = {}) {
      const updates = {};
      const allowed = ['user_id', 'display_name', 'role', 'status', 'joined_at'];
      for (const [key, value] of Object.entries(fields)) {
        if (allowed.includes(key)) {
          updates[key] = value ?? null;
        }
      }
      if (!Object.keys(updates).length) return null;
      updates.updated_at = new Date().toISOString();
      const { data, error } = await sb
        .from('workspace_members')
        .update(updates)
        .eq('id', memberId)
        .select('*')
        .single();
      check(error, 'workspace_member_update');
      return data;
    },

    async deleteWorkspaceMember(memberId) {
      const { error } = await sb
        .from('workspace_members')
        .delete()
        .eq('id', memberId);
      check(error, 'workspace_member_delete');
    },

    async listWorkspaceTemplates(workspaceId) {
      if (!workspaceId) return [];
      const { data, error } = await sb
        .from('workspace_link_templates')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false });
      check(error, 'workspace_template_list');
      return data || [];
    },

    async getWorkspaceTemplateById(templateId) {
      if (!templateId) return null;
      const { data, error } = await sb
        .from('workspace_link_templates')
        .select('*')
        .eq('id', templateId)
        .maybeSingle();
      check(error, 'workspace_template_id');
      return data;
    },

    async createWorkspaceTemplate(payload = {}) {
      const insertPayload = {
        workspace_id: payload.workspace_id,
        created_by_user_id: payload.created_by_user_id || null,
        source_link_id: payload.source_link_id || null,
        media_link_id: payload.media_link_id || null,
        source_link_ids_json: Array.isArray(payload.source_link_ids_json)
          ? payload.source_link_ids_json
          : [],
        name: payload.name || 'Template',
        og_title: payload.og_title || null,
        og_desc: payload.og_desc || null,
        og_image: payload.og_image || null,
        link_type: payload.link_type || 'direct',
        video_url: payload.video_url || null,
        video_overlay_text: payload.video_overlay_text || null,
        domain_hostname: payload.domain_hostname || null,
      };
      const { data, error } = await sb
        .from('workspace_link_templates')
        .insert(insertPayload)
        .select('*')
        .single();
      check(error, 'workspace_template_create');
      return data;
    },

    async updateWorkspaceTemplate(templateId, payload = {}) {
      if (!templateId) return null;
      const updatePayload = {};
      if (Object.prototype.hasOwnProperty.call(payload, 'source_link_id')) {
        updatePayload.source_link_id = payload.source_link_id || null;
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'media_link_id')) {
        updatePayload.media_link_id = payload.media_link_id || null;
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'source_link_ids_json')) {
        updatePayload.source_link_ids_json = Array.isArray(payload.source_link_ids_json)
          ? payload.source_link_ids_json
          : [];
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'name')) {
        updatePayload.name = payload.name || 'Template';
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'og_title')) {
        updatePayload.og_title = payload.og_title || null;
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'og_desc')) {
        updatePayload.og_desc = payload.og_desc || null;
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'og_image')) {
        updatePayload.og_image = payload.og_image || null;
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'link_type')) {
        updatePayload.link_type = payload.link_type || 'direct';
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'video_url')) {
        updatePayload.video_url = payload.video_url || null;
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'video_overlay_text')) {
        updatePayload.video_overlay_text = payload.video_overlay_text || null;
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'domain_hostname')) {
        updatePayload.domain_hostname = payload.domain_hostname || null;
      }
      const { data, error } = await sb
        .from('workspace_link_templates')
        .update(updatePayload)
        .eq('id', templateId)
        .select('*')
        .single();
      check(error, 'workspace_template_update');
      return data;
    },

    async deleteWorkspaceTemplate(templateId) {
      if (!templateId) return false;
      const { error } = await sb
        .from('workspace_link_templates')
        .delete()
        .eq('id', templateId);
      check(error, 'workspace_template_delete');
      return true;
    },

    async upsertArticleFunnel(payload = {}) {
      const routeSlug = String(payload.route_slug || '').trim();
      if (!routeSlug) {
        throw new Error('ARTICLE_FUNNEL_ROUTE_SLUG_REQUIRED');
      }
      const insertPayload = {
        route_slug: routeSlug,
        domain_hostname: payload.domain_hostname || null,
        title: payload.title || null,
        config_json:
          payload.config_json && typeof payload.config_json === 'object'
            ? payload.config_json
            : {},
        created_by_user_id: payload.created_by_user_id || null,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await sb
        .from('article_funnels')
        .upsert(insertPayload, { onConflict: 'route_slug' })
        .select('*')
        .single();
      check(error, 'article_funnel_upsert');
      return data;
    },

    async getArticleFunnelBySlug(routeSlug) {
      const normalizedSlug = String(routeSlug || '').trim();
      if (!normalizedSlug) return null;
      const { data, error } = await sb
        .from('article_funnels')
        .select('*')
        .eq('route_slug', normalizedSlug)
        .maybeSingle();
      check(error, 'article_funnel_get');
      return data;
    },

    async incrementArticleFunnelAffiliateClicks(routeSlug) {
      const normalizedSlug = String(routeSlug || '').trim();
      if (!normalizedSlug) return null;

      const rpcResult = await sb.rpc('increment_article_funnel_affiliate_clicks', {
        p_route_slug: normalizedSlug,
      });
      if (!rpcResult.error) {
        return rpcResult.data || null;
      }

      if (
        !/increment_article_funnel_affiliate_clicks|schema cache/i.test(
          rpcResult.error.message || '',
        )
      ) {
        check(rpcResult.error, 'article_funnel_click_increment');
      }

      const { data: funnel, error: funnelError } = await sb
        .from('article_funnels')
        .select('route_slug,affiliate_clicks')
        .eq('route_slug', normalizedSlug)
        .maybeSingle();
      if (isMissingRelationError(funnelError, 'article_funnels')) {
        return null;
      }
      check(funnelError, 'article_funnel_click_increment_get');
      if (!funnel) return null;

      const nextClicks = Math.max(Number(funnel.affiliate_clicks) || 0, 0) + 1;
      const { error: updateFunnelError } = await sb
        .from('article_funnels')
        .update({ affiliate_clicks: nextClicks, updated_at: new Date().toISOString() })
        .eq('route_slug', normalizedSlug);
      check(updateFunnelError, 'article_funnel_click_increment_update');

      const { error: updateLabError } = await sb
        .from('article_funnel_labs')
        .update({ affiliate_clicks: nextClicks })
        .eq('published_route_slug', normalizedSlug);
      if (!isMissingRelationError(updateLabError, 'article_funnel_labs')) {
        check(updateLabError, 'article_funnel_lab_click_increment_update');
      }

      return {
        route_slug: normalizedSlug,
        affiliate_clicks: nextClicks,
      };
    },

    async recordArticleFunnelClick(routeSlug, stageKey, ip, ua, ref, meta = {}) {
      const normalizedSlug = String(routeSlug || '').trim();
      const normalizedStageKey = String(stageKey || '').trim() || '3s';
      if (!normalizedSlug) {
        return { counted: false, skipped: true };
      }

      const normalizedIp = String(ip || '').trim();
      const normalizedUa = String(ua || '').trim();
      if (normalizedIp && normalizedUa) {
        const duplicateSince = new Date(Date.now() - UNIQUE_CLICK_WINDOW_MS).toISOString();
        const { count, error: duplicateError } = await sb
          .from('article_funnel_clicks')
          .select('*', { count: 'exact', head: true })
          .eq('route_slug', normalizedSlug)
          .eq('stage_key', normalizedStageKey)
          .eq('ip', normalizedIp)
          .eq('user_agent', normalizedUa)
          .gte('clicked_at', duplicateSince);
        if (isMissingRelationError(duplicateError, 'article_funnel_clicks')) {
          return { counted: false, unavailable: true };
        }
        check(duplicateError, 'article_funnel_click_dedup');
        if ((count || 0) > 0) {
          return { counted: false, deduped: true };
        }
      }

      const articleFunnel = await this.getArticleFunnelBySlug(normalizedSlug);
      const payload = {
        article_funnel_id: articleFunnel?.id || null,
        route_slug: normalizedSlug,
        stage_key: normalizedStageKey,
        ip: normalizedIp,
        user_agent: normalizedUa,
        referrer: ref || '',
      };
      if (meta.country_code) payload.country_code = meta.country_code;
      if (meta.country_name) payload.country_name = meta.country_name;
      if (meta.city) payload.city = meta.city;

      const { error: insertError } = await sb.from('article_funnel_clicks').insert(payload);
      if (isMissingRelationError(insertError, 'article_funnel_clicks')) {
        return { counted: false, unavailable: true };
      }
      check(insertError, 'article_funnel_click_insert');

      await this.incrementArticleFunnelAffiliateClicks(normalizedSlug);
      return { counted: true, deduped: false };
    },

    async listArticleFunnelLabs(options = {}) {
      const createdByUserId = Number(options.createdByUserId || 0);
      let query = sb
        .from('article_funnel_labs')
        .select('*')
        .order('updated_at', { ascending: false });
      if (Number.isInteger(createdByUserId) && createdByUserId > 0) {
        query = query.eq('created_by_user_id', createdByUserId);
      }
      const requestedLimit = Number(options.limit);
      if (Number.isFinite(requestedLimit) && requestedLimit > 0) {
        query = query.limit(Math.min(Math.floor(requestedLimit), 100));
      }
      const { data, error } = await query;
      check(error, 'article_funnel_labs_list');
      return data || [];
    },

    async getArticleFunnelLabById(labId) {
      const normalizedId = Number(labId);
      if (!Number.isInteger(normalizedId) || normalizedId <= 0) return null;
      const { data, error } = await sb
        .from('article_funnel_labs')
        .select('*')
        .eq('id', normalizedId)
        .maybeSingle();
      check(error, 'article_funnel_lab_get');
      return data;
    },

    async listArticleFunnelLabsByPublishedSlug(publishedSlug) {
      const normalizedSlug = String(publishedSlug || '').trim();
      if (!normalizedSlug) return [];
      const { data, error } = await sb
        .from('article_funnel_labs')
        .select('*')
        .eq('published_route_slug', normalizedSlug)
        .order('updated_at', { ascending: false });
      check(error, 'article_funnel_labs_by_published_slug');
      return data || [];
    },

    async createArticleFunnelLab(payload = {}) {
      const name = String(payload.name || '').trim() || 'Lab mới';
      const insertPayload = {
        name,
        title: payload.title || null,
        config_json:
          payload.config_json && typeof payload.config_json === 'object'
            ? payload.config_json
            : {},
        published_route_slug: payload.published_route_slug || null,
        created_by_user_id: payload.created_by_user_id || null,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await sb
        .from('article_funnel_labs')
        .insert(insertPayload)
        .select('*')
        .single();
      check(error, 'article_funnel_lab_create');
      return data;
    },

    async updateArticleFunnelLab(labId, payload = {}) {
      const normalizedId = Number(labId);
      if (!Number.isInteger(normalizedId) || normalizedId <= 0) {
        throw new Error('ARTICLE_FUNNEL_LAB_ID_INVALID');
      }
      const updatePayload = {
        updated_at: new Date().toISOString(),
      };
      if (Object.prototype.hasOwnProperty.call(payload, 'name')) {
        updatePayload.name = String(payload.name || '').trim() || 'Lab mới';
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'title')) {
        updatePayload.title = payload.title || null;
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'config_json')) {
        updatePayload.config_json =
          payload.config_json && typeof payload.config_json === 'object'
            ? payload.config_json
            : {};
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'published_route_slug')) {
        updatePayload.published_route_slug = payload.published_route_slug || null;
      }
      const { data, error } = await sb
        .from('article_funnel_labs')
        .update(updatePayload)
        .eq('id', normalizedId)
        .select('*')
        .single();
      check(error, 'article_funnel_lab_update');
      return data;
    },

    async deleteArticleFunnelLab(labId) {
      const normalizedId = Number(labId);
      if (!Number.isInteger(normalizedId) || normalizedId <= 0) return false;
      const { error } = await sb
        .from('article_funnel_labs')
        .delete()
        .eq('id', normalizedId);
      check(error, 'article_funnel_lab_delete');
      return true;
    },

    async createRedirectLogEntry(payload = {}) {
      const insertPayload = {
        event: String(payload.event || 'shortlink_redirect').trim() || 'shortlink_redirect',
        request_id: payload.requestId || null,
        link_id: Number.isInteger(Number(payload.linkId)) ? Number(payload.linkId) : null,
        code: payload.code || null,
        mode: payload.mode || null,
        platform: payload.platform || null,
        ua_kind: payload.uaKind || null,
        status: payload.status || null,
        target: payload.target || null,
        referer_host: payload.refererHost || null,
        meta_json: payload && typeof payload === 'object' ? payload : {},
        occurred_at: payload.timestamp || new Date().toISOString(),
      };
      const { data, error } = await sb
        .from('redirect_logs')
        .insert(insertPayload)
        .select('*')
        .single();
      if (isMissingRelationError(error, 'redirect_logs')) {
        return null;
      }
      check(error, 'redirect_log_create');
      return data;
    },

    async listRedirectLogEntries(limit = 20) {
      const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 500);
      const { data, error } = await sb
        .from('redirect_logs')
        .select('*')
        .order('occurred_at', { ascending: false })
        .limit(safeLimit);
      if (isMissingRelationError(error, 'redirect_logs')) {
        return [];
      }
      check(error, 'redirect_log_list');
      return (data || []).map((row) => ({
        id: row.id,
        event: row.event || 'shortlink_redirect',
        timestamp: row.occurred_at || row.created_at || null,
        requestId: row.request_id || null,
        linkId: row.link_id || null,
        code: row.code || null,
        mode: row.mode || null,
        platform: row.platform || null,
        uaKind: row.ua_kind || null,
        status: row.status || null,
        target: row.target || null,
        refererHost: row.referer_host || null,
        meta: row.meta_json && typeof row.meta_json === 'object' ? row.meta_json : {},
      }));
    },

    async countUsers() {
      const { count, error } = await sb.from('users').select('*', { count: 'exact', head: true });
      check(error);
      return count || 0;
    },

    async recordLoginEvent({
      userId,
      deviceFingerprint,
      deviceLabel,
      browserName,
      osName,
      deviceType,
      ip,
      userAgent,
      countryCode,
      countryName,
      city,
    }) {
      if (!userId || !deviceFingerprint) return null;

      const [{ data: knownDevices, error: knownDevicesError }, { count: priorCount, error: priorCountError }] =
        await Promise.all([
          sb
            .from('login_events')
            .select('*')
            .eq('user_id', userId)
            .eq('device_fingerprint', deviceFingerprint)
            .limit(1),
          sb.from('login_events').select('*', { count: 'exact', head: true }).eq('user_id', userId),
        ]);
      if (
        knownDevicesError &&
        /login_events|relation .*login_events|schema cache/i.test(knownDevicesError.message || '')
      ) {
        return null;
      }
      if (
        priorCountError &&
        /login_events|relation .*login_events|schema cache/i.test(priorCountError.message || '')
      ) {
        return null;
      }
      check(knownDevicesError);
      check(priorCountError);

      const isNewDevice = !((knownDevices || []).length) && (priorCount || 0) > 0;
      const existingDevice = (knownDevices || [])[0] || null;
      const payload = {
        user_id: userId,
        device_fingerprint: deviceFingerprint,
        device_label: deviceLabel || null,
        browser_name: browserName || null,
        os_name: osName || null,
        device_type: deviceType || null,
        ip: ip || null,
        user_agent: userAgent || null,
        country_code: countryCode || null,
        country_name: countryName || null,
        city: city || null,
        is_new_device: isNewDevice,
      };
      let data = null;
      let error = null;
      if (existingDevice?.id) {
        const result = await sb
          .from('login_events')
          .update({
            device_label: deviceLabel || existingDevice.device_label || null,
            browser_name: browserName || existingDevice.browser_name || null,
            os_name: osName || existingDevice.os_name || null,
            device_type: deviceType || existingDevice.device_type || null,
            ip: ip || existingDevice.ip || null,
            user_agent: userAgent || existingDevice.user_agent || null,
            country_code: countryCode || existingDevice.country_code || null,
            country_name: countryName || existingDevice.country_name || null,
            city: city || existingDevice.city || null,
            occurred_at: new Date().toISOString(),
          })
          .eq('id', existingDevice.id)
          .select()
          .single();
        data = result.data;
        error = result.error;
      } else {
        const result = await sb.from('login_events').insert(payload).select().single();
        data = result.data;
        error = result.error;
      }
      if (error && /login_events|relation .*login_events|schema cache/i.test(error.message || '')) {
        return null;
      }
      check(error, 'login_event');
      return data;
    },

    async getLatestLoginEvent(userId) {
      if (!userId) return null;
      const { data, error } = await sb
        .from('login_events')
        .select('*')
        .eq('user_id', userId)
        .order('occurred_at', { ascending: false })
        .limit(1);
      if (error && /login_events|relation .*login_events|schema cache/i.test(error.message || '')) {
        return null;
      }
      check(error, 'login_event_latest');
      return (data || [])[0] || null;
    },

    async listLoginEvents(userId, limit = 20) {
      if (!userId) return [];
      const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
      const { data, error } = await sb
        .from('login_events')
        .select('*')
        .eq('user_id', userId)
        .order('occurred_at', { ascending: false })
        .limit(safeLimit);
      if (error && /login_events|relation .*login_events|schema cache/i.test(error.message || '')) {
        return [];
      }
      check(error, 'login_event_list');
      const seenFingerprints = new Set();
      return (data || [])
        .filter((event) => {
          const key = String(event?.device_fingerprint || event?.id || '');
          if (!key || seenFingerprints.has(key)) return false;
          seenFingerprints.add(key);
          return true;
        })
        .slice(0, safeLimit);
    },

    // ── Links ──────────────────────────────────────────────────────────
    async getAdminUserLocationAnalytics(limit = 5000) {
      let result = await sb
        .from('login_events')
        .select('user_id,country_code,country_name,city,occurred_at')
        .order('occurred_at', { ascending: false })
        .limit(limit);
      if (
        result.error &&
        /country_code|country_name|city|login_events|schema cache/i.test(result.error.message || '')
      ) {
        return {
          total_users_with_location: 0,
          total_users_without_location: 0,
          countries: [],
          top_countries: [],
        };
      }
      check(result.error, 'admin_user_location_analytics');
      const latestByUser = new Map();
      for (const row of result.data || []) {
        const normalizedUserId = Number(row?.user_id || 0);
        if (!normalizedUserId || latestByUser.has(normalizedUserId)) continue;
        latestByUser.set(normalizedUserId, row);
      }

      const countryMap = new Map();
      let usersWithoutLocation = 0;
      for (const row of latestByUser.values()) {
        const countryCode = String(row?.country_code || '').trim().toUpperCase();
        const countryName = String(row?.country_name || '').trim() || countryCode || 'Không rõ';
        const cityName = String(row?.city || '').trim() || 'Không rõ';
        if (!countryCode) {
          usersWithoutLocation += 1;
          continue;
        }
        if (!countryMap.has(countryCode)) {
          countryMap.set(countryCode, {
            country_code: countryCode,
            country_name: countryName,
            clicks: 0,
            cities: new Map(),
          });
        }
        const countryEntry = countryMap.get(countryCode);
        countryEntry.clicks += 1;
        countryEntry.cities.set(
          cityName,
          (countryEntry.cities.get(cityName) || 0) + 1,
        );
      }

      const countries = [...countryMap.values()]
        .sort((a, b) => b.clicks - a.clicks)
        .map((country) => {
          const topCity =
            [...country.cities.entries()].sort((a, b) => b[1] - a[1])[0] || [];
          return {
            country_code: country.country_code,
            country_name: country.country_name,
            clicks: country.clicks,
            city: topCity[0] || 'Không rõ',
            city_clicks: topCity[1] || 0,
          };
        });

      return {
        total_users_with_location: countries.reduce(
          (sum, item) => sum + Number(item.clicks || 0),
          0,
        ),
        total_users_without_location: usersWithoutLocation,
        countries,
        top_countries: countries.slice(0, 8),
      };
    },

    async createLink(shortCode, originalUrl, alias, ogTitle, ogDesc, ogImage, userId, linkType, videoUrl, videoOverlayText, guestSessionId, domainHostname, extra = {}) {
      const payload = {
        short_code: shortCode,
        original_url: originalUrl,
        alias: alias || null,
        og_title: ogTitle || null,
        og_desc: ogDesc || null,
        og_image: ogImage || null,
        user_id: userId || null,
        link_type: linkType || 'direct',
        video_url: videoUrl || null,
        video_overlay_text: videoOverlayText || null,
        guest_session_id: guestSessionId || null,
        clicks: 0,
      };
      if (domainHostname) {
        payload.domain_hostname = domainHostname;
      }
      if (extra.workspace_id) {
        payload.workspace_id = extra.workspace_id;
      }
      if (extra.template_id) {
        payload.template_id = extra.template_id;
      }
      if (Object.prototype.hasOwnProperty.call(extra, 'created_from_template')) {
        payload.created_from_template = !!extra.created_from_template;
      }

      let result = await sb.from('links').insert(payload).select().single();
      if (
        result.error &&
        /domain_hostname|workspace_id|template_id|created_from_template|schema cache/i.test(result.error.message || '')
      ) {
        const fallbackPayload = { ...payload };
        delete fallbackPayload.domain_hostname;
        delete fallbackPayload.workspace_id;
        delete fallbackPayload.template_id;
        delete fallbackPayload.created_from_template;
        result = await sb.from('links').insert(fallbackPayload).select().single();
      }
      check(result.error, 'link');
      return result.data;
    },

    async getLinkByCode(code) {
      const { data } = await sb
        .from('links')
        .select(LINK_DETAIL_SELECT)
        .eq('short_code', code)
        .maybeSingle();
      return data;
    },

    async getLinkByAlias(alias) {
      if (!alias) return null;
      const { data } = await sb
        .from('links')
        .select(LINK_DETAIL_SELECT)
        .eq('alias', alias)
        .maybeSingle();
      return data;
    },

    async getLinkByUrl(url, userId, guestSessionId) {
      let query = sb
        .from('links')
        .select(LINK_DETAIL_SELECT)
        .eq('original_url', url);
      if (userId) {
        query = query.eq('user_id', userId);
      } else if (guestSessionId) {
        query = query.eq('guest_session_id', guestSessionId);
      } else {
        query = query.is('user_id', null).is('guest_session_id', null);
      }
      const { data } = await query.maybeSingle();
      return data;
    },

    async getLinkById(id) {
      const { data } = await sb
        .from('links')
        .select(LINK_DETAIL_SELECT)
        .eq('id', id)
        .maybeSingle();
      return data;
    },

    async recordClick(linkId, ip, ua, ref, meta = {}) {
      const normalizedIp = String(ip || '').trim();
      const normalizedUa = String(ua || '').trim();
      const { data: rpcResult, error: rpcError } = await sb.rpc(
        'record_link_click',
        {
          p_link_id: linkId,
          p_ip: normalizedIp,
          p_user_agent: normalizedUa,
          p_referrer: ref || '',
          p_country_code: meta.country_code || null,
          p_country_name: meta.country_name || null,
          p_city: meta.city || null,
        },
      );
      if (!rpcError) {
        const result = Array.isArray(rpcResult) ? rpcResult[0] : rpcResult;
        return {
          counted: Boolean(result?.counted),
          deduped: Boolean(result?.deduped),
        };
      }
      if (!isMissingRecordLinkClickRpc(rpcError)) {
        check(rpcError, 'click_rpc');
      }

      // Deploying the application before the Supabase migration remains safe:
      // fall back only while the RPC has not reached the database yet.
      if (linkId && normalizedIp && normalizedUa) {
        const duplicateSince = new Date(Date.now() - CLICK_DEDUP_WINDOW_MS).toISOString();
        const { count, error: duplicateError } = await sb
          .from('clicks')
          .select('*', { count: 'exact', head: true })
          .eq('link_id', linkId)
          .eq('ip', normalizedIp)
          .eq('user_agent', normalizedUa)
          .gte('clicked_at', duplicateSince);
        check(duplicateError, 'click_dedup');
        if ((count || 0) > 0) {
          return { counted: false, deduped: true };
        }
      }
      // Tăng click counter
      await sb.rpc('increment_clicks', { link_id: linkId });
      // Ghi click log
      const payload = {
        link_id: linkId,
        ip: normalizedIp,
        user_agent: normalizedUa,
        referrer: ref || '',
      };
      if (meta.country_code) payload.country_code = meta.country_code;
      if (meta.country_name) payload.country_name = meta.country_name;
      if (meta.city) payload.city = meta.city;
      let result = await sb.from('clicks').insert(payload);
      if (
        result.error &&
        /country_code|country_name|city|schema cache/i.test(result.error.message || '')
      ) {
        const fallbackPayload = {
          link_id: linkId,
          ip: normalizedIp,
          user_agent: normalizedUa,
          referrer: ref || '',
        };
        result = await sb.from('clicks').insert(fallbackPayload);
      }
      check(result.error, 'click');
      return { counted: true, deduped: false };
    },

    async getRecentLinks(userId, guestSessionId, options = {}) {
      const limit = Math.min(
        Math.max(Number(options?.limit) || 100, 1),
        100,
      );
      const selectExpr =
        options?.select === 'stats' ? RECENT_LINKS_STATS_SELECT : '*';
      let query = sb
        .from('links')
        .select(selectExpr)
        .order('created_at', { ascending: false });
      if (userId) {
        query = query.eq('user_id', userId).limit(limit);
      } else if (guestSessionId) {
        query = query.eq('guest_session_id', guestSessionId).limit(limit);
      } else {
        query = query
          .is('user_id', null)
          .is('guest_session_id', null)
          .limit(Math.min(limit, 20));
      }
      const { data, error } = await query;
      check(error);
      return data || [];
    },

    async getLatestLink(userId, guestSessionId, options = {}) {
      const selectExpr =
        options?.select === 'stats' ? RECENT_LINKS_STATS_SELECT : '*';
      let query = sb
        .from('links')
        .select(selectExpr)
        .order('created_at', { ascending: false })
        .limit(1);
      if (userId) {
        query = query.eq('user_id', userId);
      } else if (guestSessionId) {
        query = query.eq('guest_session_id', guestSessionId);
      } else {
        query = query.is('user_id', null).is('guest_session_id', null);
      }
      const { data, error } = await query;
      check(error);
      return Array.isArray(data) && data.length ? data[0] : null;
    },

    async countLinks(userId, guestSessionId) {
      let query = sb.from('links').select('*', { count: 'exact', head: true });
      if (userId) {
        query = query.eq('user_id', userId);
      } else if (guestSessionId) {
        query = query.eq('guest_session_id', guestSessionId);
      } else {
        query = query.is('user_id', null).is('guest_session_id', null);
      }
      const { count, error } = await query;
      check(error, 'count_links');
      return count || 0;
    },

    async countPublishedArticleFunnels(userId, options = {}) {
      return countPublishedArticleFunnels({
        userId,
        start: options?.start || null,
        end: options?.end || null,
      });
    },

    async getAllLinks() {
      const { data, error } = await sb
        .from('links')
        .select('*, users(email)')
        .order('created_at', { ascending: false })
        .limit(200);
      check(error);
      // Flatten user email
      return (data || []).map(l => ({
        ...l,
        user_email: l.users?.email || null,
        users: undefined,
      }));
    },

    async getAdminTopLinks(limit = 5) {
      const safeLimit = Math.min(Math.max(Number(limit) || 5, 1), 20);
      const { data, error } = await sb
        .from('links')
        .select('short_code,alias,original_url,clicks,link_type')
        .order('clicks', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(safeLimit);
      check(error, 'admin_top_links');
      return data || [];
    },

    async getLinksByUserId(userId, limit = 300) {
      const safeUserId = Number(userId);
      if (!Number.isInteger(safeUserId) || safeUserId < 1) return [];
      const safeLimit = Math.min(Math.max(Number(limit) || 300, 1), 300);
      const { data, error } = await sb
        .from('links')
        .select(LINK_DETAIL_SELECT)
        .eq('user_id', safeUserId)
        .order('created_at', { ascending: false })
        .limit(safeLimit);
      check(error, 'admin_user_links');
      return data || [];
    },

    async deleteLink(linkId) {
      const { error } = await sb.from('links').delete().eq('id', linkId);
      check(error);
    },

    async deleteLinks(linkIds) {
      const ids = Array.isArray(linkIds)
        ? [...new Set(linkIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))]
        : [];
      if (!ids.length) return;
      const { error } = await sb.from('links').delete().in('id', ids);
      check(error);
    },

    async updateLink(linkId, fields) {
      const allowed = ['original_url','admin_tiktok_source_original_url','alias','og_title','og_desc','og_image',
                       'link_type','video_url','video_overlay_text','domain_hostname','is_pinned'];
      const updates = {};
      for (const [k, v] of Object.entries(fields)) {
        if (allowed.includes(k)) updates[k] = k === 'is_pinned' ? Boolean(v) : v ?? null;
      }
      if (!Object.keys(updates).length) return;
      const { error } = await sb.from('links').update(updates).eq('id', linkId);
      check(error);
    },

    async getTotals(userId, guestSessionId) {
      let q1 = sb.from('links').select('*', { count: 'exact', head: true });
      let q2 = sb.from('links').select('clicks');
      if (userId) {
        q1 = q1.eq('user_id', userId);
        q2 = q2.eq('user_id', userId);
      } else if (guestSessionId) {
        q1 = q1.eq('guest_session_id', guestSessionId);
        q2 = q2.eq('guest_session_id', guestSessionId);
      } else {
        q1 = q1.is('user_id', null).is('guest_session_id', null);
        q2 = q2.is('user_id', null).is('guest_session_id', null);
      }
      const [{ count }, { data: clickData }, articleFunnelClicks] = await Promise.all([
        q1,
        q2,
        countArticleFunnelClicks({ userId }),
      ]);
      const totalClicks =
        (clickData || []).reduce((s, l) => s + (l.clicks || 0), 0) +
        articleFunnelClicks;
      return { totalLinks: count || 0, totalClicks };
    },

    async getAdminTotals(options = {}) {
      const includeClickTotal = options?.includeClickTotal !== false;
      const [
        { count: totalLinks },
        clickResult,
        { count: totalUsers },
        articleFunnelClicks,
      ] = await Promise.all([
        sb.from('links').select('*', { count: 'exact', head: true }),
        includeClickTotal
          ? sb.from('links').select('clicks')
          : Promise.resolve({ data: [] }),
        sb.from('users').select('*', { count: 'exact', head: true }),
        includeClickTotal
          ? countArticleFunnelClicks({ includeAll: true })
          : Promise.resolve(0),
      ]);
      const totalClicks =
        (clickResult.data || []).reduce((s, l) => s + (l.clicks || 0), 0) +
        articleFunnelClicks;
      return { totalLinks: totalLinks || 0, totalClicks, totalUsers: totalUsers || 0 };
    },

    async countTodayLinks(userId, guestSessionId) {
      const { start, end } = getDayWindowUtc();
      let q = sb.from('links')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', start)
        .lt('created_at',  end);
      if (userId) q = q.eq('user_id', userId);
      else if (guestSessionId) q = q.eq('guest_session_id', guestSessionId);
      else q = q.is('user_id', null).is('guest_session_id', null);
      const { count } = await q;
      return count || 0;
    },

    async getTodayStats(userId, guestSessionId) {
      const { start, end } = getDayWindowUtc();
      // Links today
      let q1 = sb.from('links')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', start)
        .lt('created_at',  end);
      if (userId) q1 = q1.eq('user_id', userId);
      else if (guestSessionId) q1 = q1.eq('guest_session_id', guestSessionId);
      else q1 = q1.is('user_id', null).is('guest_session_id', null);

      // Clicks today
      let q2 = sb.from('clicks')
        .select('*', { count: 'exact', head: true })
        .gte('clicked_at', start)
        .lt('clicked_at',  end);
      if (userId) {
        // join qua link
        q2 = sb.from('clicks')
          .select('links!inner(user_id)', { count: 'exact', head: true })
          .eq('links.user_id', userId)
          .gte('clicked_at', start)
          .lt('clicked_at',  end);
      } else if (guestSessionId) {
        q2 = sb.from('clicks')
          .select('links!inner(guest_session_id)', { count: 'exact', head: true })
          .eq('links.guest_session_id', guestSessionId)
          .gte('clicked_at', start)
          .lt('clicked_at',  end);
      } else {
        q2 = sb.from('clicks')
          .select('*', { count: 'exact', head: true })
          .eq('link_id', -1)
          .gte('clicked_at', start)
          .lt('clicked_at',  end);
      }

      const [
        { count: linksToday },
        { count: clicksToday },
        articleFunnelClicksToday,
        publishedLinksToday,
      ] = await Promise.all([
        q1,
        q2,
        countArticleFunnelClicks({ userId, start, end }),
        countPublishedArticleFunnels({ userId, start, end }),
      ]);
      return {
        linksToday: (linksToday || 0) + publishedLinksToday,
        clicksToday: (clicksToday || 0) + articleFunnelClicksToday,
      };
    },

    async getAdminTodayStats() {
      const { start, end } = getDayWindowUtc();
      const [
        { count: usersToday },
        { count: linksToday },
      ] = await Promise.all([
        sb.from('users')
          .select('*', { count: 'exact', head: true })
          .gte('created_at', start)
          .lt('created_at', end),
        sb.from('links')
          .select('*', { count: 'exact', head: true })
          .gte('created_at', start)
          .lt('created_at', end),
      ]);
      return {
        usersToday: usersToday || 0,
        linksToday: linksToday || 0,
      };
    },

    async getArticleFunnelClickStats(userId, options = {}) {
      const { limit, days } = normalizeClickAnalyticsOptions(options, 5000);
      const rows = await listArticleFunnelClickRows({
        userId,
        days,
        limit,
        fieldsMode: 'stats_min',
      });
      return buildArticleFunnelClickStats(rows);
    },

    async getArticleFunnelClickAnalyticsRows(userId, options = {}) {
      const { limit, days } = normalizeClickAnalyticsOptions(options, 5000);
      return listArticleFunnelClickRows({
        userId,
        days,
        limit,
        fieldsMode: 'analytics_min',
      });
    },

    async getAdminArticleFunnelClickStats(options = {}) {
      const { limit, days } = normalizeClickAnalyticsOptions(options, 5000);
      const rows = await listArticleFunnelClickRows({
        includeAll: true,
        days,
        limit,
        fieldsMode: 'stats_min',
      });
      return buildArticleFunnelClickStats(rows);
    },

    async getAdminArticleFunnelClickAnalyticsRows(options = {}) {
      const { limit, days } = normalizeClickAnalyticsOptions(options, 5000);
      return listArticleFunnelClickRows({
        includeAll: true,
        days,
        limit,
        fieldsMode: 'analytics_min',
      });
    },

    async getClickAnalytics(userId, guestSessionId, options = 5000) {
      const { limit, days } = normalizeClickAnalyticsOptions(options, 5000);
      const sinceIso = days > 0 ? getRollingWindowStartUtc(days) : null;
      const buildQuery = (selectExpr, from, to) => {
        let q = sb
          .from('clicks')
          .select(selectExpr)
          .order('clicked_at', { ascending: false })
          .range(from, to);
        if (sinceIso) q = q.gte('clicked_at', sinceIso);
        if (userId) q = q.eq('links.user_id', userId);
        else if (guestSessionId) q = q.eq('links.guest_session_id', guestSessionId);
        else q = q.is('links.user_id', null).is('links.guest_session_id', null);
        return q;
      };

      const selectExpr =
        'id,link_id,ip,user_agent,referrer,clicked_at,country_code,country_name,city,links!inner(id,original_url,link_type,user_id,guest_session_id)';
      const fallbackSelectExpr =
        'id,link_id,ip,user_agent,referrer,clicked_at,links!inner(id,original_url,link_type,user_id,guest_session_id)';
      const fetchRows = async (expr) =>
        fetchPaginatedRows(
          (from, to) => buildQuery(expr, from, to),
          limit,
        );

      let result = await fetchRows(selectExpr);
      if (
        result.error &&
        /country_code|country_name|city|schema cache/i.test(result.error.message || '')
      ) {
        result = await fetchRows(fallbackSelectExpr);
      }
      check(result.error, 'click_analytics');
      return (result.data || []).map((row) => ({
        ...row,
        link: row.links || null,
        links: undefined,
      }));
    },

    async getAdminClickAnalytics(options = 5000) {
      const { limit, days } = normalizeClickAnalyticsOptions(options, 5000);
      const sinceIso = days > 0 ? getRollingWindowStartUtc(days) : null;
      const buildQuery = (selectExpr, from, to) =>
        (sinceIso
          ? sb
            .from('clicks')
            .select(selectExpr)
            .gte('clicked_at', sinceIso)
          : sb
          .from('clicks')
          .select(selectExpr))
          .order('clicked_at', { ascending: false })
          .range(from, to);

      const selectExpr =
        'id,link_id,ip,user_agent,referrer,clicked_at,country_code,country_name,city,links!inner(id,original_url,link_type,user_id,guest_session_id)';
      const fallbackSelectExpr =
        'id,link_id,ip,user_agent,referrer,clicked_at,links!inner(id,original_url,link_type,user_id,guest_session_id)';
      const fetchRows = async (expr) =>
        fetchPaginatedRows(
          (from, to) => buildQuery(expr, from, to),
          limit,
        );

      let result = await fetchRows(selectExpr);
      if (
        result.error &&
        /country_code|country_name|city|schema cache/i.test(result.error.message || '')
      ) {
        result = await fetchRows(fallbackSelectExpr);
      }
      check(result.error, 'admin_click_analytics');
      return (result.data || []).map((row) => ({
        ...row,
        link: row.links || null,
        links: undefined,
      }));
    },

    async getClickAnalyticsSummary(userId, guestSessionId, options = {}) {
      const limit =
        typeof options === 'number'
          ? Math.max(Number(options) || 0, 0)
          : Math.max(Number(options?.limit) || 0, 0);
      const days =
        options && typeof options === 'object'
          ? Math.max(Number(options.days) || 0, 0)
          : 0;
      const result = await sb.rpc('get_click_analytics_summary', {
        p_user_id: userId || null,
        p_guest_session_id: guestSessionId || null,
        p_days: days,
        p_timezone: ANALYTICS_TIME_ZONE,
        p_limit: limit || null,
        p_include_all: false,
      });
      if (result.error) {
        console.warn(
          '[db] getClickAnalyticsSummary fallback:',
          result.error.message || result.error,
        );
        return null;
      }
      return finalizeClickAnalyticsSummaryPayload(result.data || {});
    },

    async getAdminClickAnalyticsSummary(options = 5000) {
      const limit =
        typeof options === 'number'
          ? Math.max(Number(options) || 0, 0)
          : Math.max(Number(options?.limit) || 0, 0);
      const days =
        options && typeof options === 'object'
          ? Math.max(Number(options.days) || 0, 0)
          : 0;
      const result = await sb.rpc('get_click_analytics_summary', {
        p_user_id: null,
        p_guest_session_id: null,
        p_days: days,
        p_timezone: ANALYTICS_TIME_ZONE,
        p_limit: limit || null,
        p_include_all: true,
      });
      if (result.error) {
        console.warn(
          '[db] getAdminClickAnalyticsSummary fallback:',
          result.error.message || result.error,
        );
        return null;
      }
      return finalizeClickAnalyticsSummaryPayload(result.data || {});
    },

    async claimGuestLinks(guestSessionId, userId) {
      if (!guestSessionId || !userId) return;
      const { error } = await sb
        .from('links')
        .update({ user_id: userId, guest_session_id: null })
        .eq('guest_session_id', guestSessionId);
      check(error);
    },

    async getDomains() {
      const domainColumns = [
        'id',
        'hostname',
        'label',
        'is_primary',
        'is_active',
        'verification_status',
        'expires_at',
        'created_at',
      ].join(',');
      const { data, error } = await sb
        .from('domains')
        .select(domainColumns)
        .order('is_primary', { ascending: false })
        .order('created_at', { ascending: false });
      check(error);
      return data || [];
    },

    async getActiveDomains() {
      const domainColumns = [
        'id',
        'hostname',
        'label',
        'is_primary',
        'is_active',
        'verification_status',
        'expires_at',
        'created_at',
      ].join(',');
      const { data, error } = await sb
        .from('domains')
        .select(domainColumns)
        .eq('is_active', true)
        .order('is_primary', { ascending: false })
        .order('created_at', { ascending: false });
      check(error);
      return data || [];
    },

    async getPrimaryDomain() {
      const domainColumns = [
        'id',
        'hostname',
        'label',
        'is_primary',
        'is_active',
        'verification_status',
        'expires_at',
        'created_at',
      ].join(',');
      const { data } = await sb
        .from('domains')
        .select(domainColumns)
        .eq('is_active', true)
        .eq('is_primary', true)
        .maybeSingle();
      return data;
    },

    async addDomain({
      hostname,
      label,
      isPrimary = false,
      verificationStatus = 'verified',
      expiresAt = null,
    }) {
      const payload = {
        hostname,
        label: label || null,
        is_primary: !!isPrimary,
        is_active: true,
        verification_status: verificationStatus || 'verified',
        expires_at: expiresAt || null,
      };
      let result = await sb.from('domains').insert(payload).select().single();
      if (
        result.error &&
        /verification_status|expires_at|schema cache/i.test(result.error.message || '')
      ) {
        const fallbackPayload = {
          hostname,
          label: label || null,
          is_primary: !!isPrimary,
          is_active: true,
        };
        result = await sb.from('domains').insert(fallbackPayload).select().single();
      }
      check(result.error);
      return result.data;
    },

    async setPrimaryDomain(domainId) {
      const { data: current } = await sb
        .from('domains')
        .select('id')
        .eq('id', domainId)
        .maybeSingle();
      if (!current) return null;
      const { error: clearError } = await sb
        .from('domains')
        .update({ is_primary: false })
        .eq('is_primary', true);
      check(clearError);
      const { data, error } = await sb
        .from('domains')
        .update({ is_primary: true, is_active: true })
        .eq('id', domainId)
        .select()
        .single();
      check(error);
      return data;
    },

    async updateDomain(domainId, fields) {
      const allowed = ['hostname', 'label', 'is_primary', 'is_active', 'verification_status', 'expires_at'];
      const updates = {};
      for (const [k, v] of Object.entries(fields || {})) {
        if (allowed.includes(k)) updates[k] = v;
      }
      if (!Object.keys(updates).length) return null;
      if (updates.is_primary) {
        await sb.from('domains').update({ is_primary: false }).eq('is_primary', true);
      }
      let result = await sb
        .from('domains')
        .update(updates)
        .eq('id', domainId)
        .select()
        .single();
      if (
        result.error &&
        /verification_status|expires_at|schema cache/i.test(result.error.message || '')
      ) {
        const fallbackUpdates = { ...updates };
        delete fallbackUpdates.verification_status;
        delete fallbackUpdates.expires_at;
        if (!Object.keys(fallbackUpdates).length) {
          result = await sb.from('domains').select('*').eq('id', domainId).maybeSingle();
        } else {
          result = await sb
            .from('domains')
            .update(fallbackUpdates)
            .eq('id', domainId)
            .select()
            .single();
        }
      }
      check(result.error);
      return result.data;
    },

    async deleteDomain(domainId) {
      const { error } = await sb.from('domains').delete().eq('id', domainId);
      check(error);
    },

    // ── Upload dedup ────────────────────────────────────────────────────────
    async getUploadByHash(hash) {
      const { data } = await sb.from('uploads').select('*').eq('hash', hash).maybeSingle();
      return data;
    },

    async saveUpload(hash, url, thumb, resource_type, public_id) {
      const { error } = await sb.from('uploads').upsert({
        hash, url, thumb: thumb || null,
        resource_type: resource_type || 'video',
        public_id: public_id || null,
      }, { onConflict: 'hash', ignoreDuplicates: true });
      if (error && !/duplicate|unique/i.test(error.message)) check(error);
    },
  };
}

module.exports = {
  init,
  normalizeUserDeletionIds,
  __testUtils: {
    CLICK_DEDUP_WINDOW_MS,
    buildArticleFunnelClickStats,
    fetchPaginatedRows,
    isMissingColumnError,
    normalizeClickAnalyticsOptions,
    finalizeClickAnalyticsSummaryPayload,
    getArticleFunnelClickSelectExpr,
  },
};
