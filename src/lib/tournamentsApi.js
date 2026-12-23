export function getTournamentPoster(tournament) {
  if (!tournament) return null;
  return tournament.poster_url || null;
}

export class ApiError extends Error {
  constructor(message, status = 500, fieldErrors = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function parseJsonResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new ApiError(
      "API unavailable — run locally with 'npx wrangler dev' or test on your live Cloudflare URL.",
      response.status || 503
    );
  }

  const data = await response.json();
  if (!response.ok) {
    throw new ApiError(
      data?.error || `Request failed with status ${response.status}.`,
      response.status,
      data?.fieldErrors || null
    );
  }

  return data;
}

export async function fetchTournaments({ signal } = {}) {
  const response = await fetch('/api/tournaments', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  return parseJsonResponse(response);
}

export async function fetchTournament(slug, { signal } = {}) {
  const response = await fetch(`/api/tournaments/${encodeURIComponent(slug)}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  return parseJsonResponse(response);
}

export async function fetchTournamentTeams(slug, { signal } = {}) {
  const response = await fetch(
    `/api/tournaments/${encodeURIComponent(slug)}/teams`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    }
  );
  return parseJsonResponse(response);
}

export async function registerTeam(slug, payload) {
  const response = await fetch(
    `/api/tournaments/${encodeURIComponent(slug)}/register`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonResponse(response);
}

// ===== Protected Admin API =====

export async function adminFetchRegistrations(slug, adminSecret, { signal } = {}) {
  const response = await fetch(
    `/api/admin/tournaments/${encodeURIComponent(slug)}/registrations`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${adminSecret}`,
      },
      signal,
    }
  );
  return parseJsonResponse(response);
}

export async function adminCreateRegistration(slug, payload, adminSecret) {
  const response = await fetch(
    `/api/admin/tournaments/${encodeURIComponent(slug)}/registrations`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${adminSecret}`,
      },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonResponse(response);
}

export async function adminFetchProof(id, adminSecret, { signal } = {}) {
  const response = await fetch(`/api/admin/registrations/${id}/proof`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${adminSecret}`,
    },
    signal,
  });
  return parseJsonResponse(response);
}

export async function adminUpdateRegistrationStatus(id, payload, adminSecret) {
  const response = await fetch(`/api/admin/registrations/${id}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${adminSecret}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(response);
}

export async function adminUpdateRegistration(id, payload, adminSecret) {
  const response = await fetch(`/api/admin/registrations/${id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${adminSecret}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(response);
}

export async function adminUpdateTournamentSettings(slug, payload, adminSecret) {
  const response = await fetch(
    `/api/admin/tournaments/${encodeURIComponent(slug)}/settings`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${adminSecret}`,
      },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonResponse(response);
}

const istFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

export function formatUtcToIst(value) {
  if (!value || typeof value !== 'string') return '—';
  const normalized = value.includes('T')
    ? value
    : `${value.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return `${istFormatter.format(date)} IST`;
}
