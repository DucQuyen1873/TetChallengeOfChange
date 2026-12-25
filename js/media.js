/**
 * Xử lý ảnh và video trên trình duyệt:
 * - Nén ảnh bằng Canvas (giảm kích thước tối đa 1280px, JPEG 0.78)
 * - Đọc thời lượng video & tạo ảnh thu nhỏ (poster thumbnail)
 * - Quản lý ObjectURL an toàn để tránh rò rỉ bộ nhớ
 */

import { APP_CONFIG } from '../data/exercises.js';

/**
 * Nén ảnh thành JPEG nhẹ nhưng vẫn rõ nét
 */
export async function compressImageFile(file, maxSide = 1280, quality = 0.78) {
  const originalSize = file.size;

  const img = await loadImageFromBlob(file);
  let { width, height } = img;

  if (width > maxSide || height > maxSide) {
    if (width >= height) {
      height = Math.round((height * maxSide) / width);
      width = maxSide;
    } else {
      width = Math.round((width * maxSide) / height);
      height = maxSide;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, width, height);

  const compressedBlob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Không thể nén ảnh'));
      },
      'image/jpeg',
      quality
    );
  });

  // Nếu ảnh gốc đã nhỏ hơn bản nén (ví dụ ảnh nhỏ/webp nhẹ), vẫn dùng bản nhẹ hơn
  const finalBlob = compressedBlob.size < originalSize ? compressedBlob : file;
  const finalMime = finalBlob === compressedBlob ? 'image/jpeg' : (file.type || 'image/jpeg');

  return {
    blob: finalBlob,
    mimeType: finalMime,
    size: finalBlob.size,
    originalSize,
    width,
    height,
  };
}

function loadImageFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Đọc metadata video (thời lượng) và trích 1 khung hình làm thumbnail JPEG
 */
export async function processVideoFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const meta = await new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;

      let settled = false;
      const done = (result) => {
        if (settled) return;
        settled = true;
        video.removeAttribute('src');
        video.load();
        resolve(result);
      };

      const timeout = setTimeout(() => {
        done({ durationSec: null, thumbBlob: null });
      }, 6000);

      video.onloadedmetadata = () => {
        const durationSec = Number.isFinite(video.duration) ? video.duration : null;
        // Seek đến 0.2s để tránh khung hình đen đầu tiên
        const targetTime = durationSec && durationSec > 0.3 ? 0.2 : 0;
        try {
          video.currentTime = targetTime;
        } catch {
          clearTimeout(timeout);
          done({ durationSec, thumbBlob: null });
        }
      };

      video.onseeked = () => {
        clearTimeout(timeout);
        const durationSec = Number.isFinite(video.duration) ? video.duration : null;
        try {
          const vw = video.videoWidth || 480;
          const vh = video.videoHeight || 640;
          const maxSide = 480;
          let tw = vw;
          let th = vh;
          if (vw > maxSide || vh > maxSide) {
            if (vw >= vh) {
              th = Math.round((vh * maxSide) / vw);
              tw = maxSide;
            } else {
              tw = Math.round((vw * maxSide) / vh);
              th = maxSide;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = tw;
          canvas.height = th;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(video, 0, 0, tw, th);
          canvas.toBlob(
            (thumbBlob) => done({ durationSec, thumbBlob }),
            'image/jpeg',
            0.72
          );
        } catch {
          done({ durationSec, thumbBlob: null });
        }
      };

      video.onerror = () => {
        clearTimeout(timeout);
        done({ durationSec: null, thumbBlob: null });
      };

      video.src = url;
    });

    const overLimit =
      meta.durationSec !== null && meta.durationSec > APP_CONFIG.videoMaxRecommendedSec;

    return {
      blob: file,
      mimeType: file.type || 'video/mp4',
      size: file.size,
      durationSec: meta.durationSec,
      thumbBlob: meta.thumbBlob,
      overLimit,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Tạo ID duy nhất cho bản ghi media
 */
export function generateMediaId() {
  return `media_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Xác định đuôi file từ mimeType
 */
export function getExtensionForMime(mimeType = '') {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('heic')) return 'heic';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('webm')) return 'webm';
  if (lower.includes('quicktime') || lower.includes('mov')) return 'mov';
  if (lower.includes('mp4')) return 'mp4';
  if (lower.startsWith('video/')) return 'mp4';
  return 'jpg';
}

/**
 * Trình quản lý Object URL theo vòng đời trang để tránh leak RAM trên điện thoại
 */
export class ObjectUrlPool {
  constructor() {
    this.urls = new Set();
  }

  create(blob) {
    if (!blob) return '';
    const url = URL.createObjectURL(blob);
    this.urls.add(url);
    return url;
  }

  revokeAll() {
    for (const url of this.urls) {
      URL.revokeObjectURL(url);
    }
    this.urls.clear();
  }
}
