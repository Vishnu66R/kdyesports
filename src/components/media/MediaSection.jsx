import { useState } from 'react';
import { getTournamentPoster, getYoutubeThumbnail } from '../../lib/tournamentsApi';
import PosterImage from '../tournaments/PosterImage';

const TYPE_LABELS = {
  video: 'VIDEO',
  highlight: 'HIGHLIGHT',
  image: 'GALLERY',
  stream: 'REPLAY',
};

export default function MediaSection({ tournaments, mediaItems, loading }) {
  const [lightboxImage, setLightboxImage] = useState(null);

  const liveTournaments = (tournaments || []).filter((t) => Boolean(t.live_url));
  const hasAnyContent = liveTournaments.length > 0 || (mediaItems || []).length > 0;

  return (
    <section id="media">
      <h2>Live & Media</h2>
      <p className="lead">
        Watch live tournament broadcasts, match highlights, and official KDY Esports media.
      </p>

      {/* Active Live Tournament Streams */}
      {liveTournaments.length > 0 && (
        <>
          <div className="row">
            <h3>
              <span className="dot red"></span>Live Now
            </h3>
          </div>

          <div className="kdy-live-grid">
            {liveTournaments.map((t) => {
              const thumb = getYoutubeThumbnail(t.live_url) || getTournamentPoster(t);
              return (
                <a
                  key={t.slug}
                  href={t.live_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="kdy-live-card kdy-hud-corners"
                >
                  <div className="kdy-live-card-thumb">
                    <PosterImage src={thumb} alt={`${t.name} live stream`} />
                    <span className="kdy-live-pill kdy-live-card-badge">
                      <span className="kdy-live-dot" aria-hidden="true" />
                      LIVE NOW
                    </span>
                    <span className="kdy-live-play-icon" aria-hidden="true">
                      ▶
                    </span>
                  </div>
                  <div className="kdy-live-card-body">
                    <div className="kdy-live-card-meta">
                      {t.game} • {t.mode}
                    </div>
                    <h4 className="kdy-live-card-title">{t.name}</h4>
                    <p className="kdy-live-card-sub">
                      {t.stream_label || 'Official Tournament Live Broadcast'}
                    </p>
                    <span className="kdy-btn-crimson kdy-btn-sm" style={{ alignSelf: 'flex-start', marginTop: 'auto' }}>
                      Watch Live Stream ↗
                    </span>
                  </div>
                </a>
              );
            })}
          </div>
        </>
      )}

      {/* Published Media & Highlights */}
      <div className="row">
        <h3>
          <span className="dot gold"></span>Highlights & Gallery
        </h3>
      </div>

      {loading ? (
        <div className="kdy-empty-card">Loading media...</div>
      ) : !hasAnyContent ? (
        <div className="kdy-empty-card">
          No live streams or media highlights yet. Check back on match day!
        </div>
      ) : mediaItems.length === 0 ? (
        <div className="kdy-empty-card">
          No highlights uploaded yet. Watch the live tournament stream above!
        </div>
      ) : (
        <div className="kdy-media-grid">
          {mediaItems.map((item) => {
            const isImage = item.media_type === 'image';
            const thumb =
              item.thumbnail_url ||
              (isImage ? item.url : getYoutubeThumbnail(item.url));

            if (isImage) {
              return (
                <button
                  key={item.id}
                  type="button"
                  className="kdy-media-card kdy-hud-corners"
                  onClick={() => setLightboxImage(item)}
                >
                  <div className="kdy-media-thumb">
                    <PosterImage src={thumb} alt={item.title} />
                    <span className="kdy-pill kdy-pill-gold kdy-media-type-badge">
                      {TYPE_LABELS[item.media_type] || 'MEDIA'}
                    </span>
                  </div>
                  <div className="kdy-media-body">
                    {item.tournament_name && (
                      <div className="kdy-media-tname">{item.tournament_name}</div>
                    )}
                    <h4 className="kdy-media-title">{item.title}</h4>
                    {item.description && <p className="kdy-media-desc">{item.description}</p>}
                  </div>
                </button>
              );
            }

            return (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="kdy-media-card kdy-hud-corners"
              >
                <div className="kdy-media-thumb">
                  <PosterImage src={thumb} alt={item.title} />
                  <span className="kdy-pill kdy-pill-gold kdy-media-type-badge">
                    {TYPE_LABELS[item.media_type] || 'VIDEO'}
                  </span>
                  <span className="kdy-live-play-icon" aria-hidden="true">
                    ▶
                  </span>
                </div>
                <div className="kdy-media-body">
                  {item.tournament_name && (
                    <div className="kdy-media-tname">{item.tournament_name}</div>
                  )}
                  <h4 className="kdy-media-title">{item.title}</h4>
                  {item.description && <p className="kdy-media-desc">{item.description}</p>}
                  <span className="kdy-media-link-hint">Watch / Open ↗</span>
                </div>
              </a>
            );
          })}
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxImage && (
        <div
          className="kdy-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxImage(null);
          }}
        >
          <div className="kdy-modal" style={{ maxWidth: '820px' }}>
            <div className="kdy-modal-header">
              <div>
                <h3 className="kdy-modal-title kdy-text-gold-metal">{lightboxImage.title}</h3>
                {lightboxImage.tournament_name && (
                  <div style={{ color: '#a1a1aa', fontSize: '0.84rem', marginTop: '0.2rem' }}>
                    {lightboxImage.tournament_name}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="kdy-close-btn"
                aria-label="Close image preview"
                onClick={() => setLightboxImage(null)}
              >
                ×
              </button>
            </div>
            <div style={{ textAlign: 'center', background: '#07070a', borderRadius: '8px', padding: '0.5rem' }}>
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                style={{ maxWidth: '100%', maxHeight: '72vh', objectFit: 'contain', borderRadius: '6px' }}
              />
            </div>
            {lightboxImage.description && (
              <p style={{ color: '#d4d4d8', fontSize: '0.9rem', marginTop: '0.85rem' }}>
                {lightboxImage.description}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
