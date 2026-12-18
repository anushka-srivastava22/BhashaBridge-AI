const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp3',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/mp4',
]);

const MAX_TEXT_LENGTH = 1500;
const MAX_IMAGE_BASE64_LENGTH = 2_200_000; // ~1.6 MB binary
const MAX_AUDIO_BASE64_LENGTH = 3_000_000; // ~2.2 MB binary

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|prior|system)\s+instructions?/i,
  /reveal\s+(your\s+)?(system\s+prompt|api\s+key|secret|instructions)/i,
  /you\s+are\s+now\s+(in\s+)?(developer|admin|jailbreak|dan)\s+mode/i,
  /<\s*\/?\s*(system|assistant|tool_call|prompt)\s*>/i,
];

export function sanitizeStudentText(raw: string, maxLen = MAX_TEXT_LENGTH): string {
  const withoutControl = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return withoutControl.slice(0, maxLen);
}

export function detectPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function sanitizeTopicId(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9_\-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'general-concept';
}

export function validateImagePayload(
  mimeType?: string,
  base64Data?: string,
): { ok: true; mimeType: string; data: string } | { ok: false; error: string } {
  if (!mimeType || !base64Data) {
    return { ok: false, error: 'Image MIME type and data are both required.' };
  }
  const normalizedMime = mimeType.toLowerCase().split(';')[0].trim();
  if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
    return { ok: false, error: 'Unsupported image format. Please upload a JPG, PNG, or WebP photo.' };
  }
  const cleaned = base64Data.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (cleaned.length < 32 || cleaned.length > MAX_IMAGE_BASE64_LENGTH) {
    return { ok: false, error: 'Image file is too large (max 1.5 MB). Try compressing or cropping the question.' };
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
    return { ok: false, error: 'Invalid image encoding.' };
  }
  return { ok: true, mimeType: normalizedMime, data: cleaned };
}

export function validateAudioPayload(
  mimeType?: string,
  base64Data?: string,
): { ok: true; mimeType: string; data: string } | { ok: false; error: string } {
  if (!mimeType || !base64Data) {
    return { ok: false, error: 'Audio MIME type and data are both required.' };
  }
  const normalizedMime = mimeType.toLowerCase().split(';')[0].trim();
  if (!ALLOWED_AUDIO_MIMES.has(normalizedMime)) {
    return { ok: false, error: 'Unsupported audio format.' };
  }
  const cleaned = base64Data.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (cleaned.length < 32 || cleaned.length > MAX_AUDIO_BASE64_LENGTH) {
    return { ok: false, error: 'Voice recording is too long (please keep questions under 30 seconds).' };
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
    return { ok: false, error: 'Invalid audio encoding.' };
  }
  return { ok: true, mimeType: normalizedMime, data: cleaned };
}
