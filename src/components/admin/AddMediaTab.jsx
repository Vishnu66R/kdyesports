import { useState } from 'react';
import { compressScreenshot } from '../../lib/compressScreenshot';
import {
  adminCreateMedia,
  adminDeleteMedia,
  formatUtcToIst,
  getYoutubeThumbnail,
} from '../../lib/tournamentsApi';

const MEDIA_TYPE_LABELS = {
  video: 'Video / VOD',
  highlight: 'Highlight Clip',
  image: 'Image / Poster',
  stream: 'Stream Replay',
};

export default function AddMediaTab({
  tournaments,
  mediaItems,
  adminSecret,
  onMediaAdded,
  onMediaDeleted,
  onNotify,
}) {
  const [title, setTitle] = useState('');
  const [mediaType, setMediaType] = useState('video');
  const [url, setUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [tournamentSlug, setTournamentSlug] = useState('');
  const [description, setDescription] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const autoThumb = !thumbnailUrl ? getYoutubeThumbnail(url) : null;

  const handleImageUpload = async (e, target) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    onNotify({ error: '', success: '' });
    try {
      const compressed = await compressScreenshot(file);
      if (target === 'url') {
        setUrl(compressed.dataUrl);
      } else {
        setThumbnailUrl(compressed.dataUrl);
      }
    } catch (err) {
      onNotify({ error: err?.message || 'Failed to process image.', success: '' });
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim() || !url.trim()) {
      onNotify({ error: 'Please enter both a title and a media URL (or upload an image).', success: '' });
      return;
    }
    setSubmitting(true);
    onNotify({ error: '', success: '' });
    try {
      const res = await adminCreateMedia(
        {
          title: title.trim(),
          media_type: mediaType,
          url: url.trim(),
          thumbnail_url: (thumbnailUrl.trim() || autoThumb || '').trim(),
          tournament_slug: tournamentSlug || null,
          description: description.trim(),
          is_featured: isFeatured ? 1 : 0,
        },
        adminSecret
      );
      onMediaAdded(res.item);
      setTitle('');
      setUrl('');
      setThumbnailUrl('');
      setDescription('');
      setIsFeatured(false);
      onNotify({ error: '', success: `Published "${res.item.title}" to the Media section!` });
    } catch (err) {
      onNotify({ error: err?.message || 'Failed to add media.', success: '' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (item) => {
    setDeletingId(item.id);
    onNotify({ error: '', success: '' });
    try {
      await adminDeleteMedia(item.id, adminSecret);
      onMediaDeleted(item.id);
      onNotify({ error: '', success: `Removed "${item.title}" from Media.` });
    } catch (err) {
      onNotify({ error: err?.message || 'Failed to delete media.', success: '' });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="kdy-admin-split">
      {/* Add Media Form */}
      <form className="kdy-admin-card" onSubmit={handleCreate}>
        <div className="kdy-form-section-title" style={{ marginBottom: '0.35rem' }}>
          Add Media to Public Gallery
        </div>
        <p style={{ color: '#a1a1aa', fontSize: '0.88rem', marginBottom: '1.1rem' }}>
          Publish match highlights, YouTube VODs, reels, or tournament posters to the public Media section.
          YouTube links automatically pull their thumbnail!
        </p>

        <div className="kdy-field-grid" style={{ gridTemplateColumns: '1fr' }}>
          <div className="kdy-field">
            <label htmlFor="media_title">Title *</label>
            <input
              id="media_title"
              type="text"
              placeholder="e.g. BGMI Winter Clash — Semi-Finals Clutch"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="kdy-field-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
            <div className="kdy-field">
              <label htmlFor="media_type">Media Type</label>
              <select
                id="media_type"
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value)}
              >
                <option value="video">Video / VOD</option>
                <option value="highlight">Highlight Clip</option>
                <option value="image">Image / Poster</option>
                <option value="stream">Stream Replay</option>
              </select>
            </div>

            <div className="kdy-field">
              <label htmlFor="media_tournament">Linked Tournament (Optional)</label>
              <select
                id="media_tournament"
                value={tournamentSlug}
                onChange={(e) => setTournamentSlug(e.target.value)}
              >
                <option value="">General / All KDY</option>
                {tournaments.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="kdy-field">
            <label htmlFor="media_url">
              Media URL * {mediaType === 'image' ? '(or upload image below)' : '(YouTube / Instagram / Twitch / Image URL)'}
            </label>
            <input
              id="media_url"
              type="text"
              placeholder="https://www.youtube.com/watch?v=..."
              value={url.startsWith('data:image/') ? '[Uploaded Image Ready]' : url}
              onChange={(e) => setUrl(e.target.value)}
              readOnly={url.startsWith('data:image/')}
              required
            />
            {mediaType === 'image' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginTop: '0.45rem', flexWrap: 'wrap' }}>
                <label className="kdy-btn-outline kdy-btn-sm" style={{ cursor: 'pointer', display: 'inline-flex' }}>
                  {compressing ? 'Processing...' : 'Upload Image File'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => handleImageUpload(e, 'url')}
                    disabled={compressing}
                  />
                </label>
                {url.startsWith('data:image/') && (
                  <button
                    type="button"
                    className="kdy-btn-crimson kdy-btn-sm"
                    onClick={() => setUrl('')}
                  >
                    Clear Upload
                  </button>
                )}
              </div>
            )}
          </div>

          {mediaType !== 'image' && (
            <div className="kdy-field">
              <label htmlFor="media_thumb">Custom Thumbnail URL (Optional)</label>
              <input
                id="media_thumb"
                type="text"
                placeholder={autoThumb ? 'Auto-detected from YouTube' : 'https://... (optional)'}
                value={thumbnailUrl.startsWith('data:image/') ? '[Uploaded Thumbnail Ready]' : thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                readOnly={thumbnailUrl.startsWith('data:image/')}
              />
            </div>
          )}

          <div className="kdy-field">
            <label htmlFor="media_desc">Short Description (Optional)</label>
            <textarea
              id="media_desc"
              rows={2}
              placeholder="1v2 clutch in Warehouse finals..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.88rem', color: '#e4e4e7' }}>
            <input
              type="checkbox"
              checked={isFeatured}
              onChange={(e) => setIsFeatured(e.target.checked)}
              style={{ width: 'auto', accentColor: '#d4af37' }}
            />
            Pin as Featured Media
          </label>
        </div>

        <div style={{ marginTop: '1.1rem', display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="submit"
            className="kdy-btn-gold kdy-btn-sm"
            disabled={submitting || compressing}
          >
            {submitting ? 'Publishing...' : '+ Publish Media'}
          </button>
        </div>
      </form>

      {/* Media Library */}
      <div className="kdy-admin-card">
        <div className="kdy-form-section-title" style={{ marginBottom: '1rem' }}>
          Published Media Library ({mediaItems.length})
        </div>

        {mediaItems.length === 0 ? (
          <div className="kdy-empty-state">
            No media items published yet. Add a highlight, video, or image on the left!
          </div>
        ) : (
          <div className="kdy-admin-media-list">
            {mediaItems.map((item) => {
              const previewSrc =
                item.thumbnail_url ||
                (item.media_type === 'image' ? item.url : getYoutubeThumbnail(item.url));
              return (
                <div key={item.id} className="kdy-admin-media-item">
                  <div className="kdy-admin-media-thumb">
                    {previewSrc ? (
                      <img src={previewSrc} alt={item.title} />
                    ) : (
                      <span>{item.media_type.toUpperCase()}</span>
                    )}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.25rem' }}>
                      <span className="kdy-pill kdy-pill-gold" style={{ fontSize: '0.68rem', padding: '0.12rem 0.45rem' }}>
                        {MEDIA_TYPE_LABELS[item.media_type] || item.media_type}
                      </span>
                      {item.is_featured === 1 && (
                        <span className="kdy-pill kdy-pill-open" style={{ fontSize: '0.68rem', padding: '0.12rem 0.45rem' }}>
                          FEATURED
                        </span>
                      )}
                      {item.tournament_name && (
                        <span style={{ fontSize: '0.75rem', color: '#a1a1aa' }}>
                          • {item.tournament_name}
                        </span>
                      )}
                    </div>
                    <div style={{ fontWeight: 700, color: '#f4f5f7', fontSize: '0.96rem' }}>
                      {item.title}
                    </div>
                    {item.description && (
                      <div style={{ color: '#a1a1aa', fontSize: '0.82rem', marginTop: '0.2rem' }}>
                        {item.description}
                      </div>
                    )}
                    <div style={{ color: '#7b8291', fontSize: '0.75rem', marginTop: '0.3rem' }}>
                      Added {formatUtcToIst(item.created_at)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', flexShrink: 0 }}>
                    {!item.url.startsWith('data:image/') && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="kdy-btn-outline kdy-btn-sm"
                      >
                        Open ↗
                      </a>
                    )}
                    <button
                      type="button"
                      className="kdy-btn-crimson kdy-btn-sm"
                      disabled={deletingId === item.id}
                      onClick={() => handleDelete(item)}
                    >
                      {deletingId === item.id ? '...' : 'Delete'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
