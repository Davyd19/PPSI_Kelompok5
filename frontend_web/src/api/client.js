import { fetchWithRetry } from './fetch-with-retry.js';
const base = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');
let accessToken = null;
async function readJson(response) {
  const text = await response.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
function invalidApiResponse(response) {
  return new Error(`API tidak mengembalikan JSON (HTTP ${response.status}). Periksa backend dan alamat API.`);
}
export function setAccessToken(value) {
  accessToken = value;
}
export async function apiRequest(path, {
  method = 'GET',
  body,
  signal, headers = {}, responseType
} = {}) {
  try {
    const raw = body instanceof Blob;
    const sentToken = accessToken;
    const response = await fetchWithRetry(`${base}${path}`, {
      method,
      headers: {
        ...(body !== undefined && !raw ? {
          'Content-Type': 'application/json'
        } : {}),
        ...(accessToken ? {
          Authorization: `Bearer ${accessToken}`
        } : {}),
        ...headers
      },
      body: body === undefined || raw ? body : JSON.stringify(body),
      signal
    });
    if (response.status === 204) return {};
    if (response.ok && responseType === 'blob') return response.blob();
    const payload = await readJson(response);
    if (!response.ok) {
      if (sentToken === accessToken && response.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('sim-session-expired'));
      const error = new Error(payload?.error?.message || (payload ? 'Permintaan gagal.' : invalidApiResponse(response).message));
      error.status = response.status;
      error.details = payload?.error?.details;
      throw error;
    }
    if (!payload) throw invalidApiResponse(response);
    return payload;
  } catch (error) {
    if (error instanceof TypeError || error.name === 'TimeoutError') throw new Error('API tidak dapat dihubungi. Periksa koneksi dan server.');
    throw error;
  }
}
export async function apiGet(path, signal) {
  try {
    const response = await fetchWithRetry(`${base}${path}`, {
      signal: signal || AbortSignal.timeout(8000)
    });
    const body = await readJson(response);
    if (!response.ok) throw new Error(body?.error?.message || (body ? 'Permintaan gagal.' : invalidApiResponse(response).message));
    if (!body) throw invalidApiResponse(response);
    return body.data;
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    if (error instanceof TypeError || error.name === 'TimeoutError') throw new Error('API tidak dapat dihubungi. Pastikan backend berjalan dan alamat API benar.');
    throw error;
  }
}
