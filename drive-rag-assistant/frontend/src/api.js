async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { ...(options.headers || {}) },
  });
  const type = response.headers.get('content-type') || '';
  const body = type.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    const detail = body && typeof body === 'object' && body.detail;
    throw new Error(detail || `Request failed (${response.status})`);
  }
  return body;
}

export const getDocuments = () => request('/api/documents');
export const getDashboard = () => request('/api/dashboard');
export const syncDrive = () => request('/sync-drive', { method: 'POST' });
export const askQuestion = (query, file_name = null) =>
  request('/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, file_name: file_name || null }),
  });
