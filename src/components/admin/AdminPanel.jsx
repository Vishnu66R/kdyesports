import { useCallback, useEffect, useMemo, useState } from 'react';
import { getTournamentResultPosters, PAYMENT_CONFIG } from '../../config/tournamentConfig';
import { compressScreenshot } from '../../lib/compressScreenshot';
import {
  adminAddTournamentScreenshot,
  adminDeleteTournamentScreenshot,
  adminFetchMedia,
  adminFetchProof,
  adminFetchRegistrations,
  adminFetchTournaments,
  adminUpdateRegistrationStatus,
  adminUpdateTournamentSettings,
  formatUtcToIst,
  getTournamentPoster,
} from '../../lib/tournamentsApi';
import PosterImage from '../tournaments/PosterImage';
import AddMediaTab from './AddMediaTab';
import AddTeamWhatsappModal from './AddTeamWhatsappModal';
import EditTeamModal from './EditTeamModal';
import LiveLinkTab from './LiveLinkTab';

const SESSION_KEY = 'kdy_admin_secret';

const FILTER_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'waitlist', label: 'Waitlist' },
  { key: 'rejected', label: 'Rejected' },
];

function getStatusPillClass(status) {
  if (status === 'confirmed' || status === 'open') return 'kdy-pill-open';
  if (status === 'pending') return 'kdy-pill-pending';
  if (status === 'waitlist') return 'kdy-pill-waitlist';
  return 'kdy-pill-closed';
}

