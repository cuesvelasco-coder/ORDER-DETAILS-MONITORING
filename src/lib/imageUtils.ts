import { BLUEPRINT_LIMITS, type DraftImageItem, sanitizeFileName } from './types';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    img.src = src;
  });
}

function drawResizedJpeg(
  img: HTMLImageElement,
  maxEdge: number,
  quality: number,
): { dataUrl: string; width: number; height: number } {
  const naturalW = Math.max(1, img.naturalWidth || img.width);
  const naturalH = Math.max(1, img.naturalHeight || img.height);
  const scale = Math.min(1, maxEdge / Math.max(naturalW, naturalH));
  const width = Math.max(1, Math.round(naturalW * scale));
  const height = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported in this browser.');
  }

  // Paint white base so transparent PNGs convert cleanly to JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, width, height };
}

export async function compressImageFile(file: File): Promise<DraftImageItem> {
  if (!file.type.startsWith('image/')) {
    throw new Error(`"${file.name}" is not an image file.`);
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  // Step down dimensions/quality until strictly within Firestore blueprint limit
  let result = drawResizedJpeg(img, 960, 0.74);
  const attempts: Array<[number, number]> = [
    [820, 0.68],
    [680, 0.62],
    [540, 0.56],
  ];

  for (const [edge, q] of attempts) {
    if (result.dataUrl.length <= BLUEPRINT_LIMITS.IMAGE_DATA_URL_MAX - 20_000) {
      break;
    }
    result = drawResizedJpeg(img, edge, q);
  }

  if (result.dataUrl.length > BLUEPRINT_LIMITS.IMAGE_DATA_URL_MAX) {
    throw new Error(`"${file.name}" is still too large after compression. Try a smaller photo.`);
  }

  const thumb = createThumbFromImage(img);
  const approxBytes = Math.round((result.dataUrl.length * 3) / 4);

  return {
    localId: `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    fileName: sanitizeFileName(file.name),
    mimeType: 'image/jpeg',
    dataUrl: result.dataUrl,
    thumbDataUrl: thumb,
    width: result.width,
    height: result.height,
    approxBytes,
  };
}

function createThumbFromImage(img: HTMLImageElement): string {
  let thumb = drawResizedJpeg(img, 180, 0.62);
  if (thumb.dataUrl.length > BLUEPRINT_LIMITS.COVER_THUMB_MAX) {
    thumb = drawResizedJpeg(img, 128, 0.52);
  }
  return thumb.dataUrl.length <= BLUEPRINT_LIMITS.COVER_THUMB_MAX ? thumb.dataUrl : '';
}

export async function makeCoverThumbFromDataUrl(dataUrl: string): Promise<string> {
  if (!dataUrl) return '';
  try {
    const img = await loadImage(dataUrl);
    return createThumbFromImage(img);
  } catch {
    return '';
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
}
