const SLUG_REGEX = /^[a-z0-9-]+$/;
const TAG_REGEX = /^[A-Z0-9]{2,5}$/;
const UID_REGEX = /^\d{6,15}$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;
const UTR_REGEX = /^[A-Z0-9]{6,30}$/;
const DATA_URL_REGEX = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const MAX_BODY_BYTES = 768000; // ~750 KB
const MAX_IMAGE_BYTES = 380000;
const MIN_IMAGE_BYTES = 200;
const VALID_REG_STATUSES = new Set([
  'pending',
  'confirmed',
  'waitlist',
  'rejected',
  'cancelled',
  'disqualified',
]);
const VALID_TOURNAMENT_STATUSES = new Set(['open', 'closed', 'completed', 'hidden']);
const VALID_MEDIA_TYPES = new Set(['video', 'highlight', 'image', 'stream']);
const HIDDEN_SLUGS = new Set(['kdy-admin-trial-cup']);
let extendedSchemaReady = false;

function isValidHttpUrl(val) {
  if (!val) return false;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function ensureExtendedSchema(env) {
  if (extendedSchemaReady) return;
  try {
    const cols = await env.DB.prepare('PRAGMA table_info(tournaments)').all();
    const colNames = new Set((cols?.results || []).map((c) => c.name));
    if (!colNames.has('live_url')) {
      await env.DB.prepare(
        "ALTER TABLE tournaments ADD COLUMN live_url TEXT NOT NULL DEFAULT ''"
      ).run();
    }
    if (!colNames.has('winner_name')) {
      await env.DB.prepare(
        "ALTER TABLE tournaments ADD COLUMN winner_name TEXT NOT NULL DEFAULT ''"
      ).run();
    }
    if (!colNames.has('runner_up_name')) {
      await env.DB.prepare(
        "ALTER TABLE tournaments ADD COLUMN runner_up_name TEXT NOT NULL DEFAULT ''"
      ).run();
    }
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS media_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        media_type TEXT NOT NULL DEFAULT 'video'
          CHECK (media_type IN ('video', 'highlight', 'image', 'stream')),
        url TEXT NOT NULL,
        thumbnail_url TEXT NOT NULL DEFAULT '',
        tournament_slug TEXT,
        description TEXT NOT NULL DEFAULT '',
        is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ).run();
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS tournament_screenshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tournament_slug TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        image_url TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (tournament_slug) REFERENCES tournaments(slug) ON DELETE CASCADE
      )`
    ).run();
    extendedSchemaReady = true;
  } catch (err) {
    console.error('ensureExtendedSchema warning:', err);
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function clean(val) {
  return typeof val === 'string' ? val.trim() : '';
}

function normalizePhone(raw) {
  let digits = clean(raw).replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits;
}

function generateRegCode(slug) {
  const randomPart = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  if (slug === 'bgmi-winter-clash-2026') {
    return `KDY-WC-${randomPart}`;
  }
  const letters = slug
    .split('-')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
  return `KDY-${letters || 'TRN'}-${randomPart}`;
}

function verifyAdmin(request, env) {
  const secret = typeof env.ADMIN_SECRET === 'string' ? env.ADMIN_SECRET : '';
  if (!secret) {
    return {
      ok: false,
      response: json({ error: 'Admin secret is not configured on this Worker.' }, 503),
    };
  }

  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';

  const encoder = new TextEncoder();
  const a = encoder.encode(token);
  const b = encoder.encode(secret);

  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const byteA = i < a.length ? a[i] : 0;
    const byteB = i < b.length ? b[i] : 0;
    diff |= byteA ^ byteB;
  }

  if (diff !== 0) {
    return {
      ok: false,
      response: json({ error: 'Unauthorised admin access.' }, 401),
    };
  }

  return { ok: true };
}

function validateBase64Image(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const match = trimmed.match(DATA_URL_REGEX);
  if (!match) return null;

  const mimeType = match[1];
  const base64Data = match[2];

  let binaryStr;
  try {
    binaryStr = atob(base64Data);
  } catch {
    return null;
  }

  const sizeBytes = binaryStr.length;
  if (sizeBytes < MIN_IMAGE_BYTES || sizeBytes > MAX_IMAGE_BYTES) {
    return null;
  }

  const bytes = new Uint8Array(sizeBytes);
  for (let i = 0; i < sizeBytes; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  if (mimeType === 'image/jpeg') {
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      return null;
    }
  } else if (mimeType === 'image/png') {
    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (let i = 0; i < pngSig.length; i++) {
      if (bytes[i] !== pngSig[i]) return null;
    }
  } else if (mimeType === 'image/webp') {
    const riff = [0x52, 0x49, 0x46, 0x46];
    const webp = [0x57, 0x45, 0x42, 0x50];
    for (let i = 0; i < 4; i++) {
      if (bytes[i] !== riff[i] || bytes[8 + i] !== webp[i]) return null;
    }
  } else {
    return null;
  }

  return {
    mime_type: mimeType,
    size_bytes: sizeBytes,
    data_url: trimmed,
  };
}

function validateRegistrationPayload(body, { requireTerms = true } = {}) {
  const fieldErrors = {};

  const teamName = clean(body.team_name).replace(/\s+/g, ' ');
  if (teamName.length < 2 || teamName.length > 30) {
    fieldErrors.team_name = 'Team name must be between 2 and 30 characters.';
  }

  const iglName = clean(body.igl_name).replace(/\s+/g, ' ');
  if (iglName.length < 2 || iglName.length > 50) {
    fieldErrors.igl_name = 'Player / IGL full name must be between 2 and 50 characters.';
  }

  const whatsappNumber = normalizePhone(body.whatsapp_number);
  if (!PHONE_REGEX.test(whatsappNumber)) {
    fieldErrors.whatsapp_number = 'Enter a valid 10-digit Indian WhatsApp mobile number.';
  }

  if (requireTerms && body.terms_accepted !== true) {
    fieldErrors.terms_accepted = 'You must accept the tournament rules to register.';
  }

  // Optional fields (stored as null when empty)
  const rawTag = clean(body.team_tag).replace(/\s+/g, '').toUpperCase();
  let teamTag = null;
  if (rawTag) {
    if (!TAG_REGEX.test(rawTag)) {
      fieldErrors.team_tag = 'Team tag must be 2–5 alphanumeric characters (A–Z, 0–9).';
    } else {
      teamTag = rawTag;
    }
  }

  const rawIglIgn = clean(body.igl_ign);
  let iglIgn = null;
  if (rawIglIgn) {
    if (rawIglIgn.length < 2 || rawIglIgn.length > 24) {
      fieldErrors.igl_ign = 'IGL IGN must be between 2 and 24 characters.';
    } else {
      iglIgn = rawIglIgn;
    }
  }

  const rawIglUid = clean(body.igl_uid);
  let iglUid = null;
  if (rawIglUid) {
    if (!UID_REGEX.test(rawIglUid)) {
      fieldErrors.igl_uid = 'IGL UID must be 6–15 digits.';
    } else {
      iglUid = rawIglUid;
    }
  }

  const rawP2Ign = clean(body.player2_ign);
  let player2Ign = null;
  if (rawP2Ign) {
    if (rawP2Ign.length < 2 || rawP2Ign.length > 24) {
      fieldErrors.player2_ign = 'Player 2 IGN must be between 2 and 24 characters.';
    } else {
      player2Ign = rawP2Ign;
    }
  }

  const rawP2Uid = clean(body.player2_uid);
  let player2Uid = null;
  if (rawP2Uid) {
    if (!UID_REGEX.test(rawP2Uid)) {
      fieldErrors.player2_uid = 'Player 2 UID must be 6–15 digits.';
    } else {
      player2Uid = rawP2Uid;
    }
  }

  const rawSubIgn = clean(body.sub_ign);
  let subIgn = null;
  if (rawSubIgn) {
    if (rawSubIgn.length < 2 || rawSubIgn.length > 24) {
      fieldErrors.sub_ign = 'Substitute IGN must be between 2 and 24 characters.';
    } else {
      subIgn = rawSubIgn;
    }
  }

  const rawSubUid = clean(body.sub_uid);
  let subUid = null;
  if (rawSubUid) {
    if (!UID_REGEX.test(rawSubUid)) {
      fieldErrors.sub_uid = 'Substitute UID must be 6–15 digits.';
    } else {
      subUid = rawSubUid;
    }
  }

  if (iglUid && player2Uid && iglUid === player2Uid) {
    fieldErrors.player2_uid = 'Player 2 UID must be different from IGL UID.';
  }

  if (subUid && (subUid === iglUid || subUid === player2Uid)) {
    fieldErrors.sub_uid = 'Substitute UID must be different from IGL and Player 2 UIDs.';
  }

  const rawUtr = clean(body.payment_utr).replace(/\s+/g, '').toUpperCase();
  let paymentUtr = null;
  if (rawUtr) {
    if (!UTR_REGEX.test(rawUtr)) {
      fieldErrors.payment_utr = 'UTR must be 6–30 alphanumeric characters.';
    } else {
      paymentUtr = rawUtr;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      error: Object.values(fieldErrors)[0],
      fieldErrors,
    };
  }

  return {
    ok: true,
    data: {
      teamName,
      teamTag,
      iglName,
      whatsappNumber,
      iglIgn,
      iglUid,
      player2Ign,
      player2Uid,
      subIgn,
      subUid,
      paymentUtr,
    },
  };
}

function formatTournamentRow(row) {
  const maxTeams = Number(row.max_teams ?? 0);
  const confirmedCount = Number(row.confirmed_count ?? 0);
  const pendingCount = Number(row.pending_count ?? 0);
  const registeredCount = confirmedCount + pendingCount;
  const waitlistCount = Number(row.waitlist_count ?? 0);
  const waitlistEnabled = Number(row.waitlist_enabled ?? 0);
  const maxWaitlist = Number(row.max_waitlist ?? 0);
  const isFull = registeredCount >= maxTeams;
  const waitlistOpen =
    isFull &&
    row.status === 'open' &&
    waitlistEnabled === 1 &&
    waitlistCount < maxWaitlist;

  return {
    slug: row.slug,
    name: row.name,
    game: row.game,
    mode: row.mode,
    map_name: row.map_name,
    poster_url: row.poster_url,
    max_teams: maxTeams,
    players_per_team: Number(row.players_per_team ?? 2),
    entry_fee_amount: Number(row.entry_fee_amount ?? 0),
    entry_fee_label: row.entry_fee_label,
    prize_pool_label: row.prize_pool_label,
    schedule_label: row.schedule_label,
    checkin_label: row.checkin_label,
    stream_label: row.stream_label,
    live_url: row.live_url || '',
    winner_name: row.winner_name || '',
    runner_up_name: row.runner_up_name || '',
    rules_summary: row.rules_summary,
    waitlist_enabled: waitlistEnabled,
    max_waitlist: maxWaitlist,
    status: row.status,
    sort_order: Number(row.sort_order ?? 1),
    created_at: row.created_at,
    registered_count: registeredCount,
    confirmed_count: confirmedCount,
    pending_count: pendingCount,
    waitlist_count: waitlistCount,
    slots_left: Math.max(0, maxTeams - registeredCount),
    is_full: isFull,
    waitlist_open: waitlistOpen,
    waitlist_left: waitlistEnabled === 1 ? Math.max(0, maxWaitlist - waitlistCount) : 0,
  };
}

const TOURNAMENT_SELECT = `
  SELECT
    t.slug, t.name, t.game, t.mode, t.map_name, t.poster_url,
    t.max_teams, t.players_per_team, t.entry_fee_amount, t.entry_fee_label,
    t.prize_pool_label, t.schedule_label, t.checkin_label, t.stream_label, t.live_url,
    t.winner_name, t.runner_up_name,
    t.rules_summary, t.waitlist_enabled, t.max_waitlist, t.status, t.sort_order, t.created_at,
    (SELECT COUNT(*) FROM registrations r WHERE r.tournament_slug = t.slug AND r.status = 'confirmed') AS confirmed_count,
    (SELECT COUNT(*) FROM registrations r WHERE r.tournament_slug = t.slug AND r.status = 'pending') AS pending_count,
    (SELECT COUNT(*) FROM registrations r WHERE r.tournament_slug = t.slug AND r.status = 'waitlist') AS waitlist_count
  FROM tournaments t
`;

async function handleGetTournaments(env) {
  const { results } = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.status != 'hidden'
       AND t.slug != 'kdy-admin-trial-cup'
     ORDER BY t.sort_order ASC, t.created_at DESC`
  ).all();

  return json({
    tournaments: (results || []).map(formatTournamentRow),
  });
}

