const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_BYTES = 15 * 1024 * 1024; // 15 MB
const TARGET_MAX_BYTES = 300 * 1024; // 300 KB

function estimateBase64Bytes(dataUrl) {
  const idx = dataUrl.indexOf(',');
  if (idx === -1) return Infinity;
  const b64 = dataUrl.slice(idx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - padding;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Unable to decode image file. Please select a valid JPG, PNG, or WebP screenshot.'));
    };
    img.src = url;
  });
}

function renderToJpeg(img, width, height, quality) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable in this browser.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

export async function compressScreenshot(file) {
  if (!file || !(file instanceof File)) {
    throw new Error('Please choose a screenshot file.');
  }

  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Only JPG, PNG, or WebP screenshots are accepted.');
  }

  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Screenshot file is too large (max 15 MB).');
  }

  const img = await loadImage(file);
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;

  if (!origW || !origH) {
    throw new Error('Invalid image dimensions.');
  }

  const initialWidth = Math.min(origW, 900);
  const initialHeight = Math.max(1, Math.round((origH * initialWidth) / origW));

  const qualities = [0.78, 0.68, 0.58, 0.48];
  let bestDataUrl = '';
  let bestSize = Infinity;
  let finalWidth = initialWidth;
  let finalHeight = initialHeight;

  for (const quality of qualities) {
    const dataUrl = renderToJpeg(img, initialWidth, initialHeight, quality);
    const sizeBytes = estimateBase64Bytes(dataUrl);
    bestDataUrl = dataUrl;
    bestSize = sizeBytes;
    if (sizeBytes <= TARGET_MAX_BYTES) {
      return {
        dataUrl,
        sizeBytes,
        width: initialWidth,
        height: initialHeight,
      };
    }
  }

  // Final fallback: resize to max 720px wide at 0.50 quality
  finalWidth = Math.min(origW, 720);
  finalHeight = Math.max(1, Math.round((origH * finalWidth) / origW));
  bestDataUrl = renderToJpeg(img, finalWidth, finalHeight, 0.5);
  bestSize = estimateBase64Bytes(bestDataUrl);

  if (bestSize > 375000) {
    throw new Error('Screenshot could not be compressed below 380 KB. Please crop the image and try again.');
  }

  return {
    dataUrl: bestDataUrl,
    sizeBytes: bestSize,
    width: finalWidth,
    height: finalHeight,
  };
}
