import { useEffect, useState } from 'react';

export default function PosterImage({ src, alt, className = '' }) {
  const [currentSrc, setCurrentSrc] = useState(src || '');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setCurrentSrc(src || '');
    setFailed(false);
  }, [src]);

  const handleError = () => {
    if (currentSrc && currentSrc.endsWith('.jpg')) {
      setCurrentSrc(currentSrc.replace(/\.jpg$/, '.png'));
      return;
    }
    setFailed(true);
  };

  if (!currentSrc || failed) {
    return (
      <div className={`kdy-poster-fallback ${className}`} role="img" aria-label={alt}>
        <div className="kdy-poster-fallback-badge">KDY ESPORTS</div>
        <div className="kdy-poster-fallback-title">{alt?.replace(/ poster$/i, '') || 'TOURNAMENT'}</div>
        <div className="kdy-poster-fallback-sub">Poster preview unavailable</div>
      </div>
    );
  }

  return (
    <img
      src={currentSrc}
      alt={alt}
      className={className}
      onError={handleError}
    />
  );
}