async function handleGetTournament(env, slug) {
  if (HIDDEN_SLUGS.has(slug)) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const row = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug = ?1
       AND t.status != 'hidden'
       AND t.slug != 'kdy-admin-trial-cup'`
  )
    .bind(slug)
    .first();

  if (!row) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  return json({
    ...formatTournamentRow(row),
    updated_at: new Date().toISOString(),
  });
}

async function handleGetTournamentTeams(env, slug) {
  if (HIDDEN_SLUGS.has(slug)) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const row = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug = ?1
       AND t.status != 'hidden'
       AND t.slug != 'kdy-admin-trial-cup'`
  )
    .bind(slug)
    .first();

  if (!row) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const formatted = formatTournamentRow(row);

  // STRICT PRIVACY WHITELIST — never select or return whatsapp_number, UIDs, UTR, admin_note, or payment_proofs
  const { results } = await env.DB.prepare(
    `SELECT id, reg_code, team_name, team_tag, igl_name, status, registered_at
     FROM registrations
     WHERE tournament_slug = ?1
       AND status IN ('confirmed', 'pending', 'waitlist')
     ORDER BY
       CASE status
         WHEN 'confirmed' THEN 1
         WHEN 'pending' THEN 2
         WHEN 'waitlist' THEN 3
         ELSE 4
       END ASC,
       id ASC`
  )
    .bind(slug)
    .all();

  return json({
    tournament_slug: formatted.slug,
    tournament_name: formatted.name,
    status: formatted.status,
    max_teams: formatted.max_teams,
    registered_count: formatted.registered_count,
    confirmed_count: formatted.confirmed_count,
    pending_count: formatted.pending_count,
    waitlist_count: formatted.waitlist_count,
    waitlist_enabled: formatted.waitlist_enabled,
    max_waitlist: formatted.max_waitlist,
    slots_left: formatted.slots_left,
    is_full: formatted.is_full,
    waitlist_open: formatted.waitlist_open,
    updated_at: new Date().toISOString(),
    teams: results || [],
  });
}

