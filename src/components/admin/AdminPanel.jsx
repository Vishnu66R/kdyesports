import { useCallback, useEffect, useMemo, useState } from 'react';
import { PAYMENT_CONFIG } from '../../config/tournamentConfig';
import {
  adminFetchProof,
  adminFetchRegistrations,
  adminUpdateRegistrationStatus,
  adminUpdateTournamentSettings,
  formatUtcToIst,
} from '../../lib/tournamentsApi';
import AddTeamWhatsappModal from './AddTeamWhatsappModal';
import EditTeamModal from './EditTeamModal';

const DEFAULT_SLUG = 'bgmi-winter-clash-2026';
const SESSION_KEY = 'kdy_admin_secret';

const FILTER_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'waitlist', label: 'Waitlist' },
  { key: 'rejected', label: 'Rejected' },
];

function getStatusPillClass(status) {
  if (status === 'confirmed') return 'kdy-pill-open';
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

export default function AdminPanel() {
  const [secretInput, setSecretInput] = useState('');
  const [adminSecret, setAdminSecret] = useState(() => sessionStorage.getItem(SESSION_KEY) || '');
  const [authError, setAuthError] = useState('');
  const [authenticating, setAuthenticating] = useState(false);

  const [tournament, setTournament] = useState(null);
  const [registrations, setRegistrations] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Settings form state
  const [settingsForm, setSettingsForm] = useState({
    max_teams: 24,
    status: 'open',
    waitlist_enabled: true,
    max_waitlist: 12,
    prize_pool_label: '',
    entry_fee_label: '',
    schedule_label: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  // Filter, Add Modal & Proof Lightbox
  const [statusFilter, setStatusFilter] = useState('all');
  const [updatingId, setUpdatingId] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingReg, setEditingReg] = useState(null);
  const [proofModal, setProofModal] = useState(null); // { reg, loading, error, proof, zoomed }

  const loadAdminData = useCallback(async (secretToUse) => {
    setLoadingData(true);
    setActionError('');
    try {
      const data = await adminFetchRegistrations(DEFAULT_SLUG, secretToUse);
      setTournament(data.tournament);
      setRegistrations(data.registrations || []);
      setSettingsForm({
        max_teams: data.tournament.max_teams,
        status: data.tournament.status,
        waitlist_enabled: data.tournament.waitlist_enabled === 1,
        max_waitlist: data.tournament.max_waitlist,
        prize_pool_label: data.tournament.prize_pool_label,
        entry_fee_label: data.tournament.entry_fee_label,
        schedule_label: data.tournament.schedule_label,
      });
      return true;
    } catch (err) {
      if (err?.status === 401 || err?.status === 503) {
        sessionStorage.removeItem(SESSION_KEY);
        setAdminSecret('');
        setAuthError(err.message || 'Unauthorised admin access.');
      } else {
        setActionError(err?.message || 'Failed to load admin data.');
      }
      return false;
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (adminSecret) {
      loadAdminData(adminSecret);
    }
  }, [adminSecret, loadAdminData]);

  const handleLogin = async (e) => {
    e.preventDefault();
    const trimmed = secretInput.trim();
    if (!trimmed) {
      setAuthError('Please enter your Admin Secret.');
      return;
    }
    setAuthenticating(true);
    setAuthError('');
    const ok = await loadAdminData(trimmed);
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
    setTournament(null);
    setRegistrations([]);
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    setActionError('');
    setActionSuccess('');
    try {
      const res = await adminUpdateTournamentSettings(
        DEFAULT_SLUG,
        {
          max_teams: Number(settingsForm.max_teams),
          status: settingsForm.status,
          waitlist_enabled: settingsForm.waitlist_enabled ? 1 : 0,
          max_waitlist: Number(settingsForm.max_waitlist),
          prize_pool_label: settingsForm.prize_pool_label,
          entry_fee_label: settingsForm.entry_fee_label,
          schedule_label: settingsForm.schedule_label,
        },
        adminSecret
      );
      setTournament(res.tournament);
      setActionSuccess(res.warning ? `Saved! Note: ${res.warning}` : 'Tournament settings saved.');
    } catch (err) {
      setActionError(err?.message || 'Failed to save tournament settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleStatusChange = async (reg, nextStatus) => {
    setUpdatingId(reg.id);
    setActionError('');
    setActionSuccess('');
    try {
      await adminUpdateRegistrationStatus(reg.id, { status: nextStatus }, adminSecret);
      setActionSuccess(`${reg.team_name} (${reg.reg_code}) updated to ${nextStatus.toUpperCase()}.`);
      await loadAdminData(adminSecret);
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
    link.download = `${DEFAULT_SLUG}-registrations.csv`;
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

  if (!adminSecret) {
    return (
      <div className="kdy-admin-wrap" style={{ maxWidth: '460px', marginTop: '3rem' }}>
        <div className="kdy-admin-card">
          <div style={{ marginBottom: '1rem' }}>
            <a href="/" style={{ color: '#d4af37', fontSize: '0.88rem' }}>
              ← Back to KDY Esports
            </a>
          </div>
          <h2 className="kdy-text-gold-metal" style={{ fontSize: '1.6rem', marginBottom: '0.4rem' }}>KDY Admin Panel</h2>
          <p style={{ color: '#a1a1aa', fontSize: '0.9rem', marginBottom: '1.25rem' }}>
            Enter your Worker <code>ADMIN_SECRET</code> to manage registrations and tournament settings.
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
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <a href="/" style={{ color: '#d4af37', fontSize: '0.88rem' }}>
            ← Back to Public Site
          </a>
          <h2 className="kdy-text-gold-metal" style={{ fontSize: '1.85rem', marginTop: '0.25rem' }}>
            {tournament?.name || 'Tournament Admin'}
          </h2>
        </div>

        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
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
            onClick={() => loadAdminData(adminSecret)}
            disabled={loadingData}
          >
            {loadingData ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            type="button"
            className="kdy-btn-outline kdy-btn-sm"
            onClick={handleExportCsv}
            disabled={registrations.length === 0}
          >
            Export CSV
          </button>
          <button type="button" className="kdy-btn-crimson kdy-btn-sm" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </div>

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

      {/* Live Tournament Settings Bar */}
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
            Live Tournament Settings
          </div>
          {tournament && (
            <div style={{ fontSize: '0.88rem', color: '#d4d4d8' }}>
              Active: <strong style={{ color: '#d4af37' }}>{tournament.registered_count} / {tournament.max_teams}</strong>{' '}
              ({tournament.confirmed_count} Verified • {tournament.pending_count} Pending • {tournament.waitlist_count} Waitlist)
            </div>
          )}
        </div>

        <div className="kdy-field-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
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
            <label htmlFor="set_status">Status</label>
            <select
              id="set_status"
              value={settingsForm.status}
              onChange={(e) => setSettingsForm((p) => ({ ...p, status: e.target.value }))}
            >
              <option value="open">open</option>
              <option value="closed">closed</option>
              <option value="completed">completed</option>
            </select>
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
        </div>

        <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="kdy-btn-gold kdy-btn-sm" disabled={savingSettings}>
            {savingSettings ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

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

        {filteredRegistrations.length === 0 ? (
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
                      <div style={{ fontFamily: '"Chakra Petch", Arial, sans-serif', color: '#d4af37', fontWeight: 700 }}>
                        {reg.reg_code}
                      </div>
                      <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <span>{reg.team_name} {reg.team_tag ? `[${reg.team_tag}]` : ''}</span>
                        {typeof reg.admin_note === 'string' && reg.admin_note.startsWith('[WhatsApp]') && (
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
                      <div>IGL: {reg.igl_ign || '—'} {reg.igl_uid ? `(${reg.igl_uid})` : ''}</div>
                      <div>P2: {reg.player2_ign || '—'} {reg.player2_uid ? `(${reg.player2_uid})` : ''}</div>
                      {reg.sub_ign && (
                        <div>Sub: {reg.sub_ign} {reg.sub_uid ? `(${reg.sub_uid})` : ''}</div>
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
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
