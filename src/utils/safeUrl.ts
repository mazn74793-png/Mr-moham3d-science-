/**
 * Shared URL validation & sanitization helpers to block unsafe schemes (javascript:, data:text/html, vbscript:)
 * and prevent malformed dynamic href/src bindings across Footer, StudentPortal, HandoutsTab, and MediaPreview.
 */

const SAFE_EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

function stripControlChars(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

export function sanitizeExternalUrl(raw?: string | null, fallback = ''): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const cleaned = stripControlChars(raw);
  if (!cleaned || cleaned === '#') return fallback;

  // Allow safe internal hash fragments
  if (cleaned.startsWith('#')) {
    return /^#[a-zA-Z0-9_-]*$/.test(cleaned) ? cleaned : fallback;
  }

  // Allow same-origin relative paths starting with a single '/' (reject protocol-relative '//evil.com')
  if (cleaned.startsWith('/')) {
    return cleaned.startsWith('//') ? fallback : cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (SAFE_EXTERNAL_PROTOCOLS.has(parsed.protocol)) {
      return parsed.href;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function sanitizeMediaUrl(raw?: string | null, fallback = ''): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const cleaned = stripControlChars(raw);
  if (!cleaned || cleaned === '#') return fallback;

  // Allow same-origin relative media paths
  if (cleaned.startsWith('/')) {
    return cleaned.startsWith('//') ? fallback : cleaned;
  }

  // Allow safe local blob URLs & raster image data URLs (explicitly block data:text/html or SVG script payloads)
  if (/^blob:/i.test(cleaned)) {
    return cleaned;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(cleaned)) {
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return fallback;
  } catch {
    return fallback;
  }
}