async function diagnoseRegistrationFailure(env, slug) {
  const row = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug = ?1
       AND t.status != 'hidden'
       AND t.slug != 'kdy-admin-trial-cup'`
  )
    .bind(slug)
    .first();

  if (!row) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const t = formatTournamentRow(row);
  if (t.status !== 'open') {
    return json({ error: 'Registrations are currently closed for this tournament.' }, 409);
  }

  if (t.is_full && t.waitlist_open) {
    return json(
      { error: 'All regular slots just filled up! Submit again to join the waitlist.' },
      409
    );
  }

  if (t.is_full) {
    return json(
      { error: `All ${t.max_teams}/${t.max_teams} slots are currently full.` },
      409
    );
  }

  return json(
    { error: 'Registration could not be completed. Please try again.' },
    409
  );
}

async function sendDiscordAlert(webhookUrl, details) {
  try {
    const modeLabel =
      details.mode === 'confirmed'
        ? 'Confirmed'
        : details.mode === 'waitlist'
          ? 'Waitlist'
          : details.mode === 'pending'
            ? 'Pending'
            : 'Pending Verification';
    const color =
      details.mode === 'confirmed'
        ? 0x4ade80
        : details.mode === 'waitlist'
          ? 0xfbbf24
          : 0xd4af37;
    const fields = [
      { name: 'Tournament', value: details.tournamentName, inline: true },
      { name: 'Team Name', value: details.teamName, inline: true },
      { name: 'Reg Code', value: `\`${details.regCode}\``, inline: true },
      { name: 'Status', value: modeLabel, inline: true },
      ...(details.source ? [{ name: 'Source', value: details.source, inline: true }] : []),
      {
        name: 'Slots',
        value: `${details.registeredCount} / ${details.maxTeams}`,
        inline: true,
      },
    ];
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        embeds: [
          {
            title: details.source ? 'Admin Tournament Registration' : 'New Tournament Registration',
            color,
            fields,
            footer: {
              text: details.source
                ? 'Added manually via /admin.'
                : 'Open /admin to verify GPay screenshot and message on WhatsApp.',
            },
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });
  } catch (err) {
    console.error('Discord webhook alert failed:', err);
  }
}

async function parseJsonBody(request) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return { ok: false, response: json({ error: 'Content-Type must be application/json.' }, 415) };
  }

  let rawBody;
  try {
    rawBody = await request.text();
  } catch {
    return { ok: false, response: json({ error: 'Unable to read request body.' }, 400) };
  }

  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return { ok: false, response: json({ error: 'Request body exceeds maximum allowed size.' }, 413) };
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return { ok: false, response: json({ error: 'Invalid JSON payload.' }, 400) };
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, response: json({ error: 'Request body must be a JSON object.' }, 400) };
  }

  return { ok: true, body };
}

