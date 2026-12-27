import { useEffect, useRef } from 'react';
import { getTournamentPoster } from '../../lib/tournamentsApi';
import PosterImage from './PosterImage';

export default function TournamentDetailsModal({
  tournament,
  onClose,
  onRegisterClick,
  onViewTeamsClick,
  onViewResultsClick,
}) {
  const mouseDownTargetRef = useRef(null);
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  if (!tournament) return null;

  const maxTeams = Number(tournament.max_teams ?? 0);
  const registeredCount = Number(tournament.registered_count ?? 0);
  const confirmedCount = Number(tournament.confirmed_count ?? 0);
  const pendingCount = Number(tournament.pending_count ?? 0);
  const waitlistCount = Number(tournament.waitlist_count ?? 0);
  const isFull = Boolean(tournament.is_full);
  const isCompleted = tournament.status === 'completed';
  const isClosed = tournament.status !== 'open';
  const waitlistOpen = Boolean(tournament.waitlist_open);
  const percent = maxTeams > 0 ? Math.min(100, Math.round((registeredCount / maxTeams) * 100)) : 0;

  let statusLabel = 'OPEN';
  let statusClass = 'kdy-pill-open';
  if (isClosed) {
    statusLabel = tournament.status.toUpperCase();
    statusClass = 'kdy-pill-closed';
  } else if (waitlistOpen) {
    statusLabel = 'WAITLIST OPEN';
    statusClass = 'kdy-pill-waitlist';
  } else if (isFull) {
    statusLabel = 'SLOTS FULL';
    statusClass = 'kdy-pill-full';
  }

  let registerLabel = 'Register';
  let registerDisabled = false;
  if (isClosed) {
    registerLabel = 'Registration Closed';
    registerDisabled = true;
  } else if (waitlistOpen) {
    registerLabel = 'Join Waitlist';
  } else if (isFull) {
    registerLabel = `Slots Full (${maxTeams}/${maxTeams})`;
    registerDisabled = true;
  }

  const posterUrl = getTournamentPoster(tournament);

  return (
    <div
      className="kdy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kdy-details-title"
      onMouseDown={(e) => {
        mouseDownTargetRef.current = e.target;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && mouseDownTargetRef.current === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="kdy-modal kdy-modal-split">
        <div className="kdy-modal-split-body">
          <div className="kdy-modal-split-poster-col">
            <div className="kdy-modal-split-poster-box">
              <PosterImage
                src={posterUrl}
                alt={`${tournament.name} poster`}
              />
            </div>
          </div>

          <div className="kdy-modal-split-info-col">
            <div className="kdy-modal-header">
              <div>
                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.45rem', flexWrap: 'wrap' }}>
                  <span className="kdy-pill kdy-pill-gold">{tournament.game}</span>
                  <span className={`kdy-pill ${statusClass}`}>{statusLabel}</span>
                </div>
                <h3 id="kdy-details-title" className="kdy-modal-title kdy-text-gold-metal">
                  {tournament.name}
                </h3>
              </div>
              <button
                type="button"
                className="kdy-close-btn"
                aria-label="Close modal"
                onClick={onClose}
              >
                ×
              </button>
            </div>

            <div className="kdy-details-grid">
              <div className="kdy-detail-item">
                <span className="kdy-detail-label">Game & Mode</span>
                <span className="kdy-detail-value">
                  {tournament.game} • {tournament.mode}
                </span>
              </div>
              <div className="kdy-detail-item">
                <span className="kdy-detail-label">Map</span>
                <span className="kdy-detail-value">{tournament.map_name}</span>
              </div>
              <div className="kdy-detail-item">
                <span className="kdy-detail-label">Schedule</span>
                <span className="kdy-detail-value">{tournament.schedule_label}</span>
              </div>
              <div className="kdy-detail-item">
                <span className="kdy-detail-label">Check-in</span>
                <span className="kdy-detail-value">{tournament.checkin_label}</span>
              </div>
              <div className="kdy-detail-item">
                <span className="kdy-detail-label">Entry Fee</span>
                <span className="kdy-detail-value" style={{ color: '#d4af37' }}>
                  {tournament.entry_fee_label}
                </span>
              </div>
              <div className="kdy-detail-item">
                <span className="kdy-detail-label">Prize Pool</span>
                <span className="kdy-detail-value kdy-text-gold-metal">
                  {tournament.prize_pool_label}
                </span>
              </div>
              <div className="kdy-detail-item" style={{ gridColumn: '1 / -1' }}>
                <span className="kdy-detail-label">Live Stream</span>
                {tournament.live_url ? (
                  <div className="kdy-modal-live-banner">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.2rem' }}>
                        <span className="kdy-live-pill">
                          <span className="kdy-live-dot" aria-hidden="true" />
                          LIVE NOW
                        </span>
                        <strong style={{ color: '#f4f5f7', fontSize: '0.92rem' }}>
                          {tournament.stream_label || 'Tournament Live Stream'}
                        </strong>
                      </div>
                    </div>
                    <a
                      href={tournament.live_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="kdy-btn-crimson kdy-btn-sm"
                    >
                      Watch Live ↗
                    </a>
                  </div>
                ) : (
                  <span className="kdy-detail-value">{tournament.stream_label}</span>
                )}
              </div>
            </div>

            <div className="kdy-rules-box">
              <strong>Rules Summary</strong>
              <p>{tournament.rules_summary}</p>
            </div>

            {isCompleted && (tournament.winner_name || tournament.runner_up_name) && (
              <div className="kdy-rules-box" style={{ borderColor: 'rgba(212, 175, 55, 0.45)' }}>
                <strong>Tournament Results</strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.35rem', fontSize: '0.92rem' }}>
                  {tournament.winner_name && (
                    <div>
                      🏆 <span style={{ color: '#a1a1aa' }}>Champions:</span>{' '}
                      <strong style={{ color: '#f3d97d' }}>{tournament.winner_name}</strong>
                    </div>
                  )}
                  {tournament.runner_up_name && (
                    <div>
                      🥈 <span style={{ color: '#a1a1aa' }}>Runners-Up:</span>{' '}
                      <strong style={{ color: '#e4e4e7' }}>{tournament.runner_up_name}</strong>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="kdy-progress-wrap">
              <div className="kdy-progress-header">
                <span>Registration Capacity</span>
                <strong>
                  {registeredCount} / {maxTeams} Teams Filled
                </strong>
              </div>
              <div className="kdy-progress-track">
                <div
                  className={`kdy-progress-fill ${isFull || isClosed ? 'is-full' : ''}`}
                  style={{ width: `${percent}%` }}
                />
              </div>
              <div className="kdy-slot-breakdown">
                {confirmedCount} Verified • {pendingCount} Pending Verification
                {waitlistCount > 0 ? ` • ${waitlistCount} on Waitlist` : ''}
              </div>
            </div>
          </div>
        </div>

        <div className="kdy-modal-sticky-bar">
          {tournament.live_url && (
            <a
              href={tournament.live_url}
              target="_blank"
              rel="noopener noreferrer"
              className="kdy-btn-crimson"
            >
              Watch Live ↗
            </a>
          )}
          {isCompleted ? (
            <>
              <button
                type="button"
                className="kdy-btn-gold"
                onClick={onViewResultsClick}
              >
                🏆 View Results
              </button>
              <button
                type="button"
                className="kdy-btn-outline"
                onClick={onViewTeamsClick}
              >
                View Teams ({registeredCount}/{maxTeams})
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="kdy-btn-gold"
                disabled={registerDisabled}
                onClick={onRegisterClick}
              >
                {registerLabel}
              </button>
              <button
                type="button"
                className="kdy-btn-outline"
                onClick={onViewTeamsClick}
              >
                View Registered Teams ({registeredCount}/{maxTeams})
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
