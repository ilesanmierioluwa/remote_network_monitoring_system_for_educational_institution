import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_BASE || '';

const api = axios.create({ baseURL: `${API_BASE}/api` });

export function setAuth(token, user) {
  if (token) localStorage.setItem('campuswatch_token', token);
  if (user) localStorage.setItem('campuswatch_user', JSON.stringify(user));
}

export function getToken() {
  return localStorage.getItem('campuswatch_token');
}

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem('campuswatch_user'));
  } catch {
    return null;
  }
}

export function clearAuth() {
  localStorage.removeItem('campuswatch_token');
  localStorage.removeItem('campuswatch_user');
}

export function isAuthenticated() {
  return Boolean(getToken());
}

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response && err.response.status === 401 && getToken()) {
      clearAuth();
      window.location.hash = '#/login';
    }
    return Promise.reject(err);
  }
);

export default api;
