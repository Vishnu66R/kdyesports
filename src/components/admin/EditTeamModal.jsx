import { useEffect, useState } from 'react';
import { adminUpdateRegistration, ApiError } from '../../lib/tournamentsApi';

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

function validateEditForm(form) {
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

  if (form.admin_note.trim().length > 300) {
    errors.admin_note = 'Admin note must be 300 characters or fewer.';
  }

  return errors;
}

export default function EditTeamModal({
  registration,
  adminSecret,
  onClose,
  onUpdated,
}) {
  const [form, setForm] = useState(() => ({
    team_name: registration?.team_name || '',
    team_tag: registration?.team_tag || '',
    igl_name: registration?.igl_name || '',
    whatsapp_number: registration?.whatsapp_number || '',
    igl_ign: registration?.igl_ign || '',
    igl_uid: registration?.igl_uid || '',
    player2_ign: registration?.player2_ign || '',
    player2_uid: registration?.player2_uid || '',
    sub_ign: registration?.sub_ign || '',
    sub_uid: registration?.sub_uid || '',
    payment_utr: registration?.payment_utr || '',
    admin_note: registration?.admin_note || '',
  }));

  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, saving]);

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (apiError) setApiError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errors = validateEditForm(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSaving(true);
    setApiError('');
    setFieldErrors({});

    try {
      const res = await adminUpdateRegistration(
        registration.id,
        {
          team_name: form.team_name.trim(),
          team_tag: form.team_tag.trim().toUpperCase(),
          igl_name: form.igl_name.trim(),
          whatsapp_number: normalizePhone(form.whatsapp_number),
          igl_ign: form.igl_ign.trim(),
          igl_uid: form.igl_uid.trim(),
          player2_ign: form.player2_ign.trim(),
          player2_uid: form.player2_uid.trim(),
          sub_ign: form.sub_ign.trim(),
          sub_uid: form.sub_uid.trim(),
          payment_utr: form.payment_utr.trim().toUpperCase(),
          admin_note: form.admin_note.trim(),
        },
        adminSecret
      );
      if (onUpdated) {
        onUpdated(res.registration);
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
      setApiError(err?.message || 'Failed to update team details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="kdy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kdy-edit-team-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div className="kdy-modal kdy-hud-corners">
        <div className="kdy-modal-header">
          <div>
            <h3 id="kdy-edit-team-title" className="kdy-modal-title">
              Edit Team Details
            </h3>
            <p style={{ color: '#a1a1aa', fontSize: '0.84rem', marginTop: '0.2rem' }}>
              {registration?.reg_code} • {registration?.team_name}
            </p>
          </div>
          <button
            type="button"
            className="kdy-close-btn"
            aria-label="Close Edit Team modal"
            disabled={saving}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {apiError && (
          <div className="kdy-form-banner-error" role="alert">
            {apiError}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="kdy-form-section-title">Team &amp; Contact</div>
          <div className="kdy-field-grid">
            <div className="kdy-field">
              <label htmlFor="edit_team_name">Team Name *</label>
              <input
                id="edit_team_name"
                type="text"
                maxLength={30}
                value={form.team_name}
                onChange={(e) => setField('team_name', e.target.value)}
              />
              {fieldErrors.team_name && (
                <div className="kdy-field-error">{fieldErrors.team_name}</div>
              )}
            </div>

            <div className="kdy-field">
              <label htmlFor="edit_team_tag">Team Tag (Optional)</label>
              <input
                id="edit_team_tag"
                type="text"
                maxLength={5}
                placeholder="e.g. KDY"
                value={form.team_tag}
                onChange={(e) => setField('team_tag', e.target.value.toUpperCase())}
              />
              {fieldErrors.team_tag && (
                <div className="kdy-field-error">{fieldErrors.team_tag}</div>
              )}
            </div>

            <div className="kdy-field">
              <label htmlFor="edit_igl_name">Player / IGL Full Name *</label>
              <input
                id="edit_igl_name"
                type="text"
                maxLength={50}
                value={form.igl_name}
                onChange={(e) => setField('igl_name', e.target.value)}
              />
              {fieldErrors.igl_name && (
                <div className="kdy-field-error">{fieldErrors.igl_name}</div>
              )}
            </div>

            <div className="kdy-field">
              <label htmlFor="edit_whatsapp">WhatsApp Number *</label>
              <input
                id="edit_whatsapp"
                type="tel"
                maxLength={14}
                value={form.whatsapp_number}
                onChange={(e) => setField('whatsapp_number', e.target.value)}
              />
              {fieldErrors.whatsapp_number && (
                <div className="kdy-field-error">{fieldErrors.whatsapp_number}</div>
              )}
            </div>
          </div>

          <div className="kdy-form-section-title" style={{ marginTop: '1.15rem' }}>
            In-Game Details (Optional)
          </div>
          <div className="kdy-field-grid">
            <div className="kdy-field">
              <label htmlFor="edit_igl_ign">IGL / Player 1 IGN</label>
              <input
                id="edit_igl_ign"
                type="text"
                maxLength={24}
                value={form.igl_ign}
                onChange={(e) => setField('igl_ign', e.target.value)}
              />
              {fieldErrors.igl_ign && (
                <div className="kdy-field-error">{fieldErrors.igl_ign}</div>
              )}
            </div>

            <div className="kdy-field">
              <label htmlFor="edit_igl_uid">IGL / Player 1 UID</label>
              <input
                id="edit_igl_uid"
                type="text"
                inputMode="numeric"
                maxLength={15}
                value={form.igl_uid}
                onChange={(e) => setField('igl_uid', e.target.value)}
              />
              {fieldErrors.igl_uid && (
                <div className="kdy-field-error">{fieldErrors.igl_uid}</div>
              )}
            </div>

            <div className="kdy-field">
              <label htmlFor="edit_p2_ign">Player 2 IGN</label>
              <input
                id="edit_p2_ign"
                type="text"
                maxLength={24}
                value={form.player2_ign}
                onChange={(e) => setField('player2_ign', e.target.value)}
              />
              {fieldErrors.player2_ign && (
                <div className="kdy-field-error">{fieldErrors.player2_ign}</div>
              )}
            </div>

            <div className="kdy-field">
              <label htmlFor="edit_p2_uid">Player 2 UID</label>
              <input
                id="edit_p2_uid"
                type="text"
                inputMode="numeric"
                maxLength={15}
                value={form.player2_uid}
                onChange={(e) => setField('player2_uid', e.target.value)}
              />
              {fieldErrors.player2_uid && (
                <div className="kdy-field-error">{fieldErrors.player2_uid}</div>
              )}
            </div>

            <div className="kdy-field">
              <label htmlFor="edit_sub_ign">Substitute IGN</label>
              <input
                id="edit_sub_ign"
                type="text"
                maxLength={24}
                value={form.sub_ign}
                onChange={(e) => setField('sub_ign', e.target.value)}
              />
              {fieldErrors.sub_ign && (
                <div className="kdy-field-error">{fieldErrors.sub_ign}</div>
              )}
            </div>

            <div className="kdy-field">
              <label htmlFor="edit_sub_uid">Substitute UID</label>
              <input
                id="edit_sub_uid"
                type="text"
                inputMode="numeric"
                maxLength={15}
                value={form.sub_uid}
                onChange={(e) => setField('sub_uid', e.target.value)}
              />
              {fieldErrors.sub_uid && (
                <div className="kdy-field-error">{fieldErrors.sub_uid}</div>
              )}
            </div>
          </div>

          <div className="kdy-form-section-title" style={{ marginTop: '1.15rem' }}>
            Payment &amp; Admin Notes
          </div>
          <div className="kdy-field-grid">
            <div className="kdy-field">
              <label htmlFor="edit_utr">Payment UTR</label>
              <input
                id="edit_utr"
                type="text"
                maxLength={30}
                value={form.payment_utr}
                onChange={(e) => setField('payment_utr', e.target.value.toUpperCase())}
              />
              {fieldErrors.payment_utr && (
                <div className="kdy-field-error">{fieldErrors.payment_utr}</div>
              )}
            </div>

            <div className="kdy-field">
              <label htmlFor="edit_admin_note">Admin Note</label>
              <input
                id="edit_admin_note"
                type="text"
                maxLength={300}
                value={form.admin_note}
                onChange={(e) => setField('admin_note', e.target.value)}
              />
              {fieldErrors.admin_note && (
                <div className="kdy-field-error">{fieldErrors.admin_note}</div>
              )}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.65rem',
              marginTop: '1.35rem',
            }}
          >
            <button
              type="button"
              className="kdy-btn-outline kdy-btn-sm"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </button>
            <button type="submit" className="kdy-btn-gold kdy-btn-sm" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
