/**
 * ui.js
 * Shared UI utilities: toasts, escaping, studio accent theming, modals,
 * full-screen lightbox viewer, clipboard copy, and direct high-res download helpers.
 */
window.LMUI = (function () {
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getQueryParam(name) {
    const params = new URLSearchParams(window.location.search);
    return params.get(name) || '';
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatDate(isoOrDate) {
    if (!isoOrDate) return '';
    try {
      const d = new Date(isoOrDate);
      if (isNaN(d.getTime())) return String(isoOrDate);
      return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    } catch (e) {
      return String(isoOrDate);
    }
  }

  function darkenHex(hex, amount) {
    const clean = String(hex || '#B4834C').replace('#', '');
    if (clean.length !== 6) return '#9A6B38';
    const num = parseInt(clean, 16);
    const r = Math.max(0, ((num >> 16) & 255) - Math.round(255 * amount));
    const g = Math.max(0, ((num >> 8) & 255) - Math.round(255 * amount));
    const b = Math.max(0, (num & 255) - Math.round(255 * amount));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function hexToSoft(hex) {
    const clean = String(hex || '#B4834C').replace('#', '');
    if (clean.length !== 6) return '#f6efe6';
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',0.12)';
  }

  function applyStudioTheme(brandColor) {
    if (!brandColor || !/^#[0-9A-Fa-f]{6}$/.test(brandColor)) return;
    const root = document.documentElement;
    root.style.setProperty('--studio-accent', brandColor);
    root.style.setProperty('--studio-accent-hover', darkenHex(brandColor, 0.12));
    root.style.setProperty('--studio-accent-soft', hexToSoft(brandColor));
  }

  function toast(message, type = 'info', durationMs = 3600) {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.innerHTML = '<span>' + escapeHtml(message) + '</span>';
    container.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s';
      setTimeout(function () { el.remove(); }, 220);
    }, durationMs);
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      toast(successMsg || 'Copied to clipboard.', 'success');
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast(successMsg || 'Copied to clipboard.', 'success');
    }
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  function updateModeIndicator() {
    const pills = document.querySelectorAll('[data-mode-pill]');
    const isDemo = window.LENSMATCH_CONFIG.isDemoMode();
    pills.forEach(function (pill) {
      pill.classList.toggle('live', !isDemo);
      const label = pill.querySelector('.mode-label');
      if (label) {
        label.textContent = isDemo ? 'Demo Mode' : 'Live GAS Connected';
      }
      pill.title = isDemo
        ? 'Running with local multi-studio demo storage. Connect a Google Apps Script Web App URL in Admin.'
        : 'Connected to: ' + window.LENSMATCH_CONFIG.getApiUrl();
    });
  }

  /**
   * Direct high-resolution photo download trigger.
   * Supports both data URLs (demo/local) and Google Drive direct download URLs.
   */
  function triggerDownload(url, fileName) {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'event-photo.jpg';
    if (/^https?:\/\//.test(url)) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /**
   * Full-screen Lightbox manager with keyboard navigation.
   */
  let lightboxItems = [];
  let lightboxIndex = 0;

  function ensureLightboxDom() {
    let lb = document.getElementById('lm-lightbox');
    if (lb) return lb;
    lb = document.createElement('div');
    lb.id = 'lm-lightbox';
    lb.className = 'lightbox-backdrop';
    lb.innerHTML = [
      '<button class="lightbox-close" aria-label="Close">&times;</button>',
      '<button class="lightbox-nav lightbox-prev" aria-label="Previous">&#8249;</button>',
      '<button class="lightbox-nav lightbox-next" aria-label="Next">&#8250;</button>',
      '<img class="lightbox-img" alt="Event photo preview">',
      '<div class="lightbox-bar">',
      '  <span class="lightbox-caption text-sm"></span>',
      '  <a class="btn btn-accent btn-sm lightbox-download" target="_blank" rel="noopener">Download High-Res</a>',
      '</div>'
    ].join('');
    document.body.appendChild(lb);

    lb.querySelector('.lightbox-close').addEventListener('click', closeLightbox);
    lb.querySelector('.lightbox-prev').addEventListener('click', function () { stepLightbox(-1); });
    lb.querySelector('.lightbox-next').addEventListener('click', function () { stepLightbox(1); });
    lb.addEventListener('click', function (e) {
      if (e.target === lb) closeLightbox();
    });
    document.addEventListener('keydown', function (e) {
      if (!lb.classList.contains('open')) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') stepLightbox(-1);
      if (e.key === 'ArrowRight') stepLightbox(1);
    });
    return lb;
  }

  function openLightbox(items, startIndex) {
    lightboxItems = items || [];
    lightboxIndex = startIndex || 0;
    if (!lightboxItems.length) return;
    const lb = ensureLightboxDom();
    renderLightboxItem(lb);
    lb.classList.add('open');
  }

  function closeLightbox() {
    const lb = document.getElementById('lm-lightbox');
    if (lb) lb.classList.remove('open');
  }

  function stepLightbox(delta) {
    if (!lightboxItems.length) return;
    lightboxIndex = (lightboxIndex + delta + lightboxItems.length) % lightboxItems.length;
    renderLightboxItem(ensureLightboxDom());
  }

  function renderLightboxItem(lb) {
    const item = lightboxItems[lightboxIndex];
    if (!item) return;
    const img = lb.querySelector('.lightbox-img');
    const cap = lb.querySelector('.lightbox-caption');
    const dl = lb.querySelector('.lightbox-download');
    img.src = item.previewUrl || item.thumbnailUrl;
    img.alt = item.fileName || 'Matched photo';
    cap.textContent = (item.fileName || 'Photo') +
      (typeof item.confidence === 'number' ? '  ·  ' + item.confidence + '% match' : '') +
      '  (' + (lightboxIndex + 1) + ' / ' + lightboxItems.length + ')';
    dl.href = item.downloadUrl || item.previewUrl || item.thumbnailUrl;
    dl.download = item.fileName || 'event-photo.jpg';
  }

  document.addEventListener('DOMContentLoaded', function () {
    updateModeIndicator();
    document.querySelectorAll('.modal-backdrop, .modal-bg').forEach(function (backdrop) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });
    document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeModal(btn.getAttribute('data-close-modal'));
      });
    });
  });

  return {
    escapeHtml,
    getQueryParam,
    formatBytes,
    formatDate,
    applyStudioTheme,
    toast,
    copyText,
    openModal,
    closeModal,
    updateModeIndicator,
    triggerDownload,
    openLightbox,
    closeLightbox
  };
})();
