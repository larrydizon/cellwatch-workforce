// The platform returns its rejections as a JSON body, and the SDK hands it back
// on `error.data` with `error.message` flattened to the text "[object Object]".
// This pulls out the sentence a person can actually read.
export function readApiError(error: any, fallback = 'The request was rejected.'): string {
  const data = error?.response?.data ?? error?.data ?? null;
  const detail = data?.detail ?? data?.error ?? data?.message;

  if (typeof detail === 'string' && detail.trim()) return detail.trim();

  if (Array.isArray(detail)) {
    const text = detail
      .map((item: any) => (typeof item === 'string' ? item : item?.msg))
      .filter(Boolean)
      .join(' ');
    if (text) return text;
  }

  if (typeof data === 'string' && data.trim() && !data.includes('[object Object]')) {
    return data.trim();
  }

  const message = error?.message;
  if (typeof message === 'string' && message.trim() && message !== '[object Object]') {
    return message;
  }

  return fallback;
}