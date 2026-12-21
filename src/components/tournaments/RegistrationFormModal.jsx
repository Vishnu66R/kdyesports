import { useEffect, useRef, useState } from 'react';
import { PAYMENT_CONFIG } from '../../config/tournamentConfig';
import { compressScreenshot } from '../../lib/compressScreenshot';
import { ApiError, formatUtcToIst, registerTeam } from '../../lib/tournamentsApi';

const TAG_REGEX = /^[A-Z0-9]{2,5}$/;
const UID_REGEX = /^\d{6,15}$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;
const UTR_REGEX = /^[A-Z0-9]{6,30}$/;

function normalizePhone(raw) {
  let digits = raw.trim().replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

function validateForm(form, isWaitlistMode, hasScreenshot) {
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

  if (!isWaitlistMode && !hasScreenshot) {
    errors.payment_screenshot = 'Please upload your GPay payment screenshot.';
  }

  if (!form.terms_accepted) {
    errors.terms_accepted = 'You must confirm the rules and accuracy of your details.';
  }

  return errors;
}

export default function RegistrationFormModal({
  tournament,
  onClose,
  onSuccess,
  onViewTeams,
}) {
  const isWaitlistMode = Boolean(tournament?.is_full && tournament?.waitlist_open);

  const [form, setForm] = useState({
    team_name: '',
    igl_name: '',
    whatsapp_number: '',
    team_tag: '',
    igl_ign: '',
    igl_uid: '',
    player2_ign: '',
    player2_uid: '',
    sub_ign: '',
    sub_uid: '',
    payment_utr: '',
    terms_accepted: false,
  });

  const [showOptional, setShowOptional] = useState(false);
  const [screenshot, setScreenshot] = useState(null); // { dataUrl, sizeBytes, width, height, name }
  const [compressing, setCompressing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [qrFailed, setQrFailed] = useState(false);
  const [copiedGpay, setCopiedGpay] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resultData, setResultData] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [lockShake, setLockShake] = useState(false);
  const [lockHint, setLockHint] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const fileInputRef = useRef(null);
  const lockTimerRef = useRef(null);

  const isDirty = Boolean(
    form.team_name.trim() ||
      form.igl_name.trim() ||
      form.whatsapp_number.trim() ||
      form.team_tag.trim() ||
      form.igl_ign.trim() ||
      form.igl_uid.trim() ||
      form.player2_ign.trim() ||
      form.player2_uid.trim() ||
      form.sub_ign.trim() ||
      form.sub_uid.trim() ||
      form.payment_utr.trim() ||
      form.terms_accepted ||
      screenshot
  );

  const requestClose = () => {
    if (submitting) return;
    if (!resultData && isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  const triggerLockFeedback = () => {
    setLockShake(false);
    setLockHint(true);
    requestAnimationFrame(() => setLockShake(true));
    if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
    lockTimerRef.current = setTimeout(() => {
      setLockShake(false);
    }, 340);
  };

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
        if (!resultData && isDirty) {
          setConfirmDiscard(true);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submitting, resultData, isDirty]);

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

  const handleFileSelected = async (file) => {
    if (!file) return;
    setCompressing(true);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.payment_screenshot;
      return next;
    });
    if (apiError) setApiError('');

    try {
      const compressed = await compressScreenshot(file);
      setScreenshot({
        ...compressed,
        name: file.name,
      });
    } catch (err) {
      setScreenshot(null);
      setFieldErrors((prev) => ({
        ...prev,
        payment_screenshot: err?.message || 'Failed to process screenshot.',
      }));
    } finally {
      setCompressing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleCopyGpay = async () => {
    try {
      await navigator.clipboard.writeText(PAYMENT_CONFIG.gpayRawDigits || PAYMENT_CONFIG.gpayNumber);
      setCopiedGpay(true);
      setTimeout(() => setCopiedGpay(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleCopyCode = async () => {
    if (!resultData?.registration?.reg_code) return;
    try {
      await navigator.clipboard.writeText(resultData.registration.reg_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || compressing) return;

    const errors = validateForm(form, isWaitlistMode, Boolean(screenshot?.dataUrl));
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setApiError('Please fix the highlighted fields before submitting.');
      return;
    }

    setSubmitting(true);
    setApiError('');
    setFieldErrors({});

    try {
      const payload = {
        team_name: form.team_name.trim(),
        igl_name: form.igl_name.trim(),
        whatsapp_number: normalizePhone(form.whatsapp_number),
        team_tag: form.team_tag.trim().replace(/\s+/g, '').toUpperCase(),
        igl_ign: form.igl_ign.trim(),
        igl_uid: form.igl_uid.trim(),
        player2_ign: form.player2_ign.trim(),
        player2_uid: form.player2_uid.trim(),
        sub_ign: form.sub_ign.trim(),
        sub_uid: form.sub_uid.trim(),
        payment_utr: form.payment_utr.trim().replace(/\s+/g, '').toUpperCase(),
        terms_accepted: form.terms_accepted,
        ...(isWaitlistMode ? {} : { payment_screenshot: screenshot?.dataUrl }),
      };

      const result = await registerTeam(tournament.slug, payload);
      setResultData(result);
      onSuccess?.(result);
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
      setApiError(err?.message || 'Registration failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmation = resultData?.registration;
  const isWaitlistSuccess = resultData?.mode === 'waitlist';

  return (
    <div
      className="kdy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kdy-reg-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          triggerLockFeedback();
        }
      }}
    >
      <div className={`kdy-modal ${lockShake ? 'kdy-modal-shake' : ''}`}>
        <div className="kdy-modal-header">
          <div>
            <span className="kdy-pill kdy-pill-gold" style={{ marginBottom: '0.45rem' }}>
              {tournament.name}
            </span>
            <h3 id="kdy-reg-title" className="kdy-modal-title kdy-text-gold-metal">
              {confirmation
                ? isWaitlistSuccess
                  ? 'Added to Waitlist!'
                  : 'Successfully Registered!'
                : isWaitlistMode
                ? 'Join Tournament Waitlist'
                : 'Team Registration'}
            </h3>
          </div>
          <button
            type="button"
            className="kdy-close-btn"
            aria-label="Close registration modal"
            disabled={submitting}
            onClick={requestClose}
          >
            ×
          </button>
        </div>

        {lockHint && (
          <div className="kdy-lock-hint" role="status">
            Use X to close
          </div>
        )}

        {confirmDiscard && !confirmation && (
          <div className="kdy-discard-bar" role="alertdialog" aria-label="Confirm discard">
            <strong>Discard your registration details?</strong>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="kdy-btn-outline kdy-btn-sm"
                onClick={() => setConfirmDiscard(false)}
              >
                Keep Editing
              </button>
              <button
                type="button"
                className="kdy-btn-crimson kdy-btn-sm"
                onClick={onClose}
              >
                Discard & Close
              </button>
            </div>
          </div>
        )}

        {confirmation ? (
          <div className="kdy-confirm-card">
            <div className="kdy-check-badge" aria-hidden="true">✓</div>
            <span
              className={`kdy-pill ${isWaitlistSuccess ? 'kdy-pill-waitlist' : 'kdy-pill-pending'}`}
              style={{ marginBottom: '0.75rem' }}
            >
              {isWaitlistSuccess ? 'Waitlist' : 'Pending Admin Verification'}
            </span>

            <h4 style={{ fontFamily: '"Chakra Petch", Arial, sans-serif', fontSize: '1.35rem', color: '#f1f3f5' }}>
              {isWaitlistSuccess ? 'Added to Waitlist!' : 'Successfully Registered!'}
            </h4>

            <div className="kdy-reg-code-box">
              <span className="kdy-reg-code">{confirmation.reg_code}</span>
              <button
                type="button"
                className="kdy-btn-outline kdy-btn-sm"
                onClick={handleCopyCode}
              >
                {copiedCode ? 'Copied!' : 'Copy Code'}
              </button>
            </div>

            <div className="kdy-ticket-divider" aria-hidden="true" />

            <div className="kdy-details-grid" style={{ textAlign: 'left', marginTop: '0.5rem' }}>
              <div className="kdy-detail-item">
                <span className="kdy-detail-label">Team Name</span>
                <span className="kdy-detail-value">{confirmation.team_name}</span>
              </div>
              <div className="kdy-detail-item">
                <span className="kdy-detail-label">IGL / Player Name</span>
                <span className="kdy-detail-value">{confirmation.igl_name}</span>
              </div>
              <div className="kdy-detail-item" style={{ gridColumn: '1 / -1' }}>
                <span className="kdy-detail-label">Registered At (IST)</span>
                <span className="kdy-detail-value">{formatUtcToIst(confirmation.registered_at)}</span>
              </div>
            </div>

            <p style={{ color: '#e4e4e7', fontSize: '0.94rem', lineHeight: 1.55, margin: '0.75rem 0 0.25rem' }}>
              {isWaitlistSuccess
                ? 'You have been added to the waitlist! No payment was collected right now — our admin will message you via WhatsApp if a slot opens or if capacity expands. Please screenshot this page for your reference.'
                : 'You have been successfully registered! You will receive a verification message and further details (confirmed slot number, match schedule, bracket, and Room ID/Pass) from the KDY Esports admin via WhatsApp shortly. Please screenshot this page for your reference.'}
            </p>

            <div className="kdy-actions-row">
              <button type="button" className="kdy-btn-gold" onClick={onViewTeams}>
                View Registered Teams
              </button>
              <button type="button" className="kdy-btn-outline" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            {isWaitlistMode && (
              <div className="kdy-waitlist-banner" role="status">
                <strong>Slots are currently full — join the Waitlist for FREE.</strong> No payment
                screenshot needed right now; our admin will WhatsApp you if a slot opens or if
                slots expand!
              </div>
            )}

            {apiError && (
              <div className="kdy-form-banner-error" role="alert">
                {apiError}
              </div>
            )}

            {/* Required Fields */}
            <div className="kdy-form-section">
              <div className="kdy-form-section-title">Required Team & Contact Details</div>
              <div className="kdy-field-grid">
                <div className="kdy-field">
                  <label htmlFor="team_name">Team Name *</label>
                  <input
                    id="team_name"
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
                  <label htmlFor="igl_name">Player / IGL Full Name *</label>
                  <input
                    id="igl_name"
                    type="text"
                    maxLength={50}
                    placeholder="Your full name"
                    value={form.igl_name}
                    onChange={(e) => updateField('igl_name', e.target.value)}
                    className={fieldErrors.igl_name ? 'has-error' : ''}
                  />
                  {fieldErrors.igl_name && (
                    <span className="kdy-field-error">{fieldErrors.igl_name}</span>
                  )}
                </div>

                <div className="kdy-field" style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="whatsapp_number">WhatsApp Contact Number *</label>
                  <div className={`kdy-phone-wrap ${fieldErrors.whatsapp_number ? 'has-error' : ''}`}>
                    <span className="kdy-phone-prefix">+91</span>
                    <input
                      id="whatsapp_number"
                      type="tel"
                      inputMode="numeric"
                      maxLength={14}
                      placeholder="10-digit WhatsApp number (e.g. 9876543210)"
                      value={form.whatsapp_number}
                      onChange={(e) => updateField('whatsapp_number', e.target.value)}
                    />
                  </div>
                  {fieldErrors.whatsapp_number && (
                    <span className="kdy-field-error">{fieldErrors.whatsapp_number}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Collapsible Optional Section */}
            <div className="kdy-form-section">
              <button
                type="button"
                className="kdy-sub-toggle"
                aria-expanded={showOptional}
                onClick={() => setShowOptional((prev) => !prev)}
              >
                <span>Add In-Game Roster / UTR Details (Optional — can also be confirmed via WhatsApp)</span>
                <span>{showOptional ? '−' : '+'}</span>
              </button>

              {showOptional && (
                <div className="kdy-field-grid" style={{ marginTop: '0.9rem' }}>
                  <div className="kdy-field">
                    <label htmlFor="team_tag">Team Tag (2–5 chars)</label>
                    <input
                      id="team_tag"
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
                    <label htmlFor="payment_utr">12-Digit UPI Transaction ID / UTR</label>
                    <input
                      id="payment_utr"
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
                    <label htmlFor="igl_ign">IGL IGN</label>
                    <input
                      id="igl_ign"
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
                    <label htmlFor="igl_uid">IGL UID</label>
                    <input
                      id="igl_uid"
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
                    <label htmlFor="player2_ign">Player 2 IGN</label>
                    <input
                      id="player2_ign"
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
                    <label htmlFor="player2_uid">Player 2 UID</label>
                    <input
                      id="player2_uid"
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
                    <label htmlFor="sub_ign">Substitute IGN</label>
                    <input
                      id="sub_ign"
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
                    <label htmlFor="sub_uid">Substitute UID</label>
                    <input
                      id="sub_uid"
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
                </div>
              )}
            </div>

            {/* GPay Payment Block & Screenshot Upload (Hidden in Waitlist Mode) */}
            {!isWaitlistMode && (
              <>
                <div className="kdy-gpay-card kdy-hud-corners">
                  <div className="kdy-form-section-title">
                    Pay Entry Fee — {tournament.entry_fee_label}
                  </div>
                  <div className="kdy-gpay-grid">
                    <div className="kdy-gpay-qr-col">
                      <div className="kdy-gpay-qr-frame">
                        {qrFailed ? (
                          <div className="kdy-gpay-qr-fallback">
                            QR image unavailable — use GPay number on the right
                          </div>
                        ) : (
                          <img
                            src={PAYMENT_CONFIG.gpayQrImage}
                            alt="GPay QR Code"
                            onError={() => setQrFailed(true)}
                          />
                        )}
                      </div>
                      {!qrFailed && (
                        <a
                          href={PAYMENT_CONFIG.gpayQrImage}
                          download="kdy-gpay-qr.png"
                          className="kdy-btn-outline kdy-btn-sm"
                        >
                          Download QR
                        </a>
                      )}
                    </div>

                    <div>
                      <p style={{ color: '#e4e4e7', fontSize: '0.92rem' }}>
                        Send {tournament.entry_fee_label} via GPay / any UPI app to this number:
                      </p>
                      <div className="kdy-gpay-number-row">
                        <span className="kdy-gpay-number">{PAYMENT_CONFIG.gpayNumber}</span>
                        <button
                          type="button"
                          className="kdy-btn-outline kdy-btn-sm"
                          onClick={handleCopyGpay}
                        >
                          {copiedGpay ? 'Copied!' : 'Copy Number'}
                        </button>
                      </div>
                      <p style={{ color: '#a1a1aa', fontSize: '0.86rem' }}>
                        Banking Name:{' '}
                        <strong style={{ color: '#f1f3f5' }}>
                          {PAYMENT_CONFIG.gpayAccountName}
                        </strong>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="kdy-form-section">
                  <div className="kdy-form-section-title">Upload Payment Screenshot *</div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => handleFileSelected(e.target.files?.[0])}
                  />

                  {compressing ? (
                    <div className="kdy-dropzone">
                      <span className="kdy-spinner" style={{ display: 'inline-block', borderColor: 'rgba(212,175,55,0.3)', borderTopColor: '#d4af37', marginRight: '0.5rem' }} />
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
                      <div style={{ color: '#d4af37', fontWeight: 700, marginBottom: '0.25rem' }}>
                        Tap to upload or drag & drop screenshot
                      </div>
                      <div style={{ color: '#9a9aa6', fontSize: '0.82rem' }}>
                        JPG, PNG, or WebP • Auto-compressed for fast upload
                      </div>
                    </div>
                  )}

                  {fieldErrors.payment_screenshot && (
                    <div className="kdy-field-error" style={{ marginTop: '0.45rem' }}>
                      {fieldErrors.payment_screenshot}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Agreement */}
            <div className="kdy-form-section">
              <label className="kdy-checkbox-row">
                <input
                  type="checkbox"
                  checked={form.terms_accepted}
                  onChange={(e) => updateField('terms_accepted', e.target.checked)}
                />
                <span>
                  {isWaitlistMode
                    ? `I confirm all details are accurate and our team agrees to adhere to all ${tournament.name} rules if promoted from the waitlist. *`
                    : `I confirm all details and my payment screenshot are genuine, and our team agrees to adhere to all ${tournament.name} rules, fair-play checks, and admin decisions. *`}
                </span>
              </label>
              {fieldErrors.terms_accepted && (
                <div className="kdy-field-error" style={{ marginTop: '0.4rem' }}>
                  {fieldErrors.terms_accepted}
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
                    Submitting...
                  </>
                ) : isWaitlistMode ? (
                  'Join Waitlist'
                ) : (
                  'Complete Registration'
                )}
              </button>
              <button
                type="button"
                className="kdy-btn-outline"
                disabled={submitting}
                onClick={requestClose}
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
