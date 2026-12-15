/**
 * Image checks and resizing done on the device before an upload. The server checks the
 * type and size again (MediaApi); resizing only keeps uploads small on mobile data.
 */

export const IMAGE_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** Why a chosen file cannot be used, or null. */
export function imageFileError(file: Pick<Blob, 'type' | 'size'>): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return 'Choose a JPG, PNG or WebP image.';
  if (file.size > IMAGE_MAX_BYTES) return 'Choose an image smaller than 5 MB.';
  if (file.size === 0) return 'This file is empty. Choose another image.';
  return null;
}

export interface PreparedImage {
  blob: Blob;
  width: number | null;
  height: number | null;
}

/**
 * Shrinks an image to at most `maxSide` px (longest side; `square` crops the centre) as JPEG.
 * Where the browser cannot decode or draw (tests, very old web views) the original file is
 * returned unchanged. Rejects when the file is not a readable image.
 */
export function resizeImage(file: Blob, maxSide: number, square = false, quality = 0.85): Promise<PreparedImage> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return Promise.resolve({ blob: file, width: null, height: null });
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (!w || !h) return reject(new Error('This image could not be read. Please choose another one.'));
      const side = Math.min(w, h);
      const [sx, sy, sw, sh] = square ? [(w - side) / 2, (h - side) / 2, side, side] : [0, 0, w, h];
      const scale = Math.min(1, maxSide / Math.max(sw, sh));
      const tw = Math.round(sw * scale);
      const th = Math.round(sh * scale);
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof canvas.toBlob !== 'function') return resolve({ blob: file, width: w, height: h });
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
      canvas.toBlob((blob) => resolve(blob ? { blob, width: tw, height: th } : { blob: file, width: w, height: h }), 'image/jpeg', quality);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('This image could not be read. Please choose another one.'));
    };
    img.src = url;
  });
}