async function handleRegister(request, env, slug, ctx) {
  if (HIDDEN_SLUGS.has(slug)) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return json({ error: 'Content-Type must be application/json.' }, 415);
  }

  let rawBody;
  try {
    rawBody = await request.text();
  } catch {
    return json({ error: 'Unable to read request body.' }, 400);
  }

  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return json({ error: 'Request body exceeds maximum allowed size.' }, 413);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return json({ error: 'Invalid JSON payload.' }, 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ error: 'Request body must be a JSON object.' }, 400);
  }

  const validation = validateRegistrationPayload(body);
  if (!validation.ok) {
    return json(
      { error: validation.error, fieldErrors: validation.fieldErrors },
      400
    );
  }

  const tournamentRow = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug = ?1
       AND t.status != 'hidden'
       AND t.slug != 'kdy-admin-trial-cup'`
  )
    .bind(slug)
    .first();

  if (!tournamentRow) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const tournament = formatTournamentRow(tournamentRow);
  if (tournament.status !== 'open') {
    return json({ error: 'Registrations are currently closed for this tournament.' }, 409);
  }

  const isRegularSlot = tournament.registered_count < tournament.max_teams;
  const isWaitlistSlot =
    !isRegularSlot &&
    tournament.waitlist_enabled === 1 &&
    tournament.waitlist_count < tournament.max_waitlist;

  if (!isRegularSlot && !isWaitlistSlot) {
    return json(
      {
        error:
          tournament.waitlist_enabled === 1
            ? 'All slots and the waitlist are currently full.'
            : `All ${tournament.max_teams}/${tournament.max_teams} slots are currently full.`,
      },
      409
    );
  }

  let validatedProof = null;
  if (isRegularSlot) {
    if (!body.payment_screenshot) {
      return json(
        {
          error: 'Payment screenshot is required to complete registration.',
          fieldErrors: {
            payment_screenshot: 'Please upload your GPay payment screenshot.',
          },
        },
        400
      );
    }

    validatedProof = validateBase64Image(body.payment_screenshot);
    if (!validatedProof) {
      return json(
        {
          error: 'Invalid payment screenshot. Upload a valid JPG, PNG, or WebP image under 380 KB.',
          fieldErrors: {
            payment_screenshot: 'Invalid image file or size exceeds limit.',
          },
        },
        400
      );
    }
  }

  const data = validation.data;
  const targetStatus = isRegularSlot ? 'pending' : 'waitlist';

  const insertStatement = isRegularSlot
    ? `INSERT INTO registrations (
        tournament_slug, reg_code, team_name, team_tag,
        igl_name, whatsapp_number, igl_ign, igl_uid,
        player2_ign, player2_uid, sub_ign, sub_uid,
        payment_utr, status, terms_accepted
      )
      SELECT
        t.slug, ?2, ?3, ?4,
        ?5, ?6, ?7, ?8,
        ?9, ?10, ?11, ?12,
        ?13, 'pending', 1
      FROM tournaments t
      WHERE t.slug = ?1
        AND t.status = 'open'
        AND (
          SELECT COUNT(*) FROM registrations r
          WHERE r.tournament_slug = t.slug
            AND r.status IN ('pending', 'confirmed')
        ) < t.max_teams`
    : `INSERT INTO registrations (
        tournament_slug, reg_code, team_name, team_tag,
        igl_name, whatsapp_number, igl_ign, igl_uid,
        player2_ign, player2_uid, sub_ign, sub_uid,
        payment_utr, status, terms_accepted
      )
      SELECT
        t.slug, ?2, ?3, ?4,
        ?5, ?6, ?7, ?8,
        ?9, ?10, ?11, ?12,
        ?13, 'waitlist', 1
      FROM tournaments t
      WHERE t.slug = ?1
        AND t.status = 'open'
        AND t.waitlist_enabled = 1
        AND (
          SELECT COUNT(*) FROM registrations r
          WHERE r.tournament_slug = t.slug
            AND r.status IN ('pending', 'confirmed')
        ) >= t.max_teams
        AND (
          SELECT COUNT(*) FROM registrations r
          WHERE r.tournament_slug = t.slug
            AND r.status = 'waitlist'
        ) < t.max_waitlist`;

  let regCode = generateRegCode(slug);
  let result;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      result = await env.DB.prepare(insertStatement)
        .bind(
          slug,
          regCode,
          data.teamName,
          data.teamTag,
          data.iglName,
          data.whatsappNumber,
          data.iglIgn,
          data.iglUid,
          data.player2Ign,
          data.player2Uid,
          data.subIgn,
          data.subUid,
          data.paymentUtr
        )
        .run();
      break;
    } catch (err) {
      const msg = err?.message || '';
      if (attempt === 0 && msg.includes('reg_code')) {
        regCode = generateRegCode(slug);
        continue;
      }
      if (msg.includes('UNIQUE constraint failed')) {
        if (msg.includes('team_name') || msg.includes('idx_unique_active_team_name')) {
          return json(
            {
              error: 'That team name is already registered for this tournament.',
              fieldErrors: { team_name: 'This team name is already registered.' },
            },
            409
          );
        }
        if (msg.includes('whatsapp_number') || msg.includes('idx_unique_active_whatsapp')) {
          return json(
            {
              error: 'That WhatsApp number is already registered for this tournament.',
              fieldErrors: { whatsapp_number: 'This WhatsApp number is already registered.' },
            },
            409
          );
        }
        return json({ error: 'A registration with these details already exists.' }, 409);
      }
      throw err;
    }
  }

  if (result?.meta?.changes !== 1) {
    return diagnoseRegistrationFailure(env, slug);
  }

  const registrationId = result.meta.last_row_id;

  if (targetStatus === 'pending' && validatedProof) {
    try {
      await env.DB.prepare(
        `INSERT INTO payment_proofs (registration_id, mime_type, size_bytes, data_url)
         VALUES (?1, ?2, ?3, ?4)`
      )
        .bind(
          registrationId,
          validatedProof.mime_type,
          validatedProof.size_bytes,
          validatedProof.data_url
        )
        .run();
    } catch (err) {
      console.error('Failed to insert payment proof, rolling back registration:', err);
      await env.DB.prepare('DELETE FROM registrations WHERE id = ?1')
        .bind(registrationId)
        .run()
        .catch(() => {});
      return json({ error: 'Failed to save payment screenshot. Please try again.' }, 500);
    }
  }

  const [inserted, updatedRow] = await Promise.all([
    env.DB.prepare(
      `SELECT reg_code, team_name, igl_name, status, registered_at
       FROM registrations
       WHERE id = ?1`
    )
      .bind(registrationId)
      .first(),
    env.DB.prepare(
      `${TOURNAMENT_SELECT}
       WHERE t.slug = ?1`
    )
      .bind(slug)
      .first(),
  ]);

  const counts = formatTournamentRow(updatedRow);
  const regMode = targetStatus === 'pending' ? 'registered' : 'waitlist';

  if (env.DISCORD_WEBHOOK_URL && typeof env.DISCORD_WEBHOOK_URL === 'string') {
    const alertPromise = sendDiscordAlert(env.DISCORD_WEBHOOK_URL, {
      tournamentName: counts.name,
      teamName: data.teamName,
      regCode: inserted?.reg_code || regCode,
      mode: regMode,
      registeredCount: counts.registered_count,
      maxTeams: counts.max_teams,
    });
    try {
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(alertPromise);
      }
    } catch (err) {
      console.error('Discord waitUntil failed:', err);
    }
  }

  return json(
    {
      success: true,
      mode: regMode,
      registration: inserted || {
        reg_code: regCode,
        team_name: data.teamName,
        igl_name: data.iglName,
        status: targetStatus,
        registered_at: new Date().toISOString(),
      },
      message:
        targetStatus === 'pending'
          ? 'Successfully registered! You will receive a verification message and further details from the admin via WhatsApp.'
          : 'Added to the waitlist! No payment was required now — our admin will WhatsApp you if a slot opens or capacity expands.',
      counts: {
        max_teams: counts.max_teams,
        registered_count: counts.registered_count,
        slots_left: counts.slots_left,
        waitlist_count: counts.waitlist_count,
        is_full: counts.is_full,
        waitlist_open: counts.waitlist_open,
      },
    },
    201
  );
}

const ADMIN_CREATE_STATUSES = new Set(['confirmed', 'pending', 'waitlist']);

async function handleAdminCreateRegistration(request, env, slug, ctx) {
  if (HIDDEN_SLUGS.has(slug)) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;

  const validation = validateRegistrationPayload(body, { requireTerms: false });
  const fieldErrors = validation.ok ? {} : { ...validation.fieldErrors };

  const rawStatus =
    body.status !== undefined && body.status !== null && clean(String(body.status)) !== ''
      ? clean(String(body.status)).toLowerCase()
      : 'confirmed';
  if (!ADMIN_CREATE_STATUSES.has(rawStatus)) {
    fieldErrors.status = 'Status must be confirmed, pending, or waitlist.';
  }

  if (body.rules_acknowledged !== true) {
    fieldErrors.rules_acknowledged =
      'Please confirm the player agreed to the tournament rules via WhatsApp.';
  }

  const rawAdminNote = clean(body.admin_note).replace(/\s+/g, ' ');
  if (rawAdminNote.length > 200) {
    fieldErrors.admin_note = 'Admin note must be 200 characters or fewer.';
  }
  const adminNote = !rawAdminNote
    ? '[WhatsApp]'
    : rawAdminNote.startsWith('[WhatsApp]')
      ? rawAdminNote.slice(0, 200)
      : `[WhatsApp] ${rawAdminNote}`.slice(0, 200);

  let validatedProof = null;
  if (body.payment_screenshot !== undefined && body.payment_screenshot !== null && clean(String(body.payment_screenshot)) !== '') {
    validatedProof = validateBase64Image(body.payment_screenshot);
    if (!validatedProof) {
      fieldErrors.payment_screenshot =
        'Invalid payment screenshot. Upload a valid JPG, PNG, or WebP image under 380 KB.';
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return json({ error: Object.values(fieldErrors)[0], fieldErrors }, 400);
  }

  const tournamentRow = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug = ?1
       AND t.slug != 'kdy-admin-trial-cup'`
  )
    .bind(slug)
    .first();

  if (!tournamentRow) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const data = validation.data;
  const targetStatus = rawStatus;

  const insertStatement = `INSERT INTO registrations (
    tournament_slug, reg_code, team_name, team_tag,
    igl_name, whatsapp_number, igl_ign, igl_uid,
    player2_ign, player2_uid, sub_ign, sub_uid,
    payment_utr, status, admin_note, terms_accepted, verified_at
  )
  SELECT
    t.slug, ?2, ?3, ?4,
    ?5, ?6, ?7, ?8,
    ?9, ?10, ?11, ?12,
    ?13, ?14, ?15, 1,
    CASE WHEN ?14 = 'confirmed' THEN datetime('now') ELSE NULL END
  FROM tournaments t
  WHERE t.slug = ?1
    AND (
      (?14 IN ('pending', 'confirmed') AND (
        SELECT COUNT(*) FROM registrations r
        WHERE r.tournament_slug = t.slug
          AND r.status IN ('pending', 'confirmed')
      ) < t.max_teams)
      OR (?14 = 'waitlist' AND (
        SELECT COUNT(*) FROM registrations r
        WHERE r.tournament_slug = t.slug
          AND r.status = 'waitlist'
      ) < t.max_waitlist)
    )`;

  let regCode = generateRegCode(slug);
  let result;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      result = await env.DB.prepare(insertStatement)
        .bind(
          slug,
          regCode,
          data.teamName,
          data.teamTag,
          data.iglName,
          data.whatsappNumber,
          data.iglIgn,
          data.iglUid,
          data.player2Ign,
          data.player2Uid,
          data.subIgn,
          data.subUid,
          data.paymentUtr,
          targetStatus,
          adminNote
        )
        .run();
      break;
    } catch (err) {
      const msg = err?.message || '';
      if (attempt === 0 && msg.includes('reg_code')) {
        regCode = generateRegCode(slug);
        continue;
      }
      if (msg.includes('UNIQUE constraint failed')) {
        if (msg.includes('team_name') || msg.includes('idx_unique_active_team_name')) {
          return json(
            {
              error: 'That team name is already registered for this tournament.',
              fieldErrors: { team_name: 'This team name is already registered.' },
            },
            409
          );
        }
        if (msg.includes('whatsapp_number') || msg.includes('idx_unique_active_whatsapp')) {
          return json(
            {
              error: 'That WhatsApp number is already registered for this tournament.',
              fieldErrors: { whatsapp_number: 'This WhatsApp number is already registered.' },
            },
            409
          );
        }
        return json({ error: 'A registration with these details already exists.' }, 409);
      }
      throw err;
    }
  }

  if (result?.meta?.changes !== 1) {
    const diagRow = await env.DB.prepare(
      `${TOURNAMENT_SELECT}
       WHERE t.slug = ?1`
    )
      .bind(slug)
      .first();
    if (!diagRow) {
      return json({ error: 'Tournament not found.' }, 404);
    }
    const diag = formatTournamentRow(diagRow);
    if (targetStatus === 'waitlist') {
      return json(
        {
          error: `Waitlist is full (${diag.waitlist_count}/${diag.max_waitlist}). Increase Max Waitlist in Settings first.`,
        },
        409
      );
    }
    return json(
      {
        error: `All ${diag.max_teams}/${diag.max_teams} slots are full. Either switch Status to Waitlist or increase Max Teams in Settings first.`,
      },
      409
    );
  }

  const registrationId = result.meta.last_row_id;

  if (validatedProof) {
    try {
      await env.DB.prepare(
        `INSERT INTO payment_proofs (registration_id, mime_type, size_bytes, data_url)
         VALUES (?1, ?2, ?3, ?4)`
      )
        .bind(
          registrationId,
          validatedProof.mime_type,
          validatedProof.size_bytes,
          validatedProof.data_url
        )
        .run();
    } catch (err) {
      console.error('Failed to insert admin payment proof, rolling back registration:', err);
      await env.DB.prepare('DELETE FROM registrations WHERE id = ?1')
        .bind(registrationId)
        .run()
        .catch(() => {});
      return json({ error: 'Failed to save payment screenshot. Please try again.' }, 500);
    }
  }

  const [createdRow, updatedRow] = await Promise.all([
    env.DB.prepare(
      `SELECT
         r.id, r.reg_code, r.team_name, r.team_tag,
         r.igl_name, r.whatsapp_number, r.igl_ign, r.igl_uid,
         r.player2_ign, r.player2_uid, r.sub_ign, r.sub_uid,
         r.payment_utr, r.status, r.admin_note, r.registered_at, r.verified_at,
         EXISTS(SELECT 1 FROM payment_proofs p WHERE p.registration_id = r.id) AS has_proof
       FROM registrations r
       WHERE r.id = ?1`
    )
      .bind(registrationId)
      .first(),
    env.DB.prepare(
      `${TOURNAMENT_SELECT}
       WHERE t.slug = ?1`
    )
      .bind(slug)
      .first(),
  ]);

  const counts = formatTournamentRow(updatedRow);

  if (env.DISCORD_WEBHOOK_URL && typeof env.DISCORD_WEBHOOK_URL === 'string') {
    const alertPromise = sendDiscordAlert(env.DISCORD_WEBHOOK_URL, {
      tournamentName: counts.name,
      teamName: data.teamName,
      regCode: createdRow?.reg_code || regCode,
      mode: targetStatus,
      source: 'Added via Admin (WhatsApp)',
      registeredCount: counts.registered_count,
      maxTeams: counts.max_teams,
    });
    try {
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(alertPromise);
      }
    } catch (err) {
      console.error('Discord waitUntil failed:', err);
    }
  }

  return json(
    {
      success: true,
      registration: {
        ...createdRow,
        has_proof: Boolean(createdRow?.has_proof),
      },
      counts: {
        max_teams: counts.max_teams,
        registered_count: counts.registered_count,
        confirmed_count: counts.confirmed_count,
        pending_count: counts.pending_count,
        waitlist_count: counts.waitlist_count,
        slots_left: counts.slots_left,
        is_full: counts.is_full,
      },
    },
    201
  );
}

