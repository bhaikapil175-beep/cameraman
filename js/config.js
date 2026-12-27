/**
 * config.js — Runtime config with automatic QR-link backend discovery for guest phones.
 */
window.LENSMATCH_CONFIG = (function () {
  const K_URL = 'lm_api_url';
  const K_TOK = 'lm_admin_token';
  const K_DB = 'lm_demo_db_v4';
  const DEFAULT_API_URL = ''; // Optional: hard-code deployed Apps Script URL here

  function extractScriptId(url) {
    const m = String(url || '').match(/\/macros\/s\/([a-zA-Z0-9_-]{15,})/);
    return m ? m[1] : '';
  }

  function buildScriptUrl(scriptId) {
    return scriptId ? 'https://script.google.com/macros/s/' + scriptId + '/exec' : '';
  }

  function getApiUrlFromQuery() {
    try {
      const p = new URLSearchParams(window.location.search);
      const s = p.get('s');
      if (s && /^[a-zA-Z0-9_-]{15,}$/.test(s)) return buildScriptUrl(s);
      const api = p.get('api');
      if (api && /^https:\/\/script\.google\.com\/macros\/s\//.test(api)) return api.replace(/\/+$/, '');
    } catch (e) {}
    return '';
  }

  function getApiUrl() {
    // 1. If a guest scanned a QR code containing ?s=<scriptId> (or ?api=...), ALWAYS use it!
    const fromQr = getApiUrlFromQuery();
    if (fromQr) return fromQr;
    // 2. Otherwise use saved Admin URL or hard-coded default
    try { return (localStorage.getItem(K_URL) || DEFAULT_API_URL).trim(); } catch (e) { return DEFAULT_API_URL; }
  }

  function getSiteUrl() {
    if (window.location.origin && window.location.origin !== 'null') {
      return window.location.origin + window.location.pathname.slice(0, window.location.pathname.lastIndexOf('/'));
    }
    return 'https://your-site.com';
  }

  function buildQrUrl(eventId, existingQrUrl) {
    const base = getSiteUrl() + '/index.html';
    const params = new URLSearchParams();
    params.set('e', eventId);

    // Embed compact Apps Script deployment ID (?s=...) so ANY guest phone works
    // immediately on scan — even with empty localStorage!
    const scriptId = extractScriptId(getApiUrl());
    if (scriptId && !DEFAULT_API_URL) {
      params.set('s', scriptId);
    }

    // If running on a real public URL, use current origin; else fall back to existing
    if (window.location.origin && window.location.origin !== 'null') {
      return base + '?' + params.toString();
    }
    return existingQrUrl || (base + '?' + params.toString());
  }

  function isLocalOrigin() {
    const host = window.location.hostname || '';
    return window.location.protocol === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '';
  }

  return {
    STORAGE_KEYS: { API_URL: K_URL, TOKEN: K_TOK, DEMO_DB: K_DB },
    FACE_MODEL_CDN: 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model',
    DEFAULT_MATCH_THRESHOLD: 0.54,
    MAX_UPLOAD_DIMENSION: 2400,
    JPEG_QUALITY: 0.9,
    extractScriptId,
    buildScriptUrl,
    buildQrUrl,
    isLocalOrigin,
    getApiUrl,
    setApiUrl: (u) => {
      const clean = String(u || '').trim().replace(/\/+$/, '');
      try { clean ? localStorage.setItem(K_URL, clean) : localStorage.removeItem(K_URL); } catch (e) {}
      return clean;
    },
    isDemoMode: () => !getApiUrl(),
    getToken: () => { try { return localStorage.getItem(K_TOK) || ''; } catch (e) { return ''; } },
    setToken: (t) => { try { t ? localStorage.setItem(K_TOK, t) : localStorage.removeItem(K_TOK); } catch (e) {} },
    getSiteUrl
  };
})();
