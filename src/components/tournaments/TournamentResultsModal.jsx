import { useEffect, useRef, useState } from 'react';
import { getTournamentResultPosters } from '../../config/tournamentConfig';
import { fetchTournamentResults } from '../../lib/tournamentsApi';

export default function TournamentResultsModal({
  tournament,
  onClose,
  onViewTeamsClick,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lightboxItem, setLightboxItem] = useState(null);
  const mouseDownTargetRef = useRef(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (lightboxItem) {
          setLightboxItem(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, lightboxItem]);

  useEffect(() => {
    if (!tournament?.slug) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');

    fetchTournamentResults(tournament.slug, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Unable to load tournament results.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [tournament?.slug]);

  if (!tournament) return null;

  const resolvedTournament = data?.tournament || tournament;
  const winnerName = resolvedTournament.winner_name || '';
  const runnerUpName = resolvedTournament.runner_up_name || '';

  // Combine folder posters (e.g. /winterclash/*.jpeg) with admin-uploaded screenshots
  const folderPosters = getTournamentResultPosters(tournament.slug);
  const dbScreenshots = data?.screenshots || [];
  const seenUrls = new Set();
  const galleryItems = [];

  for (const item of [...folderPosters, ...dbScreenshots]) {
    if (item?.image_url && !seenUrls.has(item.image_url)) {
      seenUrls.add(item.image_url);
      galleryItems.push(item);
    }
  }

  return (
    <div
      className="kdy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kdy-results-title"
      onMouseDown={(e) => {
        mouseDownTargetRef.current = e.target;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && mouseDownTargetRef.current === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="kdy-modal kdy-modal-wide">
        <div className="kdy-modal-header">
          <div>
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.45rem', flexWrap: 'wrap' }}>
              <span className="kdy-pill kdy-pill-gold">{resolvedTournament.game}</span>
              <span className="kdy-pill kdy-pill-closed">COMPLETED</span>
            </div>
            <h3 id="kdy-results-title" className="kdy-modal-title kdy-text-gold-metal">
              {resolvedTournament.name} — Results
            </h3>
          </div>
          <button
            type="button"
            className="kdy-close-btn"
            aria-label="Close results modal"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {/* Winners & Runners-Up Podium */}
        <div className="kdy-results-podium">
          <div className="kdy-podium-card is-winner">
            <div className="kdy-podium-rank">🏆 CHAMPIONS (1ST PLACE)</div>
            <div className="kdy-podium-name">
              {winnerName || 'To be announced'}
            </div>
          </div>

          <div className="kdy-podium-card is-runnerup">
            <div className="kdy-podium-rank">🥈 RUNNERS-UP (2ND PLACE)</div>
            <div className="kdy-podium-name">
              {runnerUpName || 'To be announced'}
            </div>
          </div>
        </div>

        {/* Posters & Match Screenshots */}
        <div className="kdy-results-gallery-section">
          <div className="kdy-results-section-heading">
            Official Posters & Match Screenshots
          </div>

          {loading ? (
            <div className="kdy-empty-state">Loading results & screenshots...</div>
          ) : error ? (
            <div className="kdy-form-banner-error">{error}</div>
          ) : galleryItems.length === 0 ? (
            <div className="kdy-empty-state">
              No posters or screenshots uploaded for this tournament yet.
            </div>
          ) : (
            <div className="kdy-results-gallery-grid">
              {galleryItems.map((item) => (
                <button
                  key={item.id || item.image_url}
                  type="button"
                  className="kdy-results-shot-card"
                  onClick={() => setLightboxItem(item)}
                >
                  <div className="kdy-results-shot-img-wrap">
                    <img
                      src={item.image_url}
                      alt={item.title || 'Tournament result'}
                      loading="lazy"
                      onError={(e) => {
                        const card = e.currentTarget.closest('.kdy-results-shot-card');
                        if (card) card.style.display = 'none';
                      }}
                    />
                  </div>
                  <div className="kdy-results-shot-caption">
                    {item.title || 'Match Screenshot'}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="kdy-modal-sticky-bar" style={{ marginTop: '1.25rem' }}>
          <button
            type="button"
            className="kdy-btn-outline"
            onClick={onViewTeamsClick}
          >
            View Teams
          </button>
          <button type="button" className="kdy-btn-gold" onClick={onClose}>
            Close
          </button>
        </div>
      </div>

      {/* Lightbox for full-size poster/screenshot */}
      {lightboxItem && (
        <div
          className="kdy-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.title || 'Screenshot preview'}
          onClick={() => setLightboxItem(null)}
        >
          <div className="kdy-lightbox-content" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="kdy-close-btn kdy-lightbox-close"
              aria-label="Close preview"
              onClick={() => setLightboxItem(null)}
            >
              ×
            </button>
            <img
              src={lightboxItem.image_url}
              alt={lightboxItem.title || 'Tournament result'}
              className="kdy-lightbox-img"
            />
            {lightboxItem.title && (
              <div className="kdy-lightbox-caption">{lightboxItem.title}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
