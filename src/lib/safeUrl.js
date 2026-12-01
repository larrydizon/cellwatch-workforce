// Stored links (certificates, uploaded documents) are only rendered as
// clickable links when they are plain http(s) addresses. A javascript: or
// data: value would otherwise run in the session of whoever clicks it.
export function safeHttpUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : '';
  } catch {
    return '';
  }
}