async function handleAdminGetRegistrations(env, slug) {
  const row = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug = ?1`
  )
    .bind(slug)
    .first();

  if (!row) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const tournament = formatTournamentRow(row);

  const { results } = await env.DB.prepare(
    `SELECT
       r.id, r.reg_code, r.team_name, r.team_tag,
       r.igl_name, r.whatsapp_number, r.igl_ign, r.igl_uid,
       r.player2_ign, r.player2_uid, r.sub_ign, r.sub_uid,
       r.payment_utr, r.status, r.admin_note, r.registered_at, r.verified_at,
       EXISTS(SELECT 1 FROM payment_proofs p WHERE p.registration_id = r.id) AS has_proof
     FROM registrations r
     WHERE r.tournament_slug = ?1
     ORDER BY r.id DESC`
  )
    .bind(slug)
    .all();

  const registrations = (results || []).map((item) => ({
    ...item,
    has_proof: Boolean(item.has_proof),
  }));

  const { results: screenshotRows } = await env.DB.prepare(
    `SELECT id, tournament_slug, title, image_url, sort_order, created_at
     FROM tournament_screenshots
     WHERE tournament_slug = ?1
     ORDER BY sort_order ASC, id ASC`
  )
    .bind(slug)
    .all();

  return json({
    tournament,
    registrations,
    screenshots: screenshotRows || [],
  });
}

async function handleAdminGetProof(env, id) {
  const row = await env.DB.prepare(
    `SELECT registration_id, mime_type, size_bytes, uploaded_at, data_url
     FROM payment_proofs
     WHERE registration_id = ?1`
  )
    .bind(id)
    .first();

  if (!row) {
    return json({ error: 'Payment proof not found for this registration.' }, 404);
  }

  return json(row);
}

async function handleAdminUpdateStatus(request, env, id) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return json({ error: 'Content-Type must be application/json.' }, 415);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON payload.' }, 400);
  }

  const nextStatus = clean(body?.status).toLowerCase();
  if (!VALID_REG_STATUSES.has(nextStatus)) {
    return json({ error: 'Invalid registration status.' }, 400);
  }

  const adminNote =
    body?.admin_note !== undefined && body?.admin_note !== null
      ? clean(String(body.admin_note)).slice(0, 300) || null
      : null;

  const existing = await env.DB.prepare(
    `SELECT id, tournament_slug, status
     FROM registrations
     WHERE id = ?1`
  )
    .bind(id)
    .first();

  if (!existing) {
    return json({ error: 'Registration not found.' }, 404);
  }

  const isPromotingToActive =
    (nextStatus === 'pending' || nextStatus === 'confirmed') &&
    existing.status !== 'pending' &&
    existing.status !== 'confirmed';

  if (isPromotingToActive) {
    const counts = await env.DB.prepare(
      `SELECT
         t.max_teams,
         (SELECT COUNT(*) FROM registrations r WHERE r.tournament_slug = t.slug AND r.status IN ('pending', 'confirmed')) AS registered_count
       FROM tournaments t
       WHERE t.slug = ?1`
    )
      .bind(existing.tournament_slug)
      .first();

    const maxTeams = Number(counts?.max_teams ?? 0);
    const registeredCount = Number(counts?.registered_count ?? 0);
    if (registeredCount >= maxTeams) {
      return json(
        {
          error: `Cannot promote to ${nextStatus}: all ${registeredCount}/${maxTeams} slots are full. Increase Max Teams in settings first.`,
        },
        409
      );
    }
  }

  try {
    if (nextStatus === 'confirmed') {
      await env.DB.prepare(
        `UPDATE registrations
         SET status = ?2,
             admin_note = COALESCE(?3, admin_note),
             verified_at = COALESCE(verified_at, datetime('now'))
         WHERE id = ?1`
      )
        .bind(id, nextStatus, adminNote)
        .run();
    } else {
      await env.DB.prepare(
        `UPDATE registrations
         SET status = ?2,
             admin_note = COALESCE(?3, admin_note)
         WHERE id = ?1`
      )
        .bind(id, nextStatus, adminNote)
        .run();
    }
  } catch (err) {
    if (err?.message?.includes('UNIQUE constraint failed')) {
      return json(
        { error: 'Cannot change status: another active registration already uses this team name or WhatsApp number.' },
        409
      );
    }
    throw err;
  }

  const updated = await env.DB.prepare(
    `SELECT id, reg_code, status, admin_note, verified_at
     FROM registrations
     WHERE id = ?1`
  )
    .bind(id)
    .first();

  return json({ success: true, registration: updated });
}

async function handleAdminUpdateRegistration(request, env, id) {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;

  const existing = await env.DB.prepare(
    `SELECT id, tournament_slug
     FROM registrations
     WHERE id = ?1`
  )
    .bind(id)
    .first();

  if (!existing) {
    return json({ error: 'Registration not found.' }, 404);
  }

  const validation = validateRegistrationPayload(body, { requireTerms: false });
  const fieldErrors = validation.ok ? {} : { ...validation.fieldErrors };

  const rawAdminNote =
    body.admin_note !== undefined && body.admin_note !== null
      ? clean(String(body.admin_note)).replace(/\s+/g, ' ')
      : '';
  if (rawAdminNote.length > 300) {
    fieldErrors.admin_note = 'Admin note must be 300 characters or fewer.';
  }
  const adminNote = rawAdminNote || null;

  if (Object.keys(fieldErrors).length > 0) {
    return json({ error: Object.values(fieldErrors)[0], fieldErrors }, 400);
  }

  const data = validation.data;

  try {
    await env.DB.prepare(
      `UPDATE registrations
       SET team_name = ?2,
           team_tag = ?3,
           igl_name = ?4,
           whatsapp_number = ?5,
           igl_ign = ?6,
           igl_uid = ?7,
           player2_ign = ?8,
           player2_uid = ?9,
           sub_ign = ?10,
           sub_uid = ?11,
           payment_utr = ?12,
           admin_note = ?13
       WHERE id = ?1`
    )
      .bind(
        id,
        data.teamName,
        data.teamTag,
        data.iglName,
        data.whatsappNumber,
        data.iglIgn,
        data.iglUid,
        data.player2Ign,
        data.player2Uid,
        data.subIgn,
        data.subUid,
        data.paymentUtr,
        adminNote
      )
      .run();
  } catch (err) {
    const msg = err?.message || '';
    if (msg.includes('UNIQUE constraint failed')) {
      if (msg.includes('team_name') || msg.includes('idx_unique_active_team_name')) {
        return json(
          {
            error: 'Another active registration already uses this team name.',
            fieldErrors: { team_name: 'This team name is already registered.' },
          },
          409
        );
      }
      if (msg.includes('whatsapp_number') || msg.includes('idx_unique_active_whatsapp')) {
        return json(
          {
            error: 'Another active registration already uses this WhatsApp number.',
            fieldErrors: { whatsapp_number: 'This WhatsApp number is already registered.' },
          },
          409
        );
      }
      return json({ error: 'A registration with these details already exists.' }, 409);
    }
    throw err;
  }

  const updatedRow = await env.DB.prepare(
    `SELECT
       r.id, r.reg_code, r.team_name, r.team_tag,
       r.igl_name, r.whatsapp_number, r.igl_ign, r.igl_uid,
       r.player2_ign, r.player2_uid, r.sub_ign, r.sub_uid,
       r.payment_utr, r.status, r.admin_note, r.registered_at, r.verified_at,
       EXISTS(SELECT 1 FROM payment_proofs p WHERE p.registration_id = r.id) AS has_proof
     FROM registrations r
     WHERE r.id = ?1`
  )
    .bind(id)
    .first();

  return json({
    success: true,
    registration: {
      ...updatedRow,
      has_proof: Boolean(updatedRow?.has_proof),
    },
  });
}

async function handleAdminUpdateSettings(request, env, slug) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return json({ error: 'Content-Type must be application/json.' }, 415);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON payload.' }, 400);
  }

  const existing = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug = ?1`
  )
    .bind(slug)
    .first();

  if (!existing) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const maxTeams =
    body.max_teams !== undefined ? Number(body.max_teams) : Number(existing.max_teams);
  if (!Number.isInteger(maxTeams) || maxTeams < 1 || maxTeams > 256) {
    return json({ error: 'max_teams must be an integer between 1 and 256.' }, 400);
  }

  const status =
    body.status !== undefined ? clean(body.status).toLowerCase() : existing.status;
  if (!VALID_TOURNAMENT_STATUSES.has(status)) {
    return json({ error: 'status must be open, closed, or completed.' }, 400);
  }

  const waitlistEnabled =
    body.waitlist_enabled !== undefined
      ? body.waitlist_enabled === true || Number(body.waitlist_enabled) === 1
        ? 1
        : 0
      : Number(existing.waitlist_enabled);

  const maxWaitlist =
    body.max_waitlist !== undefined ? Number(body.max_waitlist) : Number(existing.max_waitlist);
  if (!Number.isInteger(maxWaitlist) || maxWaitlist < 0 || maxWaitlist > 100) {
    return json({ error: 'max_waitlist must be an integer between 0 and 100.' }, 400);
  }

  const prizePoolLabel =
    body.prize_pool_label !== undefined
      ? clean(body.prize_pool_label).slice(0, 80)
      : existing.prize_pool_label;
  if (!prizePoolLabel) {
    return json({ error: 'prize_pool_label cannot be empty.' }, 400);
  }

  const entryFeeLabel =
    body.entry_fee_label !== undefined
      ? clean(body.entry_fee_label).slice(0, 80)
      : existing.entry_fee_label;
  if (!entryFeeLabel) {
    return json({ error: 'entry_fee_label cannot be empty.' }, 400);
  }

  const scheduleLabel =
    body.schedule_label !== undefined
      ? clean(body.schedule_label).slice(0, 120)
      : existing.schedule_label;
  if (!scheduleLabel) {
    return json({ error: 'schedule_label cannot be empty.' }, 400);
  }

  const name =
    body.name !== undefined ? clean(body.name).slice(0, 100) : existing.name;
  if (!name) return json({ error: 'name cannot be empty.' }, 400);

  const game =
    body.game !== undefined ? clean(body.game).slice(0, 60) : existing.game;
  if (!game) return json({ error: 'game cannot be empty.' }, 400);

  const mode =
    body.mode !== undefined ? clean(body.mode).slice(0, 80) : existing.mode;
  if (!mode) return json({ error: 'mode cannot be empty.' }, 400);

  const mapName =
    body.map_name !== undefined ? clean(body.map_name).slice(0, 80) : existing.map_name;
  if (!mapName) return json({ error: 'map_name cannot be empty.' }, 400);

  const posterUrl =
    body.poster_url !== undefined ? clean(body.poster_url).slice(0, 300) : existing.poster_url;
  if (!posterUrl) return json({ error: 'poster_url cannot be empty.' }, 400);

  const checkinLabel =
    body.checkin_label !== undefined ? clean(body.checkin_label).slice(0, 120) : existing.checkin_label;
  const streamLabel =
    body.stream_label !== undefined ? clean(body.stream_label).slice(0, 120) : existing.stream_label;
  const rulesSummary =
    body.rules_summary !== undefined ? clean(body.rules_summary).slice(0, 2000) : existing.rules_summary;

  let liveUrl = existing.live_url || '';
  if (body.live_url !== undefined) {
    const candidate = clean(body.live_url).slice(0, 500);
    if (candidate && !isValidHttpUrl(candidate)) {
      return json({ error: 'live_url must be a valid http:// or https:// URL.' }, 400);
    }
    liveUrl = candidate;
  }

  const winnerName =
    body.winner_name !== undefined ? clean(body.winner_name).slice(0, 120) : (existing.winner_name || '');
  const runnerUpName =
    body.runner_up_name !== undefined ? clean(body.runner_up_name).slice(0, 120) : (existing.runner_up_name || '');

  await env.DB.prepare(
    `UPDATE tournaments
     SET max_teams = ?2,
         status = ?3,
         waitlist_enabled = ?4,
         max_waitlist = ?5,
         prize_pool_label = ?6,
         entry_fee_label = ?7,
         schedule_label = ?8,
         name = ?9,
         game = ?10,
         mode = ?11,
         map_name = ?12,
         poster_url = ?13,
         checkin_label = ?14,
         stream_label = ?15,
         rules_summary = ?16,
         live_url = ?17,
         winner_name = ?18,
         runner_up_name = ?19
     WHERE slug = ?1`
  )
    .bind(
      slug,
      maxTeams,
      status,
      waitlistEnabled,
      maxWaitlist,
      prizePoolLabel,
      entryFeeLabel,
      scheduleLabel,
      name,
      game,
      mode,
      mapName,
      posterUrl,
      checkinLabel,
      streamLabel,
      rulesSummary,
      liveUrl,
      winnerName,
      runnerUpName
    )
    .run();

  const updatedRow = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug = ?1`
  )
    .bind(slug)
    .first();

  const formatted = formatTournamentRow(updatedRow);
  const warning =
    maxTeams < formatted.registered_count
      ? `Max teams lowered to ${maxTeams}, which is below the current ${formatted.registered_count} active registrations.`
      : null;

  return json({
    success: true,
    warning,
    tournament: formatted,
  });
}

async function handleAdminGetTournaments(env) {
  const { results } = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug != 'kdy-admin-trial-cup'
     ORDER BY t.sort_order ASC, t.created_at DESC`
  ).all();

  return json({
    tournaments: (results || []).map(formatTournamentRow),
  });
}

