import { useEffect, useRef, useState } from 'react';
import { compressScreenshot } from '../../lib/compressScreenshot';
import { adminCreateRegistration, ApiError } from '../../lib/tournamentsApi';

const TAG_REGEX = /^[A-Z0-9]{2,5}$/;
const UID_REGEX = /^\d{6,15}$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;
const UTR_REGEX = /^[A-Z0-9]{6,30}$/;

function normalizePhone(raw) {
  let digits = String(raw || '').trim().replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

function parseWhatsappMessage(text) {
  const result = {};
  const lines = String(text || '').split(/\r?\n/);

  const matchers = [
    { key: 'team_name', re: /^(?:team\s*name|team)\s*[:\-–]\s*(.+)$/i },
    { key: 'team_tag', re: /^(?:team\s*tag|tag)\s*[:\-–]\s*(.+)$/i },
    { key: 'igl_name', re: /^(?:igl\s*name|player\s*\/?\s*igl\s*(?:full\s*)?name|full\s*name|igl\s*full\s*name)\s*[:\-–]\s*(.+)$/i },
    { key: 'whatsapp_number', re: /^(?:whatsapp(?:\s*number)?|phone(?:\s*number)?|mobile(?:\s*no\.?)?|contact(?:\s*number)?)\s*[:\-–]\s*(.+)$/i },
    { key: 'igl_ign', re: /^(?:player\s*1\s*ign|p1\s*ign|igl\s*ign)\s*[:\-–]\s*(.+)$/i },
    { key: 'igl_uid', re: /^(?:player\s*1\s*uid|p1\s*uid|igl\s*uid)\s*[:\-–]\s*(.+)$/i },
    { key: 'player2_ign', re: /^(?:player\s*2\s*ign|p2\s*ign)\s*[:\-–]\s*(.+)$/i },
    { key: 'player2_uid', re: /^(?:player\s*2\s*uid|p2\s*uid)\s*[:\-–]\s*(.+)$/i },
    { key: 'sub_ign', re: /^(?:sub(?:stitute)?\s*ign)\s*[:\-–]\s*(.+)$/i },
    { key: 'sub_uid', re: /^(?:sub(?:stitute)?\s*uid)\s*[:\-–]\s*(.+)$/i },
    { key: 'payment_utr', re: /^(?:utr|payment\s*utr|upi\s*utr|transaction\s*id|txn\s*id)\s*[:\-–]\s*(.+)$/i },
  ];

  for (const rawLine of lines) {
    const line = rawLine.trim().replace(/^[*_•\-]+\s*/, '');
    if (!line) continue;
    for (const { key, re } of matchers) {
      const m = line.match(re);
      if (m && m[1]) {
        let val = m[1].trim();
        if (!val || /^(?:none|na|n\/a|-)$/i.test(val)) break;
        if (key === 'team_tag' || key === 'payment_utr') {
          val = val.replace(/\s+/g, '').toUpperCase();
        } else if (key === 'whatsapp_number') {
          val = normalizePhone(val);
        } else if (key.endsWith('_uid')) {
          val = val.replace(/\D/g, '');
        }
        result[key] = val;
        break;
      }
    }
  }

  return result;
}

function validateAdminForm(form) {
  const errors = {};

  const teamName = form.team_name.trim().replace(/\s+/g, ' ');
  if (teamName.length < 2 || teamName.length > 30) {
    errors.team_name = 'Team name must be 2–30 characters.';
  }

  const iglName = form.igl_name.trim().replace(/\s+/g, ' ');
  if (iglName.length < 2 || iglName.length > 50) {
    errors.igl_name = 'Player / IGL full name must be 2–50 characters.';
  }

  const phone = normalizePhone(form.whatsapp_number);
  if (!PHONE_REGEX.test(phone)) {
    errors.whatsapp_number = 'Enter a valid 10-digit Indian WhatsApp number.';
  }

  const rawTag = form.team_tag.trim().replace(/\s+/g, '').toUpperCase();
  if (rawTag && !TAG_REGEX.test(rawTag)) {
    errors.team_tag = 'Team tag must be 2–5 alphanumeric characters.';
  }

  const iglIgn = form.igl_ign.trim();
  if (iglIgn && (iglIgn.length < 2 || iglIgn.length > 24)) {
    errors.igl_ign = 'IGL IGN must be 2–24 characters.';
  }

  const iglUid = form.igl_uid.trim();
  if (iglUid && !UID_REGEX.test(iglUid)) {
    errors.igl_uid = 'IGL UID must be 6–15 digits.';
  }

  const p2Ign = form.player2_ign.trim();
  if (p2Ign && (p2Ign.length < 2 || p2Ign.length > 24)) {
    errors.player2_ign = 'Player 2 IGN must be 2–24 characters.';
  }

  const p2Uid = form.player2_uid.trim();
  if (p2Uid && !UID_REGEX.test(p2Uid)) {
    errors.player2_uid = 'Player 2 UID must be 6–15 digits.';
  }

  const subIgn = form.sub_ign.trim();
  if (subIgn && (subIgn.length < 2 || subIgn.length > 24)) {
    errors.sub_ign = 'Substitute IGN must be 2–24 characters.';
  }

  const subUid = form.sub_uid.trim();
  if (subUid && !UID_REGEX.test(subUid)) {
    errors.sub_uid = 'Substitute UID must be 6–15 digits.';
  }

  if (iglUid && p2Uid && iglUid === p2Uid) {
    errors.player2_uid = 'Player 2 UID cannot match IGL UID.';
  }

  if (subUid && (subUid === iglUid || subUid === p2Uid)) {
    errors.sub_uid = 'Substitute UID cannot match IGL or Player 2 UID.';
  }

  const utr = form.payment_utr.trim().replace(/\s+/g, '').toUpperCase();
  if (utr && !UTR_REGEX.test(utr)) {
    errors.payment_utr = 'UTR must be 6–30 alphanumeric characters.';
  }

  if (form.admin_note.trim().length > 200) {
    errors.admin_note = 'Admin note must be 200 characters or fewer.';
  }

  if (!form.rules_acknowledged) {
    errors.rules_acknowledged =
      'Please confirm this player agreed to the tournament rules via WhatsApp.';
  }

  return errors;
}

function getInitialForm(isMainFull) {
  return {
    team_name: '',
    igl_name: '',
    whatsapp_number: '',
    status: isMainFull ? 'waitlist' : 'confirmed',
    team_tag: '',
    igl_ign: '',
    igl_uid: '',
    player2_ign: '',
    player2_uid: '',
    sub_ign: '',
    sub_uid: '',
    payment_utr: '',
    admin_note: '',
    rules_acknowledged: false,
  };
}

export default function AddTeamWhatsappModal({
  tournament,
  adminSecret,
  buildWhatsappUrl,
  onClose,
  onCreated,
}) {
  const maxTeams = Number(tournament?.max_teams ?? 0);
  const registeredCount = Number(tournament?.registered_count ?? 0);
  const isMainFull = maxTeams > 0 && registeredCount >= maxTeams;

  const [form, setForm] = useState(() => getInitialForm(isMainFull));
  const [pasteOpen, setPasteOpen] = useState(true);
  const [pasteText, setPasteText] = useState('');
  const [pasteFeedback, setPasteFeedback] = useState('');

  const [screenshot, setScreenshot] = useState(null);
  const [compressing, setCompressing] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdData, setCreatedData] = useState(null); // { registration, counts }
  const [copiedCode, setCopiedCode] = useState(false);
  const [lockShake, setLockShake] = useState(false);
  const [lockHint, setLockHint] = useState(false);

  const fileInputRef = useRef(null);
  const lockTimerRef = useRef(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submitting]);

  const triggerLockFeedback = () => {
    setLockShake(false);
    setLockHint(true);
    requestAnimationFrame(() => setLockShake(true));
    if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
    lockTimerRef.current = setTimeout(() => {
      setLockShake(false);
    }, 340);
  };

  const updateField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
    if (apiError) setApiError('');
  };

  const handleFillFromPaste = () => {
    const parsed = parseWhatsappMessage(pasteText);
    const matchedKeys = Object.keys(parsed);
    if (matchedKeys.length === 0) {
      setPasteFeedback('No labeled fields detected (e.g. "Team Name:", "Phone:").');
      return;
    }
    setForm((prev) => ({ ...prev, ...parsed }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      for (const k of matchedKeys) delete next[k];
      return next;
    });
    setPasteFeedback(`Filled ${matchedKeys.length} field${matchedKeys.length === 1 ? '' : 's'} — review before saving.`);
  };

  const handleFileSelected = async (file) => {
    if (!file) return;
    setCompressing(true);
    setApiError('');
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.payment_screenshot;
      return next;
    });

    try {
      const compressed = await compressScreenshot(file);
      setScreenshot({
        ...compressed,
        name: file.name,
      });
    } catch (err) {
      setFieldErrors((prev) => ({
        ...prev,
        payment_screenshot: err?.message || 'Unable to process screenshot.',
      }));
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || compressing) return;

    const errors = validateAdminForm(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setApiError(Object.values(errors)[0]);
      return;
    }

    setSubmitting(true);
    setApiError('');
    setFieldErrors({});

    try {
      const payload = {
        team_name: form.team_name.trim(),
        igl_name: form.igl_name.trim(),
        whatsapp_number: form.whatsapp_number.trim(),
        status: form.status,
        team_tag: form.team_tag.trim().toUpperCase(),
        igl_ign: form.igl_ign.trim(),
        igl_uid: form.igl_uid.trim(),
        player2_ign: form.player2_ign.trim(),
        player2_uid: form.player2_uid.trim(),
        sub_ign: form.sub_ign.trim(),
        sub_uid: form.sub_uid.trim(),
        payment_utr: form.payment_utr.trim().toUpperCase(),
        admin_note: form.admin_note.trim(),
        rules_acknowledged: form.rules_acknowledged,
        ...(screenshot?.dataUrl ? { payment_screenshot: screenshot.dataUrl } : {}),
      };

      const res = await adminCreateRegistration(
        tournament.slug,
        payload,
        adminSecret
      );
      setCreatedData(res);
      if (onCreated) {
        onCreated(res);
      }
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
      setApiError(err?.message || 'Failed to add team. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddAnother = () => {
    setCreatedData(null);
    setForm(getInitialForm(isMainFull));
    setPasteText('');
    setPasteFeedback('');
    setScreenshot(null);
    setFieldErrors({});
    setApiError('');
    setCopiedCode(false);
  };

  const handleCopyCode = async () => {
    const code = createdData?.registration?.reg_code;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const createdReg = createdData?.registration;
  const statusBadgeInfo =
    createdReg?.status === 'confirmed'
      ? { label: 'Confirmed — Live on Website', cls: 'kdy-pill-open' }
      : createdReg?.status === 'pending'
        ? { label: 'Pending Verification', cls: 'kdy-pill-pending' }
        : { label: 'Waitlist', cls: 'kdy-pill-waitlist' };

  return (
    <div
      className="kdy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kdy-add-wa-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          triggerLockFeedback();
        }
      }}
    >
      <div className={`kdy-modal kdy-hud-corners ${lockShake ? 'kdy-modal-shake' : ''}`}>
        <div className="kdy-modal-header">
          <div>
            <h3 id="kdy-add-wa-title" className="kdy-modal-title">
              + Add Team (WhatsApp)
            </h3>
            <p style={{ color: '#a1a1aa', fontSize: '0.84rem', marginTop: '0.2rem' }}>
              {tournament?.name || 'Tournament'} • Active Slots: {registeredCount}/{maxTeams}
            </p>
          </div>
          <button
            type="button"
            className="kdy-close-btn"
            aria-label="Close Add Team modal"
            disabled={submitting}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {lockHint && !createdReg && (
          <div
            style={{
              fontSize: '0.78rem',
              color: '#fbbf24',
              marginBottom: '0.75rem',
              textAlign: 'right',
            }}
          >
            Use X, Cancel, or Escape to close this form.
          </div>
        )}

        {createdReg ? (
          <div className="kdy-confirm-card">
            <div className="kdy-check-badge" aria-hidden="true">
              ✓
            </div>
            <h4 className="kdy-text-gold-metal" style={{ fontSize: '1.35rem', marginBottom: '0.35rem' }}>
              Team Added Successfully
            </h4>
            <p style={{ color: '#d4d4d8', fontSize: '0.94rem', marginBottom: '0.75rem' }}>
              <strong>{createdReg.team_name}</strong>
              {createdReg.team_tag ? ` [${createdReg.team_tag}]` : ''}
            </p>

            <div style={{ marginBottom: '0.75rem' }}>
              <span className={`kdy-pill ${statusBadgeInfo.cls}`}>
                {statusBadgeInfo.label}
              </span>
            </div>

            <div className="kdy-reg-code-box">
              <span className="kdy-reg-code">{createdReg.reg_code}</span>
              <button
                type="button"
                className="kdy-btn-outline kdy-btn-sm"
                onClick={handleCopyCode}
              >
                {copiedCode ? 'Copied!' : 'Copy Code'}
              </button>
            </div>

            <div className="kdy-ticket-divider" />

            <div className="kdy-actions-row" style={{ justifyContent: 'center', marginTop: '0.5rem' }}>
              <a
                href={buildWhatsappUrl(createdReg, tournament)}
                target="_blank"
                rel="noopener noreferrer"
                className="kdy-btn-gold"
                style={{ textDecoration: 'none' }}
              >
                Send Confirmation on WhatsApp
              </a>
              <button
                type="button"
                className="kdy-btn-outline"
                onClick={handleAddAnother}
              >
                Add Another Team
              </button>
              <button
                type="button"
                className="kdy-btn-outline"
                onClick={onClose}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            {apiError && (
              <div className="kdy-form-banner-error" role="alert">
                {apiError}
              </div>
            )}

            {isMainFull && (
              <div className="kdy-waitlist-banner">
                Main slots are full ({registeredCount}/{maxTeams}). Select <strong>Waitlist</strong> or increase Max Teams in Settings first.
              </div>
            )}

            {/* Quick-Paste Auto-Fill Helper */}
            <div className="kdy-form-section">
              <button
                type="button"
                className="kdy-sub-toggle"
                aria-expanded={pasteOpen}
                onClick={() => setPasteOpen((prev) => !prev)}
              >
                <span>Paste WhatsApp message (optional auto-fill)</span>
                <span>{pasteOpen ? '−' : '+'}</span>
              </button>

              {pasteOpen && (
                <div style={{ marginTop: '0.75rem' }}>
                  <div className="kdy-field">
                    <textarea
                      rows={3}
                      placeholder={'Team Name: KDY Phantoms\nIGL Name: Rahul Sharma\nWhatsApp: +91 9876543210\nPlayer 1 IGN: KDYxRahul\nUTR: 436123456789'}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      style={{ fontSize: '0.84rem', resize: 'vertical' }}
                    />
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      marginTop: '0.55rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ fontSize: '0.8rem', color: '#a1a1aa' }}>
                      {pasteFeedback || 'Best-effort parses labeled lines; missing lines are ignored.'}
                    </span>
                    <button
                      type="button"
                      className="kdy-btn-outline kdy-btn-sm"
                      onClick={handleFillFromPaste}
                      disabled={!pasteText.trim()}
                    >
                      Fill Fields
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Core Required Fields */}
            <div className="kdy-form-section">
              <div className="kdy-form-section-title">Core Required Details</div>
              <div className="kdy-field-grid">
                <div className="kdy-field">
                  <label htmlFor="wa_team_name">Team Name *</label>
                  <input
                    id="wa_team_name"
                    type="text"
                    maxLength={30}
                    placeholder="e.g. KDY Phantoms"
                    value={form.team_name}
                    onChange={(e) => updateField('team_name', e.target.value)}
                    className={fieldErrors.team_name ? 'has-error' : ''}
                  />
                  {fieldErrors.team_name && (
                    <span className="kdy-field-error">{fieldErrors.team_name}</span>
                  )}
                </div>

                <div className="kdy-field">
                  <label htmlFor="wa_igl_name">IGL / Player Full Name *</label>
                  <input
                    id="wa_igl_name"
                    type="text"
                    maxLength={50}
                    placeholder="Player full name"
                    value={form.igl_name}
                    onChange={(e) => updateField('igl_name', e.target.value)}
                    className={fieldErrors.igl_name ? 'has-error' : ''}
                  />
                  {fieldErrors.igl_name && (
                    <span className="kdy-field-error">{fieldErrors.igl_name}</span>
                  )}
                </div>

                <div className="kdy-field">
                  <label htmlFor="wa_whatsapp_number">WhatsApp Number *</label>
                  <div className={`kdy-phone-wrap ${fieldErrors.whatsapp_number ? 'has-error' : ''}`}>
                    <span className="kdy-phone-prefix">+91</span>
                    <input
                      id="wa_whatsapp_number"
                      type="tel"
                      inputMode="numeric"
                      maxLength={14}
                      placeholder="10-digit mobile"
                      value={form.whatsapp_number}
                      onChange={(e) => updateField('whatsapp_number', e.target.value)}
                    />
                  </div>
                  {fieldErrors.whatsapp_number && (
                    <span className="kdy-field-error">{fieldErrors.whatsapp_number}</span>
                  )}
                </div>

                <div className="kdy-field">
                  <label htmlFor="wa_status">Initial Slot Status *</label>
                  <select
                    id="wa_status"
                    value={form.status}
                    onChange={(e) => updateField('status', e.target.value)}
                  >
                    <option value="confirmed">Confirmed (Verified &amp; Paid)</option>
                    <option value="pending">Pending Verification</option>
                    <option value="waitlist">Waitlist</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Optional Details */}
            <div className="kdy-form-section">
              <div className="kdy-form-section-title">Optional Roster, UTR &amp; Admin Note</div>
              <div className="kdy-field-grid">
                <div className="kdy-field">
                  <label htmlFor="wa_team_tag">Team Tag (2–5 chars)</label>
                  <input
                    id="wa_team_tag"
                    type="text"
                    maxLength={5}
                    placeholder="e.g. KDY"
                    value={form.team_tag}
                    onChange={(e) => updateField('team_tag', e.target.value.toUpperCase())}
                    className={fieldErrors.team_tag ? 'has-error' : ''}
                  />
                  {fieldErrors.team_tag && (
                    <span className="kdy-field-error">{fieldErrors.team_tag}</span>
                  )}
                </div>

                <div className="kdy-field">
                  <label htmlFor="wa_payment_utr">12-Digit UPI UTR / Transaction ID</label>
                  <input
                    id="wa_payment_utr"
                    type="text"
                    maxLength={30}
                    placeholder="e.g. 436123456789"
                    value={form.payment_utr}
                    onChange={(e) => updateField('payment_utr', e.target.value.toUpperCase())}
                    className={fieldErrors.payment_utr ? 'has-error' : ''}
                  />
                  {fieldErrors.payment_utr && (
                    <span className="kdy-field-error">{fieldErrors.payment_utr}</span>
                  )}
                </div>

                <div className="kdy-field">
                  <label htmlFor="wa_igl_ign">IGL IGN</label>
                  <input
                    id="wa_igl_ign"
                    type="text"
                    maxLength={24}
                    placeholder="IGL in-game name"
                    value={form.igl_ign}
                    onChange={(e) => updateField('igl_ign', e.target.value)}
                    className={fieldErrors.igl_ign ? 'has-error' : ''}
                  />
                  {fieldErrors.igl_ign && (
                    <span className="kdy-field-error">{fieldErrors.igl_ign}</span>
                  )}
                </div>

                <div className="kdy-field">
                  <label htmlFor="wa_igl_uid">IGL UID</label>
                  <input
                    id="wa_igl_uid"
                    type="text"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="6–15 digits"
                    value={form.igl_uid}
                    onChange={(e) => updateField('igl_uid', e.target.value)}
                    className={fieldErrors.igl_uid ? 'has-error' : ''}
                  />
                  {fieldErrors.igl_uid && (
                    <span className="kdy-field-error">{fieldErrors.igl_uid}</span>
                  )}
                </div>

                <div className="kdy-field">
                  <label htmlFor="wa_player2_ign">Player 2 IGN</label>
                  <input
                    id="wa_player2_ign"
                    type="text"
                    maxLength={24}
                    placeholder="Player 2 in-game name"
                    value={form.player2_ign}
                    onChange={(e) => updateField('player2_ign', e.target.value)}
                    className={fieldErrors.player2_ign ? 'has-error' : ''}
                  />
                  {fieldErrors.player2_ign && (
                    <span className="kdy-field-error">{fieldErrors.player2_ign}</span>
                  )}
                </div>

                <div className="kdy-field">
                  <label htmlFor="wa_player2_uid">Player 2 UID</label>
                  <input
                    id="wa_player2_uid"
                    type="text"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="6–15 digits"
                    value={form.player2_uid}
                    onChange={(e) => updateField('player2_uid', e.target.value)}
                    className={fieldErrors.player2_uid ? 'has-error' : ''}
                  />
                  {fieldErrors.player2_uid && (
                    <span className="kdy-field-error">{fieldErrors.player2_uid}</span>
                  )}
                </div>

                <div className="kdy-field">
                  <label htmlFor="wa_sub_ign">Sub IGN</label>
                  <input
                    id="wa_sub_ign"
                    type="text"
                    maxLength={24}
                    placeholder="Optional substitute IGN"
                    value={form.sub_ign}
                    onChange={(e) => updateField('sub_ign', e.target.value)}
                    className={fieldErrors.sub_ign ? 'has-error' : ''}
                  />
                  {fieldErrors.sub_ign && (
                    <span className="kdy-field-error">{fieldErrors.sub_ign}</span>
                  )}
                </div>

                <div className="kdy-field">
                  <label htmlFor="wa_sub_uid">Sub UID</label>
                  <input
                    id="wa_sub_uid"
                    type="text"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="6–15 digits"
                    value={form.sub_uid}
                    onChange={(e) => updateField('sub_uid', e.target.value)}
                    className={fieldErrors.sub_uid ? 'has-error' : ''}
                  />
                  {fieldErrors.sub_uid && (
                    <span className="kdy-field-error">{fieldErrors.sub_uid}</span>
                  )}
                </div>

                <div className="kdy-field" style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="wa_admin_note">Admin Note (auto-prefixed with [WhatsApp])</label>
                  <input
                    id="wa_admin_note"
                    type="text"
                    maxLength={200}
                    placeholder="e.g. Paid via GPay at 2:15 PM"
                    value={form.admin_note}
                    onChange={(e) => updateField('admin_note', e.target.value)}
                    className={fieldErrors.admin_note ? 'has-error' : ''}
                  />
                  {fieldErrors.admin_note && (
                    <span className="kdy-field-error">{fieldErrors.admin_note}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Optional GPay Screenshot Upload */}
            <div className="kdy-form-section">
              <div className="kdy-form-section-title">GPay Screenshot Backup</div>
              <p style={{ color: '#a1a1aa', fontSize: '0.82rem', marginBottom: '0.7rem' }}>
                Optional — attach only if you want it backed up in /admin.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                style={{ display: 'none' }}
                onChange={(e) => handleFileSelected(e.target.files?.[0])}
              />

              {compressing ? (
                <div className="kdy-dropzone">
                  <span
                    className="kdy-spinner"
                    style={{
                      display: 'inline-block',
                      borderColor: 'rgba(212,175,55,0.3)',
                      borderTopColor: '#d4af37',
                      marginRight: '0.5rem',
                    }}
                  />
                  Compressing screenshot...
                </div>
              ) : screenshot ? (
                <div className="kdy-preview-box">
                  <img
                    src={screenshot.dataUrl}
                    alt="Payment screenshot preview"
                    className="kdy-preview-thumb"
                  />
                  <div style={{ flex: 1, minWidth: '140px' }}>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#f1f3f5' }}>
                      {screenshot.name || 'Payment screenshot'}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#4ade80' }}>
                      Ready ({Math.max(1, Math.round(screenshot.sizeBytes / 1024))} KB)
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="kdy-btn-outline kdy-btn-sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      className="kdy-btn-crimson kdy-btn-sm"
                      onClick={() => setScreenshot(null)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  className={`kdy-dropzone ${dragging ? 'is-dragging' : ''} ${
                    fieldErrors.payment_screenshot ? 'has-error' : ''
                  }`}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    handleFileSelected(e.dataTransfer.files?.[0]);
                  }}
                >
                  <div style={{ color: '#d4af37', fontWeight: 700, marginBottom: '0.2rem' }}>
                    Tap to upload or drag &amp; drop screenshot
                  </div>
                  <div style={{ color: '#9a9aa6', fontSize: '0.8rem' }}>
                    JPG, PNG, or WebP • Auto-compressed
                  </div>
                </div>
              )}

              {fieldErrors.payment_screenshot && (
                <div className="kdy-field-error" style={{ marginTop: '0.45rem' }}>
                  {fieldErrors.payment_screenshot}
                </div>
              )}
            </div>

            {/* Rules Checkbox */}
            <div className="kdy-form-section">
              <label className="kdy-checkbox-row">
                <input
                  type="checkbox"
                  checked={form.rules_acknowledged}
                  onChange={(e) => updateField('rules_acknowledged', e.target.checked)}
                />
                <span>
                  I have confirmed this player agreed to the tournament rules via WhatsApp. *
                </span>
              </label>
              {fieldErrors.rules_acknowledged && (
                <div className="kdy-field-error" style={{ marginTop: '0.4rem' }}>
                  {fieldErrors.rules_acknowledged}
                </div>
              )}
            </div>

            <div className="kdy-actions-row">
              <button
                type="submit"
                className="kdy-btn-gold"
                disabled={submitting || compressing}
              >
                {submitting ? (
                  <>
                    <span className="kdy-spinner" aria-hidden="true" />
                    Saving...
                  </>
                ) : (
                  'Add & Publish to Website'
                )}
              </button>
              <button
                type="button"
                className="kdy-btn-outline"
                disabled={submitting}
                onClick={onClose}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
