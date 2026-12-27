/**
 * config.js — Minimal runtime config.
 */
window.LENSMATCH_CONFIG = (function () {
  const K_URL = 'lm_api_url';
  const K_TOK = 'lm_admin_token';
  const K_DB = 'lm_demo_db_v4';
  const DEFAULT_API_URL = ''; // Paste deployed Apps Script URL here if desired

  return {
    STORAGE_KEYS: { API_URL: K_URL, TOKEN: K_TOK, DEMO_DB: K_DB },
    FACE_MODEL_CDN: 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model',
    DEFAULT_MATCH_THRESHOLD: 0.52,
    MAX_UPLOAD_DIMENSION: 2400,
    JPEG_QUALITY: 0.9,
    getApiUrl: () => { try { return (localStorage.getItem(K_URL) || DEFAULT_API_URL).trim(); } catch (e) { return DEFAULT_API_URL; } },
    setApiUrl: (u) => {
      const clean = String(u || '').trim().replace(/\/+$/, '');
      try { clean ? localStorage.setItem(K_URL, clean) : localStorage.removeItem(K_URL); } catch (e) {}
      return clean;
    },
    isDemoMode: () => !window.LENSMATCH_CONFIG.getApiUrl(),
    getToken: () => { try { return localStorage.getItem(K_TOK) || ''; } catch (e) { return ''; } },
    setToken: (t) => { try { t ? localStorage.setItem(K_TOK, t) : localStorage.removeItem(K_TOK); } catch (e) {} },
    getSiteUrl: () => {
      if (window.location.origin && window.location.origin !== 'null') {
        return window.location.origin + window.location.pathname.slice(0, window.location.pathname.lastIndexOf('/'));
      }
      return 'https://your-site.com';
    }
  };
})();
