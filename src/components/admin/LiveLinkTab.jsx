import { useEffect, useState } from 'react';
import { adminUpdateLiveLink } from '../../lib/tournamentsApi';

export default function LiveLinkTab({
  tournaments,
  adminSecret,
  onTournamentUpdated,
  onNotify,
}) {
  const [selectedSlug, setSelectedSlug] = useState(() => tournaments[0]?.slug || '');
  const [liveUrl, setLiveUrl] = useState('');
  const [streamLabel, setStreamLabel] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedSlug && tournaments.length > 0) {
      setSelectedSlug(tournaments[0].slug);
    }
  }, [tournaments, selectedSlug]);

  const selectedTournament = tournaments.find((t) => t.slug === selectedSlug) || null;

  useEffect(() => {
    if (selectedTournament) {
      setLiveUrl(selectedTournament.live_url || '');
      setStreamLabel(selectedTournament.stream_label || '');
    }
  }, [selectedSlug, selectedTournament]);

  const activeLiveTournaments = tournaments.filter((t) => Boolean(t.live_url));

  const handleSave = async (e) => {
    e.preventDefault();
    if (!selectedSlug) return;
    setSaving(true);
    onNotify({ error: '', success: '' });
    try {
      const res = await adminUpdateLiveLink(
        selectedSlug,
        {
          live_url: liveUrl.trim(),
          stream_label: streamLabel.trim(),
        },
        adminSecret
      );
      onTournamentUpdated(res.tournament);
      onNotify({
        error: '',
        success: res.tournament.live_url
          ? `Live link published for ${res.tournament.name}! It now appears on the tournament and in the Media section.`
          : `Live link cleared for ${res.tournament.name}.`,
      });
    } catch (err) {
      onNotify({ error: err?.message || 'Failed to update live link.', success: '' });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickClear = async (tournament) => {
    setSaving(true);
    onNotify({ error: '', success: '' });
    try {
      const res = await adminUpdateLiveLink(
        tournament.slug,
        { live_url: '' },
        adminSecret
      );
      onTournamentUpdated(res.tournament);
      if (tournament.slug === selectedSlug) {
        setLiveUrl('');
      }
      onNotify({
        error: '',
        success: `Live link removed from ${tournament.name}.`,
      });
    } catch (err) {
      onNotify({ error: err?.message || 'Failed to clear live link.', success: '' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="kdy-admin-split">
      {/* Set / Update Live Link Form */}
      <form className="kdy-admin-card" onSubmit={handleSave}>
        <div className="kdy-form-section-title" style={{ marginBottom: '0.35rem' }}>
          Set Tournament Live Link
        </div>
        <p style={{ color: '#a1a1aa', fontSize: '0.88rem', marginBottom: '1.1rem' }}>
          Add a YouTube Live, Twitch, Kick, or Loco stream URL for a tournament. It will automatically show as{' '}
          <strong style={{ color: '#f87171' }}>LIVE NOW</strong> on the tournament card, details modal, and the public{' '}
          <strong style={{ color: '#d4af37' }}>Media</strong> section.
        </p>

        {tournaments.length === 0 ? (
          <div className="kdy-empty-state">No tournaments found.</div>
        ) : (
          <div className="kdy-field-grid" style={{ gridTemplateColumns: '1fr' }}>
            <div className="kdy-field">
              <label htmlFor="live_tournament_select">Tournament</label>
              <select
                id="live_tournament_select"
                value={selectedSlug}
                onChange={(e) => setSelectedSlug(e.target.value)}
              >
                {tournaments.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name} ({t.status.toUpperCase()}){t.live_url ? ' — ● LIVE' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="kdy-field">
              <label htmlFor="live_url_input">Live Stream URL</label>
              <input
                id="live_url_input"
                type="url"
                placeholder="https://www.youtube.com/live/..."
                value={liveUrl}
                onChange={(e) => setLiveUrl(e.target.value)}
              />
            </div>

            <div className="kdy-field">
              <label htmlFor="live_stream_label">Stream Label / Stage</label>
              <input
                id="live_stream_label"
                type="text"
                placeholder="e.g. Live Stream — Semi-Finals & Finals"
                value={streamLabel}
                onChange={(e) => setStreamLabel(e.target.value)}
              />
            </div>
          </div>
        )}

        <div
          style={{
            marginTop: '1.1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.65rem',
          }}
        >
          {selectedTournament?.live_url ? (
            <button
              type="button"
              className="kdy-btn-crimson kdy-btn-sm"
              disabled={saving}
              onClick={() => handleQuickClear(selectedTournament)}
            >
              Clear Live Link
            </button>
          ) : (
            <span />
          )}

          <button
            type="submit"
            className="kdy-btn-gold kdy-btn-sm"
            disabled={saving || !selectedSlug}
          >
            {saving ? 'Saving...' : 'Save Live Link'}
          </button>
        </div>
      </form>

      {/* Active Live Streams */}
      <div className="kdy-admin-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1rem',
            gap: '0.5rem',
          }}
        >
          <div className="kdy-form-section-title" style={{ marginBottom: 0 }}>
            Currently Live Tournaments ({activeLiveTournaments.length})
          </div>
        </div>

        {activeLiveTournaments.length === 0 ? (
          <div className="kdy-empty-state">
            No tournament currently has an active live link. Add one on the left to go live!
          </div>
        ) : (
          <div className="kdy-admin-live-list">
            {activeLiveTournaments.map((t) => (
              <div key={t.slug} className="kdy-admin-live-item">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span className="kdy-live-pill">
                      <span className="kdy-live-dot" aria-hidden="true" />
                      LIVE
                    </span>
                    <strong style={{ color: '#f4f5f7', fontSize: '1rem' }}>{t.name}</strong>
                  </div>
                  <div style={{ color: '#a1a1aa', fontSize: '0.82rem', marginTop: '0.25rem' }}>
                    {t.stream_label || 'Live Stream'}
                  </div>
                  <a
                    href={t.live_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-block',
                      color: '#d4af37',
                      fontSize: '0.82rem',
                      marginTop: '0.3rem',
                      wordBreak: 'break-all',
                    }}
                  >
                    {t.live_url} ↗
                  </a>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
                  <button
                    type="button"
                    className="kdy-btn-outline kdy-btn-sm"
                    onClick={() => setSelectedSlug(t.slug)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="kdy-btn-crimson kdy-btn-sm"
                    disabled={saving}
                    onClick={() => handleQuickClear(t)}
                  >
                    End Live
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