async function handleAdminUpdateLiveLink(request, env, slug) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return json({ error: 'Content-Type must be application/json.' }, 415);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON payload.' }, 400);
  }

  const existing = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug = ?1`
  )
    .bind(slug)
    .first();

  if (!existing) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const liveUrl = clean(body.live_url).slice(0, 500);
  if (liveUrl && !isValidHttpUrl(liveUrl)) {
    return json({ error: 'Live link must be a valid http:// or https:// URL.' }, 400);
  }

  const streamLabel =
    body.stream_label !== undefined
      ? clean(body.stream_label).slice(0, 120) || existing.stream_label
      : existing.stream_label;

  await env.DB.prepare(
    `UPDATE tournaments
     SET live_url = ?2,
         stream_label = ?3
     WHERE slug = ?1`
  )
    .bind(slug, liveUrl, streamLabel)
    .run();

  const updatedRow = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug = ?1`
  )
    .bind(slug)
    .first();

  return json({
    success: true,
    tournament: formatTournamentRow(updatedRow),
  });
}

async function handleGetMedia(env) {
  const { results } = await env.DB.prepare(
    `SELECT
       m.id, m.title, m.media_type, m.url, m.thumbnail_url,
       m.tournament_slug, m.description, m.is_featured, m.created_at,
       t.name AS tournament_name
     FROM media_items m
     LEFT JOIN tournaments t ON t.slug = m.tournament_slug
     ORDER BY m.is_featured DESC, m.id DESC`
  ).all();

  return json({
    media: results || [],
  });
}

