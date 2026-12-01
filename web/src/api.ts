const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  if (
    !import.meta.env.VITE_API_URL &&
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    throw new Error('Backend API is not configured. Set VITE_API_URL in Vercel Environment Variables.');
  }
  const token = localStorage.getItem('ff_access_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && !path.startsWith('/auth/')) {
    // Attempt token refresh
    const refreshToken = localStorage.getItem('ff_refresh_token');
    if (refreshToken) {
      try {
        const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (refreshRes.ok) {
          const data = await refreshRes.json();
          localStorage.setItem('ff_access_token', data.accessToken);
          localStorage.setItem('ff_refresh_token', data.refreshToken);
          headers['Authorization'] = `Bearer ${data.accessToken}`;
          const retryRes = await fetch(`${API_BASE}${path}`, { ...options, headers });
          if (!retryRes.ok) {
            const err = await retryRes.json();
            throw new Error(err.error || 'Request failed');
          }
          if (retryRes.status === 204) return {} as T;
          return await retryRes.json();
        }
      } catch {
        localStorage.clear();
        window.location.reload();
      }
    }
  }

  if (res.status === 204) return {} as T;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}
