/**
 * Reliable MP4 download and Android Web Share helpers for installed PWAs (WebAPK),
 * desktop browsers, and embedded AI Studio iframes.
 */

export function buildDownloadMp4Url(videoUrl: string, filename: string): { url: string; filename: string } {
  const safeName = (filename || 'mathmotion_animation.mp4').endsWith('.mp4')
    ? filename || 'mathmotion_animation.mp4'
    : `${filename}.mp4`;
  if (!videoUrl) return { url: '', filename: safeName };
  if (videoUrl.startsWith('blob:') || videoUrl.startsWith('data:')) {
    return { url: videoUrl, filename: safeName };
  }
  const sep = videoUrl.includes('?') ? '&' : '?';
  return {
    url: `${videoUrl}${sep}download=${encodeURIComponent(safeName)}`,
    filename: safeName,
  };
}

function triggerAnchorDownload(href: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

const MAX_BLOB_BYTES = 250 * 1024 * 1024; // 250 MB

export async function downloadMp4(videoUrl: string, filename: string): Promise<boolean> {
  const { url: downloadUrl, filename: safeName } = buildDownloadMp4Url(videoUrl, filename);
  if (!downloadUrl) return false;

  if (videoUrl.startsWith('blob:') || videoUrl.startsWith('data:')) {
    triggerAnchorDownload(videoUrl, safeName);
    return true;
  }

  // Verify the media file actually exists and inspect size before choosing Blob vs native stream
  let contentLength = 0;
  try {
    const headResp = await fetch(videoUrl, {
      method: 'HEAD',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!headResp.ok) {
      return false;
    }
    const lenHeader = headResp.headers.get('content-length');
    if (lenHeader) {
      contentLength = Number.parseInt(lenHeader, 10) || 0;
    }
  } catch {
    // HEAD may be rejected by some proxies; proceed to GET attempt
  }

  if (contentLength > MAX_BLOB_BYTES) {
    triggerAnchorDownload(downloadUrl, safeName);
    return true;
  }

  try {
    const response = await fetch(videoUrl, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!response.ok) return false;
    const ctype = (response.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('text/html') || ctype.includes('application/json')) {
      return false;
    }
    const blob = await response.blob();
    if (blob.size < 256) {
      return false;
    }
    const objectUrl = URL.createObjectURL(blob);
    triggerAnchorDownload(objectUrl, safeName);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    return true;
  } catch {
    triggerAnchorDownload(downloadUrl, safeName);
    return true;
  }
}

export async function canShareMp4(): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    const dummy = new File([new Uint8Array([0])], 'test.mp4', { type: 'video/mp4' });
    return navigator.canShare({ files: [dummy] });
  } catch {
    return false;
  }
}

export async function shareMp4(videoUrl: string, filename: string, title: string): Promise<boolean> {
  const safeName = (filename || 'mathmotion_animation.mp4').endsWith('.mp4')
    ? filename || 'mathmotion_animation.mp4'
    : `${filename}.mp4`;
  const response = await fetch(videoUrl, { credentials: 'same-origin' });
  if (!response.ok) return false;
  const blob = await response.blob();
  const file = new File([blob], safeName, { type: 'video/mp4' });
  if (!navigator.canShare?.({ files: [file] })) return false;
  await navigator.share({
    title: title || 'MathMotion Studio Animation',
    files: [file],
  });
  return true;
}