function escapeCsvCell(val) {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildWhatsappUrl(reg, tournamentOrName) {
  const tournamentName =
    typeof tournamentOrName === 'string'
      ? tournamentOrName
      : tournamentOrName?.name || 'BGMI Winter Clash 2026';
  const scheduleLabel =
    typeof tournamentOrName === 'object' && tournamentOrName?.schedule_label
      ? ` (${tournamentOrName.schedule_label})`
      : '';
  const groupPart = PAYMENT_CONFIG.whatsappGroupLink
    ? `\n\nJoin our official tournament WhatsApp group here: ${PAYMENT_CONFIG.whatsappGroupLink}`
    : '';
  const text =
    `Hi ${reg.igl_name}! Your team *${reg.team_name}* (${reg.reg_code}) has been verified for *${tournamentName}*${scheduleLabel} by KDY Esports. ` +
    `We will share your slot number, match schedule, bracket, and Room ID/Pass here shortly.${groupPart}`;
  return `https://wa.me/91${reg.whatsapp_number}?text=${encodeURIComponent(text)}`;
}

function buildSettingsForm(t) {
  return {
    name: t?.name || '',
    game: t?.game || '',
    mode: t?.mode || '',
    map_name: t?.map_name || '',
    poster_url: t?.poster_url || '',
    max_teams: t?.max_teams ?? 24,
    status: t?.status || 'open',
    waitlist_enabled: t?.waitlist_enabled === 1,
    max_waitlist: t?.max_waitlist ?? 12,
    prize_pool_label: t?.prize_pool_label || '',
    entry_fee_label: t?.entry_fee_label || '',
    schedule_label: t?.schedule_label || '',
    checkin_label: t?.checkin_label || '',
    stream_label: t?.stream_label || '',
    live_url: t?.live_url || '',
    winner_name: t?.winner_name || '',
    runner_up_name: t?.runner_up_name || '',
    rules_summary: t?.rules_summary || '',
  };
}

export default function AdminPanel() {
  const [secretInput, setSecretInput] = useState('');
  const [adminSecret, setAdminSecret] = useState(() => sessionStorage.getItem(SESSION_KEY) || '');
  const [authError, setAuthError] = useState('');
  const [authenticating, setAuthenticating] = useState(false);

  const [activeTab, setActiveTab] = useState('tournaments'); // 'tournaments' | 'live' | 'media'
  const [tournaments, setTournaments] = useState([]);
  const [mediaItems, setMediaItems] = useState([]);
  const [selectedSlug, setSelectedSlug] = useState(null);

  const [tournament, setTournament] = useState(null);
  const [registrations, setRegistrations] = useState([]);
  const [screenshots, setScreenshots] = useState([]);
  const [screenshotTitle, setScreenshotTitle] = useState('');
  const [uploadingScreenshot, setUploadingScreenshot] = useState(false);
  const [deletingScreenshotId, setDeletingScreenshotId] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadingTournamentDetail, setLoadingTournamentDetail] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const [settingsForm, setSettingsForm] = useState(() => buildSettingsForm(null));
  const [savingSettings, setSavingSettings] = useState(false);

  const [statusFilter, setStatusFilter] = useState('all');
  const [updatingId, setUpdatingId] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingReg, setEditingReg] = useState(null);
  const [proofModal, setProofModal] = useState(null);

  const handleAuthFailure = useCallback((err) => {
    sessionStorage.removeItem(SESSION_KEY);
    setAdminSecret('');
    setAuthError(err?.message || 'Unauthorised admin access.');
  }, []);

  const loadOverview = useCallback(
    async (secretToUse) => {
      setLoadingData(true);
      setActionError('');
      try {
        const [tRes, mRes] = await Promise.all([
          adminFetchTournaments(secretToUse),
          adminFetchMedia(secretToUse),
        ]);
        const list = tRes?.tournaments || [];
        setTournaments(list);
        setMediaItems(mRes?.media || []);
        return true;
      } catch (err) {
        if (err?.status === 401 || err?.status === 503) {
          handleAuthFailure(err);
        } else {
          setActionError(err?.message || 'Failed to load admin data.');
        }
        return false;
      } finally {
        setLoadingData(false);
      }
    },
    [handleAuthFailure]
  );

  const loadTournamentDetail = useCallback(
    async (slug, secretToUse) => {
      if (!slug || !secretToUse) return;
      setLoadingTournamentDetail(true);
      setActionError('');
      try {
        const data = await adminFetchRegistrations(slug, secretToUse);
        setTournament(data.tournament);
        setRegistrations(data.registrations || []);
        setScreenshots(data.screenshots || []);
        setSettingsForm(buildSettingsForm(data.tournament));
        setTournaments((prev) =>
          prev.map((item) => (item.slug === data.tournament.slug ? data.tournament : item))
        );
      } catch (err) {
        if (err?.status === 401 || err?.status === 503) {
          handleAuthFailure(err);
        } else {
          setActionError(err?.message || 'Failed to load tournament details.');
        }
      } finally {
        setLoadingTournamentDetail(false);
      }
    },
    [handleAuthFailure]
  );

  useEffect(() => {
    if (adminSecret) {
      loadOverview(adminSecret);
    }
  }, [adminSecret, loadOverview]);

  useEffect(() => {
    if (adminSecret && selectedSlug) {
      loadTournamentDetail(selectedSlug, adminSecret);
    }
  }, [adminSecret, selectedSlug, loadTournamentDetail]);

  const handleLogin = async (e) => {
    e.preventDefault();
    const trimmed = secretInput.trim();
    if (!trimmed) {
      setAuthError('Please enter your Admin Secret.');
      return;
    }
    setAuthenticating(true);
    setAuthError('');
    const ok = await loadOverview(trimmed);
    if (ok) {
      sessionStorage.setItem(SESSION_KEY, trimmed);
      setAdminSecret(trimmed);
      setSecretInput('');
    }
    setAuthenticating(false);
  };

  const handleLogout = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setAdminSecret('');
    setTournaments([]);
    setMediaItems([]);
    setSelectedSlug(null);
    setTournament(null);
    setRegistrations([]);
  };

  const handleRefreshAll = async () => {
    await loadOverview(adminSecret);
    if (selectedSlug) {
      await loadTournamentDetail(selectedSlug, adminSecret);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!selectedSlug) return;
    setSavingSettings(true);
    setActionError('');
    setActionSuccess('');
    try {
      const res = await adminUpdateTournamentSettings(
        selectedSlug,
        {
          name: settingsForm.name,
          game: settingsForm.game,
          mode: settingsForm.mode,
          map_name: settingsForm.map_name,
          poster_url: settingsForm.poster_url,
          max_teams: Number(settingsForm.max_teams),
          status: settingsForm.status,
          waitlist_enabled: settingsForm.waitlist_enabled ? 1 : 0,
          max_waitlist: Number(settingsForm.max_waitlist),
          prize_pool_label: settingsForm.prize_pool_label,
          entry_fee_label: settingsForm.entry_fee_label,
          schedule_label: settingsForm.schedule_label,
          checkin_label: settingsForm.checkin_label,
          stream_label: settingsForm.stream_label,
          live_url: settingsForm.live_url,
          winner_name: settingsForm.winner_name,
          runner_up_name: settingsForm.runner_up_name,
          rules_summary: settingsForm.rules_summary,
        },
        adminSecret
      );
      setTournament(res.tournament);
      setTournaments((prev) =>
        prev.map((item) => (item.slug === res.tournament.slug ? res.tournament : item))
      );
      setSettingsForm(buildSettingsForm(res.tournament));
      setActionSuccess(res.warning ? `Saved! Note: ${res.warning}` : 'Tournament updated successfully.');
    } catch (err) {
      setActionError(err?.message || 'Failed to save tournament settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleScreenshotUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedSlug) return;
    setUploadingScreenshot(true);
    setActionError('');
    setActionSuccess('');
    try {
      const compressed = await compressScreenshot(file);
      const title = screenshotTitle.trim() || file.name.replace(/\.[^.]+$/, '');
      const res = await adminAddTournamentScreenshot(
        selectedSlug,
        { title, image_url: compressed.dataUrl },
        adminSecret
      );
      if (res?.screenshot) {
        setScreenshots((prev) => [...prev, res.screenshot]);
      }
      setScreenshotTitle('');
      setActionSuccess('Screenshot uploaded successfully.');
    } catch (err) {
      setActionError(err?.message || 'Failed to upload screenshot.');
    } finally {
      setUploadingScreenshot(false);
    }
  };

  const handleDeleteScreenshot = async (id) => {
    if (!selectedSlug) return;
    setDeletingScreenshotId(id);
    setActionError('');
    setActionSuccess('');
    try {
      await adminDeleteTournamentScreenshot(selectedSlug, id, adminSecret);
      setScreenshots((prev) => prev.filter((item) => item.id !== id));
      setActionSuccess('Screenshot deleted.');
    } catch (err) {
      setActionError(err?.message || 'Failed to delete screenshot.');
    } finally {
      setDeletingScreenshotId(null);
    }
  };

  const handleStatusChange = async (reg, nextStatus) => {
    setUpdatingId(reg.id);
    setActionError('');
    setActionSuccess('');
    try {
      await adminUpdateRegistrationStatus(reg.id, { status: nextStatus }, adminSecret);
      setActionSuccess(`${reg.team_name} (${reg.reg_code}) updated to ${nextStatus.toUpperCase()}.`);
      await loadTournamentDetail(selectedSlug, adminSecret);
    } catch (err) {
      setActionError(err?.message || 'Failed to update registration status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleViewProof = async (reg) => {
    setProofModal({ reg, loading: true, error: '', proof: null, zoomed: false });
    try {
      const proof = await adminFetchProof(reg.id, adminSecret);
      setProofModal({ reg, loading: false, error: '', proof, zoomed: false });
    } catch (err) {
      setProofModal({
        reg,
        loading: false,
        error: err?.message || 'Failed to load payment screenshot.',
        proof: null,
        zoomed: false,
      });
    }
  };

  const handleExportCsv = () => {
    if (!selectedSlug) return;
    const headers = [
      'ID',
      'Reg Code',
      'Team Name',
      'Team Tag',
      'IGL Full Name',
      'WhatsApp Number',
      'IGL IGN',
      'IGL UID',
      'Player 2 IGN',
      'Player 2 UID',
      'Sub IGN',
      'Sub UID',
      'Payment UTR',
      'Status',
      'Registered At (IST)',
      'Verified At (IST)',
    ];

    const rows = registrations.map((r) => [
      r.id,
      r.reg_code,
      r.team_name,
      r.team_tag || '',
      r.igl_name,
      r.whatsapp_number,
      r.igl_ign || '',
      r.igl_uid || '',
      r.player2_ign || '',
      r.player2_uid || '',
      r.sub_ign || '',
      r.sub_uid || '',
      r.payment_utr || '',
      r.status,
      formatUtcToIst(r.registered_at),
      r.verified_at ? formatUtcToIst(r.verified_at) : '',
    ]);

    const csvContent = [headers, ...rows]
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedSlug}-registrations.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const filteredRegistrations = useMemo(() => {
    if (statusFilter === 'all') return registrations;
    if (statusFilter === 'rejected') {
      return registrations.filter((r) =>
        ['rejected', 'cancelled', 'disqualified'].includes(r.status)
      );
    }
    return registrations.filter((r) => r.status === statusFilter);
  }, [registrations, statusFilter]);

  const liveCount = useMemo(
    () => tournaments.filter((t) => Boolean(t.live_url)).length,
    [tournaments]
  );

  if (!adminSecret) {
    return (
      <div className="kdy-admin-wrap" style={{ maxWidth: '460px', marginTop: '3rem' }}>
        <div className="kdy-admin-card">
          <div style={{ marginBottom: '1rem' }}>
            <a href="/" style={{ color: '#d4af37', fontSize: '0.88rem' }}>
              ← Back to KDY Esports
            </a>
          </div>
          <h2 className="kdy-text-gold-metal" style={{ fontSize: '1.6rem', marginBottom: '0.4rem' }}>
            ADMIN PAGE
          </h2>
          <p style={{ color: '#a1a1aa', fontSize: '0.9rem', marginBottom: '1.25rem' }}>
            Enter your Worker <code>ADMIN_SECRET</code> to manage tournaments, live links, and media.
          </p>

          {authError && (
            <div className="kdy-form-banner-error" role="alert">
              {authError}
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div className="kdy-field" style={{ marginBottom: '1rem' }}>
              <label htmlFor="admin_secret">Admin Secret</label>
              <input
                id="admin_secret"
                type="password"
                autoComplete="current-password"
                placeholder="Enter ADMIN_SECRET"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
              />
            </div>
            <button type="submit" className="kdy-btn-gold" style={{ width: '100%' }} disabled={authenticating}>
              {authenticating ? 'Verifying...' : 'Unlock Admin Panel'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="kdy-admin-wrap">
      {/* Top Admin Bar */}
      <div className="kdy-admin-topbar">
        <div>
          <a href="/" style={{ color: '#d4af37', fontSize: '0.88rem' }}>
            ← Back to Public Site
          </a>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
            <h1 className="kdy-text-gold-metal" style={{ fontSize: '2rem', letterSpacing: '0.04em' }}>
              ADMIN PAGE
            </h1>
            <span className="kdy-pill kdy-pill-gold">KDY ESPORTS</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="kdy-btn-outline kdy-btn-sm"
            onClick={handleRefreshAll}
            disabled={loadingData || loadingTournamentDetail}
          >
            {loadingData || loadingTournamentDetail ? 'Refreshing...' : 'Refresh'}
          </button>
          <button type="button" className="kdy-btn-crimson kdy-btn-sm" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </div>

      {/* Primary Admin Navigation: TOURNAMENTS | LIVE LINK | ADD MEDIA */}
      <nav className="kdy-admin-nav" aria-label="Admin sections">
        <button
          type="button"
          className={`kdy-admin-nav-btn ${activeTab === 'tournaments' ? 'is-active' : ''}`}
          onClick={() => {
            setActiveTab('tournaments');
            setActionError('');
            setActionSuccess('');
          }}
        >
          <span>TOURNAMENTS</span>
          <span className="kdy-admin-nav-count">{tournaments.length}</span>
        </button>

        <button
          type="button"
          className={`kdy-admin-nav-btn ${activeTab === 'live' ? 'is-active' : ''}`}
          onClick={() => {
            setActiveTab('live');
            setActionError('');
            setActionSuccess('');
          }}
        >
          <span>LIVE LINK</span>
          <span className={`kdy-admin-nav-count ${liveCount > 0 ? 'is-live' : ''}`}>
            {liveCount > 0 ? `${liveCount} LIVE` : '0'}
          </span>
        </button>

        <button
          type="button"
          className={`kdy-admin-nav-btn ${activeTab === 'media' ? 'is-active' : ''}`}
          onClick={() => {
            setActiveTab('media');
            setActionError('');
            setActionSuccess('');
          }}
        >
          <span>ADD MEDIA</span>
          <span className="kdy-admin-nav-count">{mediaItems.length}</span>
        </button>
      </nav>

      {/* Banners */}
      {actionError && (
        <div className="kdy-form-banner-error" role="alert">
          {actionError}
        </div>
      )}
      {actionSuccess && (
        <div
          style={{
            background: 'rgba(34, 197, 94, 0.14)',
            border: '1px solid rgba(74, 222, 128, 0.45)',
            color: '#bbf7d0',
            padding: '0.8rem 1rem',
            borderRadius: '8px',
            marginBottom: '1rem',
            fontSize: '0.9rem',
          }}
        >
          {actionSuccess}
        </div>
      )}

      {/* TAB 1: TOURNAMENTS */}
      {activeTab === 'tournaments' && (
        <>
          {!selectedSlug ? (
            <div className="kdy-admin-card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                  marginBottom: '1rem',
                }}
              >
                <div>
                  <div className="kdy-form-section-title" style={{ marginBottom: '0.2rem' }}>
                    All Tournaments
                  </div>
                  <p style={{ color: '#a1a1aa', fontSize: '0.88rem' }}>
                    Select a tournament to edit its details, schedule, slots, or manage team registrations.
                  </p>
                </div>
              </div>

              {loadingData && tournaments.length === 0 ? (
                <div className="kdy-empty-state">Loading tournaments...</div>
              ) : tournaments.length === 0 ? (
                <div className="kdy-empty-state">No tournaments found in database.</div>
              ) : (
                <div className="kdy-admin-tgrid">
                  {tournaments.map((t) => {
                    const max = Number(t.max_teams || 0);
                    const reg = Number(t.registered_count || 0);
                    const pct = max > 0 ? Math.min(100, Math.round((reg / max) * 100)) : 0;
                    return (
                      <div key={t.slug} className="kdy-admin-tcard">
                        <div className="kdy-admin-tcard-head">
                          <div className="kdy-admin-tcard-poster">
                            <PosterImage src={getTournamentPoster(t)} alt={t.name} />
                          </div>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
                              <span className={`kdy-pill ${getStatusPillClass(t.status)}`}>
                                {t.status.toUpperCase()}
                              </span>
                              {t.live_url && (
                                <span className="kdy-live-pill">
                                  <span className="kdy-live-dot" aria-hidden="true" />
                                  LIVE
                                </span>
                              )}
                            </div>
                            <h3 style={{ fontSize: '1.08rem', color: '#f4f5f7', lineHeight: 1.25 }}>
                              {t.name}
                            </h3>
                            <div style={{ color: '#a1a1aa', fontSize: '0.8rem', marginTop: '0.2rem' }}>
                              {t.game} • {t.mode} • {t.map_name}
                            </div>
                          </div>
                        </div>

                        <div style={{ fontSize: '0.82rem', color: '#d4d4d8', marginTop: '0.75rem' }}>
                          <div>{t.schedule_label}</div>
                          <div style={{ color: '#d4af37', marginTop: '0.2rem' }}>
                            Prize: {t.prize_pool_label} • Fee: {t.entry_fee_label}
                          </div>
                        </div>

                        <div className="kdy-progress-wrap" style={{ marginTop: '0.75rem', marginBottom: '0.85rem' }}>
                          <div className="kdy-progress-header" style={{ fontSize: '0.78rem' }}>
                            <span>Slots Filled</span>
                            <strong>
                              {reg} / {max} ({t.confirmed_count} verified)
                            </strong>
                          </div>
                          <div className="kdy-progress-track">
                            <div className="kdy-progress-fill" style={{ width: `${pct}%` }} />
                          </div>
                        </div>

                        <button
                          type="button"
                          className="kdy-btn-gold kdy-btn-sm"
                          style={{ width: '100%' }}
                          onClick={() => {
                            setSelectedSlug(t.slug);
                            setStatusFilter('all');
                            setActionError('');
                            setActionSuccess('');
                          }}
                        >
                          Edit & Manage Teams →
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Selected Tournament Sub-bar */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                  marginBottom: '1rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="kdy-btn-outline kdy-btn-sm"
                    onClick={() => {
                      setSelectedSlug(null);
                      setTournament(null);
                      setRegistrations([]);
                      setActionError('');
                      setActionSuccess('');
                    }}
                  >
                    ← All Tournaments
                  </button>

                  <select
                    aria-label="Switch tournament"
                    value={selectedSlug}
                    onChange={(e) => {
                      setSelectedSlug(e.target.value);
                      setStatusFilter('all');
                      setActionError('');
                      setActionSuccess('');
                    }}
                    style={{
                      background: 'rgba(10, 11, 17, 0.9)',
                      border: '1px solid rgba(212, 175, 55, 0.35)',
                      color: '#f4f5f7',
                      borderRadius: '6px',
                      padding: '0.45rem 0.75rem',
                      fontSize: '0.88rem',
                    }}
                  >
                    {tournaments.map((t) => (
                      <option key={t.slug} value={t.slug}>
                        {t.name} ({t.status.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="kdy-btn-gold kdy-btn-sm"
                    onClick={() => setShowAddModal(true)}
                    disabled={!tournament}
                  >
                    + Add Team (WhatsApp)
                  </button>
                  <button
                    type="button"
                    className="kdy-btn-outline kdy-btn-sm"
                    onClick={handleExportCsv}
                    disabled={registrations.length === 0}
                  >
                    Export CSV
                  </button>
                </div>
              </div>

              {/* Edit Tournament Details & Settings */}
              <form className="kdy-admin-card" onSubmit={handleSaveSettings}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    marginBottom: '1rem',
                  }}
                >
                  <div className="kdy-form-section-title" style={{ marginBottom: 0 }}>
                    Edit Tournament — {tournament?.name || selectedSlug}
                  </div>
                  {tournament && (
                    <div style={{ fontSize: '0.88rem', color: '#d4d4d8' }}>
                      Active:{' '}
                      <strong style={{ color: '#d4af37' }}>
                        {tournament.registered_count} / {tournament.max_teams}
                      </strong>{' '}
                      ({tournament.confirmed_count} Verified • {tournament.pending_count} Pending •{' '}
                      {tournament.waitlist_count} Waitlist)
                    </div>
                  )}
                </div>

                <div
                  className="kdy-field-grid"
                  style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}
                >
                  <div className="kdy-field">
                    <label htmlFor="set_name">Tournament Name</label>
                    <input
                      id="set_name"
                      type="text"
                      value={settingsForm.name}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, name: e.target.value }))}
                      required
                    />
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_game">Game</label>
                    <input
                      id="set_game"
                      type="text"
                      value={settingsForm.game}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, game: e.target.value }))}
                      required
                    />
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_mode">Mode</label>
                    <input
                      id="set_mode"
                      type="text"
                      value={settingsForm.mode}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, mode: e.target.value }))}
                      required
                    />
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_map">Map</label>
                    <input
                      id="set_map"
                      type="text"
                      value={settingsForm.map_name}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, map_name: e.target.value }))}
                      required
                    />
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_status">Status</label>
                    <select
                      id="set_status"
                      value={settingsForm.status}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, status: e.target.value }))}
                    >
                      <option value="open">open</option>
                      <option value="closed">closed</option>
                      <option value="completed">completed</option>
                      <option value="hidden">hidden</option>
                    </select>
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_max_teams">Max Teams</label>
                    <input
                      id="set_max_teams"
                      type="number"
                      min={1}
                      max={256}
                      value={settingsForm.max_teams}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, max_teams: e.target.value }))}
                    />
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_waitlist">Waitlist Enabled</label>
                    <select
                      id="set_waitlist"
                      value={settingsForm.waitlist_enabled ? '1' : '0'}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, waitlist_enabled: e.target.value === '1' }))
                      }
                    >
                      <option value="1">Enabled (1)</option>
                      <option value="0">Disabled (0)</option>
                    </select>
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_max_waitlist">Max Waitlist</label>
                    <input
                      id="set_max_waitlist"
                      type="number"
                      min={0}
                      max={100}
                      value={settingsForm.max_waitlist}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, max_waitlist: e.target.value }))}
                    />
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_prize">Prize Pool Label</label>
                    <input
                      id="set_prize"
                      type="text"
                      value={settingsForm.prize_pool_label}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, prize_pool_label: e.target.value }))}
                    />
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_fee">Entry Fee Label</label>
                    <input
                      id="set_fee"
                      type="text"
                      value={settingsForm.entry_fee_label}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, entry_fee_label: e.target.value }))}
                    />
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_schedule">Schedule Label</label>
                    <input
                      id="set_schedule"
                      type="text"
                      value={settingsForm.schedule_label}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, schedule_label: e.target.value }))}
                    />
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_checkin">Check-in Label</label>
                    <input
                      id="set_checkin"
                      type="text"
                      value={settingsForm.checkin_label}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, checkin_label: e.target.value }))}
                    />
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_stream">Stream Label</label>
                    <input
                      id="set_stream"
                      type="text"
                      value={settingsForm.stream_label}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, stream_label: e.target.value }))}
                    />
                  </div>

                  <div className="kdy-field">
                    <label htmlFor="set_poster">Poster URL</label>
                    <input
                      id="set_poster"
                      type="text"
                      value={settingsForm.poster_url}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, poster_url: e.target.value }))}
                    />
                  </div>

                  <div className="kdy-field" style={{ gridColumn: '1 / -1' }}>
                    <label htmlFor="set_live_url">Live Stream URL (Optional)</label>
                    <input
                      id="set_live_url"
                      type="url"
                      placeholder="https://www.youtube.com/live/..."
                      value={settingsForm.live_url}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, live_url: e.target.value }))}
                    />
                  </div>

                  <div className="kdy-field" style={{ gridColumn: '1 / -1' }}>
                    <label htmlFor="set_rules">Rules Summary</label>
                    <textarea
                      id="set_rules"
                      rows={3}
                      value={settingsForm.rules_summary}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, rules_summary: e.target.value }))}
                    />
                  </div>
                </div>

                <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="kdy-btn-gold kdy-btn-sm" disabled={savingSettings}>
                    {savingSettings ? 'Saving...' : 'Save Tournament Changes'}
                  </button>
                </div>
              </form>

              {/* Completed Tournament Results: Winners, Runners-Up & Screenshots */}
              <div
                className="kdy-admin-card"
                style={
                  settingsForm.status === 'completed'
                    ? { borderColor: 'rgba(212, 175, 55, 0.55)' }
                    : undefined
                }
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    marginBottom: '0.85rem',
                  }}
                >
                  <div>
                    <div className="kdy-form-section-title" style={{ marginBottom: '0.2rem' }}>
                      Completed Tournament Results & Screenshots
                    </div>
                    <p style={{ color: '#a1a1aa', fontSize: '0.85rem' }}>
                      {settingsForm.status === 'completed'
                        ? 'Add the official Winners, Runners-Up, and match screenshots shown in "View Results" on the main website.'
                        : 'Set tournament status to "completed" above to publish these results on the main website.'}
                    </p>
                  </div>
                  <span
                    className={`kdy-pill ${
                      settingsForm.status === 'completed' ? 'kdy-pill-gold' : 'kdy-pill-slate'
                    }`}
                  >
                    {settingsForm.status === 'completed' ? 'PUBLISHED' : 'DRAFT'}
                  </span>
                </div>

                <form onSubmit={handleSaveSettings}>
                  <div
                    className="kdy-field-grid"
                    style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}
                  >
                    <div className="kdy-field">
                      <label htmlFor="set_winner_name">🏆 Winner / Champions Name</label>
                      <input
                        id="set_winner_name"
                        type="text"
                        placeholder="e.g. Team Alpha"
                        value={settingsForm.winner_name}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, winner_name: e.target.value }))
                        }
                      />
                    </div>

                    <div className="kdy-field">
                      <label htmlFor="set_runner_up_name">🥈 Runner-Up Name</label>
                      <input
                        id="set_runner_up_name"
                        type="text"
                        placeholder="e.g. Team Bravo"
                        value={settingsForm.runner_up_name}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, runner_up_name: e.target.value }))
                        }
                      />
                    </div>
                  </div>

                  <div style={{ marginTop: '0.85rem', display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="submit" className="kdy-btn-gold kdy-btn-sm" disabled={savingSettings}>
                      {savingSettings ? 'Saving...' : 'Save Winners & Runners-Up'}
                    </button>
                  </div>
                </form>

                <hr
                  style={{
                    border: 'none',
                    borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                    margin: '1.1rem 0',
                  }}
                />

                <div>
                  <div
                    style={{
                      fontSize: '0.9rem',
                      fontWeight: 600,
                      color: '#f4f5f7',
                      marginBottom: '0.6rem',
                    }}
                  >
                    Match & Result Screenshots
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      gap: '0.75rem',
                      flexWrap: 'wrap',
                      alignItems: 'flex-end',
                      marginBottom: '1rem',
                    }}
                  >
                    <div className="kdy-field" style={{ flex: '1 1 200px', marginBottom: 0 }}>
                      <label htmlFor="screenshot_title">Screenshot Title (Optional)</label>
                      <input
                        id="screenshot_title"
                        type="text"
                        placeholder="e.g. Finals Scoreboard"
                        value={screenshotTitle}
                        onChange={(e) => setScreenshotTitle(e.target.value)}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="screenshot_upload"
                        className="kdy-btn-outline kdy-btn-sm"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          cursor: uploadingScreenshot ? 'wait' : 'pointer',
                        }}
                      >
                        {uploadingScreenshot ? 'Uploading...' : '+ Upload Screenshot'}
                      </label>
                      <input
                        id="screenshot_upload"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleScreenshotUpload}
                        disabled={uploadingScreenshot}
                        style={{ display: 'none' }}
                      />
                    </div>
                  </div>

                  {/* Auto-loaded posters from public/winterclash/ */}
                  {getTournamentResultPosters(selectedSlug).length > 0 && (
                    <div style={{ marginBottom: '1rem' }}>
                      <div style={{ fontSize: '0.8rem', color: '#d4af37', marginBottom: '0.5rem' }}>
                        Folder Posters (auto-loaded from public/winterclash/)
                      </div>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                          gap: '0.75rem',
                        }}
                      >
                        {getTournamentResultPosters(selectedSlug).map((poster) => (
                          <div
                            key={poster.id}
                            style={{
                              background: 'rgba(10, 11, 17, 0.85)',
                              border: '1px solid rgba(212, 175, 55, 0.28)',
                              borderRadius: '8px',
                              overflow: 'hidden',
                            }}
                          >
                            <img
                              src={poster.image_url}
                              alt={poster.title}
                              style={{
                                width: '100%',
                                height: '110px',
                                objectFit: 'cover',
                                display: 'block',
                              }}
                              onError={(e) => {
                                e.currentTarget.parentElement.style.display = 'none';
                              }}
                            />
                            <div style={{ padding: '0.45rem 0.55rem', fontSize: '0.78rem', color: '#e4e4e7' }}>
                              {poster.title}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Admin-uploaded screenshots */}
                  {screenshots.length === 0 ? (
                    <div style={{ color: '#a1a1aa', fontSize: '0.84rem' }}>
                      No custom screenshots uploaded yet.
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))',
                        gap: '0.75rem',
                      }}
                    >
                      {screenshots.map((shot) => (
                        <div
                          key={shot.id}
                          style={{
                            background: 'rgba(10, 11, 17, 0.85)',
                            border: '1px solid rgba(255, 255, 255, 0.12)',
                            borderRadius: '8px',
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: 'column',
                          }}
                        >
                          <img
                            src={shot.image_url}
                            alt={shot.title || 'Tournament screenshot'}
                            style={{
                              width: '100%',
                              height: '120px',
                              objectFit: 'cover',
                              display: 'block',
                            }}
                          />
                          <div
                            style={{
                              padding: '0.5rem 0.6rem',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.4rem',
                            }}
                          >
                            <span
                              style={{
                                fontSize: '0.78rem',
                                color: '#f4f5f7',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                              title={shot.title}
                            >
                              {shot.title || 'Screenshot'}
                            </span>
                            <button
                              type="button"
                              className="kdy-btn-crimson kdy-btn-sm"
                              style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem' }}
                              disabled={deletingScreenshotId === shot.id}
                              onClick={() => handleDeleteScreenshot(shot.id)}
                            >
                              {deletingScreenshotId === shot.id ? '...' : 'Delete'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Registrations List */}
              <div className="kdy-admin-card">
                <div className="kdy-admin-tabs">
                  {FILTER_TABS.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      className={`kdy-admin-tab ${statusFilter === tab.key ? 'is-active' : ''}`}
                      onClick={() => setStatusFilter(tab.key)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {loadingTournamentDetail ? (
                  <div className="kdy-empty-state">Loading registrations...</div>
                ) : filteredRegistrations.length === 0 ? (
                  <div className="kdy-empty-state">No registrations match this filter.</div>
                ) : (
                  <div className="kdy-teams-table-wrap">
                    <table className="kdy-teams-table">
                      <thead>
                        <tr>
                          <th>Reg Code & Team</th>
                          <th>IGL & WhatsApp</th>
                          <th>Optional IGNs / UIDs / UTR</th>
                          <th>Status & Time</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRegistrations.map((reg) => (
                          <tr key={reg.id}>
                            <td>
                              <div
                                style={{
                                  fontFamily: '"Chakra Petch", Arial, sans-serif',
                                  color: '#d4af37',
                                  fontWeight: 700,
                                }}
                              >
                                {reg.reg_code}
                              </div>
                              <div
                                style={{
                                  fontWeight: 700,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.4rem',
                                  flexWrap: 'wrap',
                                }}
                              >
                                <span>
                                  {reg.team_name} {reg.team_tag ? `[${reg.team_tag}]` : ''}
                                </span>
                                {typeof reg.admin_note === 'string' &&
                                  reg.admin_note.startsWith('[WhatsApp]') && (
                                    <span className="kdy-wa-badge" title={reg.admin_note}>
                                      WA
                                    </span>
                                  )}
                              </div>
                            </td>
                            <td>
                              <div>{reg.igl_name}</div>
                              <div style={{ color: '#d4af37', fontSize: '0.84rem' }}>
                                +91 {reg.whatsapp_number}
                              </div>
                            </td>
                            <td style={{ fontSize: '0.82rem', color: '#d4d4d8' }}>
                              <div>
                                IGL: {reg.igl_ign || '—'} {reg.igl_uid ? `(${reg.igl_uid})` : ''}
                              </div>
                              <div>
                                P2: {reg.player2_ign || '—'} {reg.player2_uid ? `(${reg.player2_uid})` : ''}
                              </div>
                              {reg.sub_ign && (
                                <div>
                                  Sub: {reg.sub_ign} {reg.sub_uid ? `(${reg.sub_uid})` : ''}
                                </div>
                              )}
                              {reg.payment_utr && (
                                <div style={{ color: '#fbbf24' }}>UTR: {reg.payment_utr}</div>
                              )}
                            </td>
                            <td>
                              <span className={`kdy-pill ${getStatusPillClass(reg.status)}`}>
                                {reg.status.toUpperCase()}
                              </span>
                              <div style={{ color: '#9a9aa6', fontSize: '0.78rem', marginTop: '0.35rem' }}>
                                {formatUtcToIst(reg.registered_at)}
                              </div>
                            </td>
                            <td>
                              <div className="kdy-admin-actions">
                                <button
                                  type="button"
                                  className="kdy-btn-outline kdy-btn-sm"
                                  onClick={() => setEditingReg(reg)}
                                >
                                  Edit
                                </button>
                                {reg.has_proof && (
                                  <button
                                    type="button"
                                    className="kdy-btn-outline kdy-btn-sm"
                                    onClick={() => handleViewProof(reg)}
                                  >
                                    View Screenshot
                                  </button>
                                )}
                                <a
                                  href={buildWhatsappUrl(reg, tournament)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="kdy-btn-outline kdy-btn-sm"
                                >
                                  WhatsApp
                                </a>
                                {reg.status !== 'confirmed' && (
                                  <button
                                    type="button"
                                    className="kdy-btn-gold kdy-btn-sm"
                                    disabled={updatingId === reg.id}
                                    onClick={() => handleStatusChange(reg, 'confirmed')}
                                  >
                                    Verify & Confirm
                                  </button>
                                )}
                                {reg.status !== 'waitlist' && (
                                  <button
                                    type="button"
                                    className="kdy-btn-outline kdy-btn-sm"
                                    disabled={updatingId === reg.id}
                                    onClick={() => handleStatusChange(reg, 'waitlist')}
                                  >
                                    Waitlist
                                  </button>
                                )}
                                {reg.status !== 'rejected' && (
                                  <button
                                    type="button"
                                    className="kdy-btn-crimson kdy-btn-sm"
                                    disabled={updatingId === reg.id}
                                    onClick={() => handleStatusChange(reg, 'rejected')}
                                  >
                                    Reject
                                  </button>
                                )}
                                {reg.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    className="kdy-btn-outline kdy-btn-sm"
                                    disabled={updatingId === reg.id}
                                    onClick={() => handleStatusChange(reg, 'cancelled')}
                                  >
                                    Cancel
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}

      {/* TAB 2: LIVE LINK */}
      {activeTab === 'live' && (
        <LiveLinkTab
          tournaments={tournaments}
          adminSecret={adminSecret}
          onTournamentUpdated={(updated) => {
            setTournaments((prev) =>
              prev.map((item) => (item.slug === updated.slug ? updated : item))
            );
            if (tournament?.slug === updated.slug) {
              setTournament(updated);
              setSettingsForm(buildSettingsForm(updated));
            }
          }}
          onNotify={({ error, success }) => {
            setActionError(error || '');
            setActionSuccess(success || '');
          }}
        />
      )}

      {/* TAB 3: ADD MEDIA */}
      {activeTab === 'media' && (
        <AddMediaTab
          tournaments={tournaments}
          mediaItems={mediaItems}
          adminSecret={adminSecret}
          onMediaAdded={(item) => setMediaItems((prev) => [item, ...prev])}
          onMediaDeleted={(id) =>
            setMediaItems((prev) => prev.filter((item) => item.id !== id))
          }
          onNotify={({ error, success }) => {
            setActionError(error || '');
            setActionSuccess(success || '');
          }}
        />
      )}

      {/* Add Team (WhatsApp) Modal */}
      {showAddModal && tournament && (
        <AddTeamWhatsappModal
          tournament={tournament}
          adminSecret={adminSecret}
          buildWhatsappUrl={buildWhatsappUrl}
          onClose={() => setShowAddModal(false)}
          onCreated={(res) => {
            if (res?.registration) {
              setRegistrations((prev) => [res.registration, ...prev]);
            }
            if (res?.counts) {
              setTournament((prev) => (prev ? { ...prev, ...res.counts } : prev));
            }
            setActionSuccess(
              `Added ${res?.registration?.team_name || 'team'} (${res?.registration?.reg_code || ''}) via WhatsApp.`
            );
          }}
        />
      )}

      {/* Edit Team Details Modal */}
      {editingReg && (
        <EditTeamModal
          registration={editingReg}
          adminSecret={adminSecret}
          onClose={() => setEditingReg(null)}
          onUpdated={(updatedReg) => {
            setRegistrations((prev) =>
              prev.map((item) => (item.id === updatedReg.id ? updatedReg : item))
            );
            setActionSuccess(
              `Updated details for ${updatedReg.team_name} (${updatedReg.reg_code}).`
            );
          }}
        />
      )}

      {/* Payment Screenshot Lightbox */}
      {proofModal && (
        <div
          className="kdy-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProofModal(null);
          }}
        >
          <div className="kdy-modal" style={{ maxWidth: proofModal.zoomed ? '900px' : '560px' }}>
            <div className="kdy-modal-header">
              <div>
                <h3 className="kdy-modal-title">
                  Payment Proof — {proofModal.reg.team_name} ({proofModal.reg.reg_code})
                </h3>
                {proofModal.reg.payment_utr && (
                  <div style={{ color: '#fbbf24', fontSize: '0.88rem', marginTop: '0.25rem' }}>
                    Entered UTR: <strong>{proofModal.reg.payment_utr}</strong>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="kdy-close-btn"
                aria-label="Close screenshot modal"
                onClick={() => setProofModal(null)}
              >
                ×
              </button>
            </div>

            {proofModal.loading ? (
              <div className="kdy-empty-state">Loading payment screenshot...</div>
            ) : proofModal.error ? (
              <div className="kdy-form-banner-error">{proofModal.error}</div>
            ) : proofModal.proof ? (
              <div>
                <div
                  style={{
                    background: '#08080a',
                    border: '1px solid #2d2d37',
                    borderRadius: '8px',
                    padding: '0.5rem',
                    textAlign: 'center',
                    marginBottom: '1rem',
                  }}
                >
                  <img
                    src={proofModal.proof.data_url}
                    alt="GPay Payment Screenshot"
                    style={{
                      maxWidth: '100%',
                      maxHeight: proofModal.zoomed ? '78vh' : '55vh',
                      objectFit: 'contain',
                      cursor: 'zoom-in',
                    }}
                    onClick={() => setProofModal((p) => (p ? { ...p, zoomed: !p.zoomed } : p))}
                  />
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <span style={{ color: '#a1a1aa', fontSize: '0.82rem' }}>
                    {Math.round((proofModal.proof.size_bytes || 0) / 1024)} KB • Uploaded{' '}
                    {formatUtcToIst(proofModal.proof.uploaded_at)}
                  </span>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="kdy-btn-outline kdy-btn-sm"
                      onClick={() => setProofModal((p) => (p ? { ...p, zoomed: !p.zoomed } : p))}
                    >
                      {proofModal.zoomed ? 'Zoom Out' : 'Zoom In'}
                    </button>
                    <button
                      type="button"
                      className="kdy-btn-gold kdy-btn-sm"
                      onClick={() => setProofModal(null)}
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
