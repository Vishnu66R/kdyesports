import { getTournamentPoster } from '../../lib/tournamentsApi';
import PosterImage from './PosterImage';

export default function TournamentCard({
  tournament,
  loading,
  error,
  onRetry,
  onOpen,
  onViewTeams,
  onViewResults,
}) {
  if (loading) {
    return (
      <div className="kdy-tcard kdy-tcard-skeleton" aria-busy="true">
        <div className="kdy-skel-line" style={{ width: '40%' }} />
        <div className="kdy-skel-line" style={{ width: '78%', height: '22px' }} />
        <div className="kdy-skel-line" style={{ width: '65%' }} />
        <div className="kdy-skel-line" style={{ width: '100%', height: '10px', marginTop: '1.5rem' }} />
      </div>
    );
  }

  if (error || !tournament) {
    return (
      <div className="kdy-error-box">
        <div>{error || 'Unable to load tournament details.'}</div>
        <div>
          <button type="button" className="kdy-btn-crimson kdy-btn-sm" onClick={onRetry}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const maxTeams = Number(tournament.max_teams ?? 0);
  const registeredCount = Number(tournament.registered_count ?? 0);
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

  const posterUrl = getTournamentPoster(tournament);
  const hasLiveUrl = Boolean(tournament.live_url);

  let ctaText = 'View Details & Register →';
  if (isClosed) {
    ctaText = 'View Details & Teams →';
  } else if (waitlistOpen) {
    ctaText = 'View Details & Join Waitlist →';
  } else if (isFull) {
    ctaText = 'View Details & Teams →';
  }

  return (
    <div
      role="button"
      tabIndex={0}
      className={`kdy-tcard kdy-hud-corners ${isFull || isClosed ? 'is-full' : ''} ${hasLiveUrl ? 'is-live' : ''}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <div className="kdy-tcard-poster-wrap">
        <PosterImage
          src={posterUrl}
          alt={`${tournament.name} poster`}
          className="kdy-tcard-poster"
        />
        {hasLiveUrl && (
          <span className="kdy-live-pill kdy-tcard-live-overlay">
            <span className="kdy-live-dot" aria-hidden="true" />
            LIVE NOW
          </span>
        )}
        <span className={`kdy-pill ${statusClass} kdy-tcard-status-overlay`}>
          {!isClosed && !isFull && <span className="kdy-pill-dot" aria-hidden="true" />}
          {statusLabel}
        </span>
      </div>

      <h4 className="kdy-tcard-title">{tournament.name}</h4>
      <p className="kdy-tcard-sub">
        {tournament.game} • {tournament.mode} • {tournament.map_name}
      </p>

      <div className="kdy-tcard-meta-line">
        <span>{tournament.schedule_label}</span>
        <span>•</span>
        <span className="kdy-tcard-fee-badge">{tournament.entry_fee_label}</span>
      </div>

      <div className="kdy-progress-wrap">
        <div className="kdy-progress-header">
          <span>Slots Filled</span>
          <strong>
            {registeredCount} / {maxTeams} Teams
          </strong>
        </div>
        <div className="kdy-progress-track">
          <div
            className={`kdy-progress-fill ${isFull || isClosed ? 'is-full' : ''}`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      {isCompleted && (tournament.winner_name || tournament.runner_up_name) && (
        <div className="kdy-tcard-winners">
          {tournament.winner_name && (
            <div className="kdy-tcard-winner-row">
              <span>🏆 Winner:</span>
              <strong>{tournament.winner_name}</strong>
            </div>
          )}
          {tournament.runner_up_name && (
            <div className="kdy-tcard-winner-row">
              <span>🥈 Runner-Up:</span>
              <strong>{tournament.runner_up_name}</strong>
            </div>
          )}
        </div>
      )}

      <div className="kdy-tcard-footer">
        {isCompleted ? (
          <div className="kdy-tcard-completed-actions">
            <button
              type="button"
              className="kdy-btn-outline kdy-btn-sm"
              onClick={(e) => {
                e.stopPropagation();
                if (onViewTeams) onViewTeams();
              }}
            >
              View Teams
            </button>
            <button
              type="button"
              className="kdy-btn-gold kdy-btn-sm"
              onClick={(e) => {
                e.stopPropagation();
                if (onViewResults) onViewResults();
              }}
            >
              View Results
            </button>
          </div>
        ) : (
          <>
            <span>Prize: {tournament.prize_pool_label}</span>
            {hasLiveUrl ? (
              <a
                href={tournament.live_url}
                target="_blank"
                rel="noopener noreferrer"
                className="kdy-tcard-watch-live"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="kdy-live-dot" aria-hidden="true" />
                Watch Live ↗
              </a>
            ) : (
              <span>{ctaText}</span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