async function handleAdminCreateMedia(request, env) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return json({ error: 'Content-Type must be application/json.' }, 415);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON payload.' }, 400);
  }

  const title = clean(body.title).slice(0, 140);
  if (!title) {
    return json({ error: 'Media title is required.' }, 400);
  }

  const mediaType = clean(body.media_type || 'video').toLowerCase();
  if (!VALID_MEDIA_TYPES.has(mediaType)) {
    return json({ error: 'media_type must be video, highlight, image, or stream.' }, 400);
  }

  const url = clean(body.url);
  if (!url) {
    return json({ error: 'Media URL or uploaded image is required.' }, 400);
  }
  const isDataImg = DATA_URL_REGEX.test(url);
  if (!isDataImg && !isValidHttpUrl(url)) {
    return json({ error: 'Media URL must be a valid http:// or https:// URL.' }, 400);
  }
  if (isDataImg && url.length > 600000) {
    return json({ error: 'Uploaded image is too large. Please use a smaller image.' }, 400);
  }

  const thumbnailUrl = clean(body.thumbnail_url).slice(0, 600000);
  if (thumbnailUrl && !DATA_URL_REGEX.test(thumbnailUrl) && !isValidHttpUrl(thumbnailUrl)) {
    return json({ error: 'Thumbnail URL must be a valid http:// or https:// URL.' }, 400);
  }

  const tournamentSlug = clean(body.tournament_slug) || null;
  if (tournamentSlug && !SLUG_REGEX.test(tournamentSlug)) {
    return json({ error: 'Invalid tournament_slug.' }, 400);
  }

  const description = clean(body.description).slice(0, 400);
  const isFeatured = body.is_featured === true || Number(body.is_featured) === 1 ? 1 : 0;

  const insertRes = await env.DB.prepare(
    `INSERT INTO media_items (title, media_type, url, thumbnail_url, tournament_slug, description, is_featured)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
  )
    .bind(title, mediaType, url, thumbnailUrl, tournamentSlug, description, isFeatured)
    .run();

  const newId = insertRes?.meta?.last_row_id;
  const created = await env.DB.prepare(
    `SELECT
       m.id, m.title, m.media_type, m.url, m.thumbnail_url,
       m.tournament_slug, m.description, m.is_featured, m.created_at,
       t.name AS tournament_name
     FROM media_items m
     LEFT JOIN tournaments t ON t.slug = m.tournament_slug
     WHERE m.id = ?1`
  )
    .bind(newId)
    .first();

  return json({ success: true, item: created }, 201);
}

async function handleAdminDeleteMedia(env, id) {
  const existing = await env.DB.prepare('SELECT id FROM media_items WHERE id = ?1')
    .bind(id)
    .first();
  if (!existing) {
    return json({ error: 'Media item not found.' }, 404);
  }
  await env.DB.prepare('DELETE FROM media_items WHERE id = ?1').bind(id).run();
  return json({ success: true, deletedId: id });
}

async function handleGetTournamentResults(env, slug) {
  if (HIDDEN_SLUGS.has(slug)) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const row = await env.DB.prepare(
    `${TOURNAMENT_SELECT}
     WHERE t.slug = ?1
       AND t.status != 'hidden'
       AND t.slug != 'kdy-admin-trial-cup'`
  )
    .bind(slug)
    .first();

  if (!row) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  const { results: screenshots } = await env.DB.prepare(
    `SELECT id, tournament_slug, title, image_url, sort_order, created_at
     FROM tournament_screenshots
     WHERE tournament_slug = ?1
     ORDER BY sort_order ASC, id ASC`
  )
    .bind(slug)
    .all();

  return json({
    tournament: formatTournamentRow(row),
    screenshots: screenshots || [],
  });
}

async function handleAdminCreateScreenshot(request, env, slug) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return json({ error: 'Screenshot payload is too large (max ~750 KB).' }, 413);
  }

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return json({ error: 'Content-Type must be application/json.' }, 415);
  }

  const existing = await env.DB.prepare('SELECT slug FROM tournaments WHERE slug = ?1')
    .bind(slug)
    .first();
  if (!existing) {
    return json({ error: 'Tournament not found.' }, 404);
  }

  let body;
  try {
    const rawText = await request.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return json({ error: 'Screenshot payload is too large.' }, 413);
    }
    body = JSON.parse(rawText);
  } catch {
    return json({ error: 'Invalid JSON payload.' }, 400);
  }

  const title = clean(body.title).slice(0, 120);
  const rawImage = clean(body.image_url);
  if (!rawImage) {
    return json({ error: 'Screenshot image is required.' }, 400);
  }

  let finalImageUrl = '';
  if (rawImage.startsWith('data:image/')) {
    const validated = validateBase64Image(rawImage);
    if (!validated) {
      return json({ error: 'Invalid or oversized screenshot image (max 380 KB, JPG/PNG/WebP).' }, 400);
    }
    finalImageUrl = validated.data_url;
  } else if (rawImage.startsWith('/') || isValidHttpUrl(rawImage)) {
    finalImageUrl = rawImage.slice(0, 500);
  } else {
    return json({ error: 'Screenshot must be an uploaded image, /path, or http(s) URL.' }, 400);
  }

  const inserted = await env.DB.prepare(
    `INSERT INTO tournament_screenshots (tournament_slug, title, image_url)
     VALUES (?1, ?2, ?3)
     RETURNING id, tournament_slug, title, image_url, sort_order, created_at`
  )
    .bind(slug, title, finalImageUrl)
    .first();

  return json({ success: true, screenshot: inserted }, 201);
}

async function handleAdminDeleteScreenshot(env, slug, id) {
  const result = await env.DB.prepare(
    `DELETE FROM tournament_screenshots
     WHERE id = ?1 AND tournament_slug = ?2`
  )
    .bind(id, slug)
    .run();

  if ((result?.meta?.changes ?? 0) === 0) {
    return json({ error: 'Screenshot not found.' }, 404);
  }

  return json({ success: true });
}

async function handleApi(request, env, url, ctx) {
  if (!env.DB) {
    return json({ error: 'Database binding (DB) is not configured.' }, 500);
  }

  await ensureExtendedSchema(env);

  const path = url.pathname;
  const method = request.method.toUpperCase();

  // Public routes
  if (path === '/api/tournaments') {
    if (method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
    return handleGetTournaments(env);
  }

  if (path === '/api/media') {
    if (method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
    return handleGetMedia(env);
  }

  const singleMatch = path.match(/^\/api\/tournaments\/([^/]+)$/);
  if (singleMatch) {
    const slug = singleMatch[1];
    if (!SLUG_REGEX.test(slug)) return json({ error: 'Invalid tournament slug.' }, 400);
    if (method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
    return handleGetTournament(env, slug);
  }

  const teamsMatch = path.match(/^\/api\/tournaments\/([^/]+)\/teams$/);
  if (teamsMatch) {
    const slug = teamsMatch[1];
    if (!SLUG_REGEX.test(slug)) return json({ error: 'Invalid tournament slug.' }, 400);
    if (method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
    return handleGetTournamentTeams(env, slug);
  }

  const resultsMatch = path.match(/^\/api\/tournaments\/([^/]+)\/results$/);
  if (resultsMatch) {
    const slug = resultsMatch[1];
    if (!SLUG_REGEX.test(slug)) return json({ error: 'Invalid tournament slug.' }, 400);
    if (method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
    return handleGetTournamentResults(env, slug);
  }

  const registerMatch = path.match(/^\/api\/tournaments\/([^/]+)\/register$/);
  if (registerMatch) {
    const slug = registerMatch[1];
    if (!SLUG_REGEX.test(slug)) return json({ error: 'Invalid tournament slug.' }, 400);
    if (method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    return handleRegister(request, env, slug, ctx);
  }

  // Admin routes
  if (path.startsWith('/api/admin/')) {
    const auth = verifyAdmin(request, env);
    if (!auth.ok) return auth.response;

    if (path === '/api/admin/tournaments') {
      if (method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
      return handleAdminGetTournaments(env);
    }

    if (path === '/api/admin/media') {
      if (method === 'GET') return handleGetMedia(env);
      if (method === 'POST') return handleAdminCreateMedia(request, env);
      return json({ error: 'Method not allowed.' }, 405);
    }

    const adminMediaDeleteMatch = path.match(/^\/api\/admin\/media\/(\d+)$/);
    if (adminMediaDeleteMatch) {
      const id = Number(adminMediaDeleteMatch[1]);
      if (method !== 'DELETE') return json({ error: 'Method not allowed.' }, 405);
      return handleAdminDeleteMedia(env, id);
    }

    const adminLiveLinkMatch = path.match(/^\/api\/admin\/tournaments\/([^/]+)\/live-link$/);
    if (adminLiveLinkMatch) {
      const slug = adminLiveLinkMatch[1];
      if (!SLUG_REGEX.test(slug)) return json({ error: 'Invalid tournament slug.' }, 400);
      if (method !== 'PATCH') return json({ error: 'Method not allowed.' }, 405);
      return handleAdminUpdateLiveLink(request, env, slug);
    }

    const adminRegsMatch = path.match(/^\/api\/admin\/tournaments\/([^/]+)\/registrations$/);
    if (adminRegsMatch) {
      const slug = adminRegsMatch[1];
      if (!SLUG_REGEX.test(slug)) return json({ error: 'Invalid tournament slug.' }, 400);
      if (method === 'GET') return handleAdminGetRegistrations(env, slug);
      if (method === 'POST') return handleAdminCreateRegistration(request, env, slug, ctx);
      return json({ error: 'Method not allowed.' }, 405);
    }

    const adminSettingsMatch = path.match(/^\/api\/admin\/tournaments\/([^/]+)\/settings$/);
    if (adminSettingsMatch) {
      const slug = adminSettingsMatch[1];
      if (!SLUG_REGEX.test(slug)) return json({ error: 'Invalid tournament slug.' }, 400);
      if (method !== 'PATCH') return json({ error: 'Method not allowed.' }, 405);
      return handleAdminUpdateSettings(request, env, slug);
    }

    const adminScreenshotsMatch = path.match(/^\/api\/admin\/tournaments\/([^/]+)\/screenshots$/);
    if (adminScreenshotsMatch) {
      const slug = adminScreenshotsMatch[1];
      if (!SLUG_REGEX.test(slug)) return json({ error: 'Invalid tournament slug.' }, 400);
      if (method === 'POST') return handleAdminCreateScreenshot(request, env, slug);
      return json({ error: 'Method not allowed.' }, 405);
    }

    const adminScreenshotDeleteMatch = path.match(/^\/api\/admin\/tournaments\/([^/]+)\/screenshots\/(\d+)$/);
    if (adminScreenshotDeleteMatch) {
      const slug = adminScreenshotDeleteMatch[1];
      const id = Number(adminScreenshotDeleteMatch[2]);
      if (!SLUG_REGEX.test(slug)) return json({ error: 'Invalid tournament slug.' }, 400);
      if (method !== 'DELETE') return json({ error: 'Method not allowed.' }, 405);
      return handleAdminDeleteScreenshot(env, slug, id);
    }

    const adminProofMatch = path.match(/^\/api\/admin\/registrations\/(\d+)\/proof$/);
    if (adminProofMatch) {
      const id = Number(adminProofMatch[1]);
      if (method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
      return handleAdminGetProof(env, id);
    }

    const adminStatusMatch = path.match(/^\/api\/admin\/registrations\/(\d+)\/status$/);
    if (adminStatusMatch) {
      const id = Number(adminStatusMatch[1]);
      if (method !== 'PATCH') return json({ error: 'Method not allowed.' }, 405);
      return handleAdminUpdateStatus(request, env, id);
    }

    const adminRegEditMatch = path.match(/^\/api\/admin\/registrations\/(\d+)$/);
    if (adminRegEditMatch) {
      const id = Number(adminRegEditMatch[1]);
      if (method !== 'PATCH') return json({ error: 'Method not allowed.' }, 405);
      return handleAdminUpdateRegistration(request, env, id);
    }
  }

  return json({ error: 'API route not found.' }, 404);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      return await handleApi(request, env, url, ctx);
    } catch (err) {
      console.error(err);
      return json({ error: 'Internal server error. Please try again.' }, 500);
    }
  },
};
