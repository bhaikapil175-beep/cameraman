/**
 * demo-data.js — Tiny 1-event demo dataset so you can test immediately without setup.
 */
window.LMDemoData = (function () {
  function vec(seed, noise) {
    let s = seed * 9301 + 49297;
    const rand = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const raw = []; let ns = 0;
    for (let i = 0; i < 128; i++) {
      const v = Math.sin((seed + 1) * (i + 3) * 0.713) + Math.cos((seed * seed + 7) * (i + 1) * 0.371);
      raw.push(v); ns += v * v;
    }
    const n = Math.sqrt(ns) || 1;
    return raw.map((v) => Math.round(((v / n) * 0.85 + (rand() - 0.5) * noise) * 1000) / 1000);
  }

  function svgPhoto(title, c1, c2, people) {
    const pos = people === 1 ? [400] : people === 2 ? [325, 475] : [260, 400, 540];
    const figs = pos.map((cx) =>
      `<circle cx="${cx}" cy="235" r="44" fill="rgba(255,255,255,.24)" stroke="rgba(255,255,255,.4)" stroke-width="2"/>` +
      `<path d="M ${cx - 70} 480 Q ${cx} 285 ${cx + 70} 480 Z" fill="rgba(255,255,255,.16)"/>`
    ).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 560" width="800" height="560">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs>
      <rect width="800" height="560" fill="url(#g)"/>${figs}
      <rect y="435" width="800" height="125" fill="rgba(0,0,0,.48)"/>
      <text x="32" y="492" font-family="Georgia,serif" font-size="30" fill="#fff">${title}</text>
    </svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function build() {
    const base = window.LENSMATCH_CONFIG.getSiteUrl();
    const ev = {
      eventId: 'ev_demo_wedding',
      eventName: 'Maya & Arjun Wedding',
      eventDate: '2026-12-27',
      folderId: 'demo_folder',
      folderUrl: 'https://drive.google.com/drive/folders/demo_folder',
      qrUrl: base + '/index.html?e=ev_demo_wedding'
    };
    const specs = [
      ['ph_1', 'First Dance', '#2D241E', '#6B4F3A', 2, [11, 23]],
      ['ph_2', 'Champagne Toast', '#3B2F2F', '#7A5448', 3, [11, 23, 37]],
      ['ph_3', 'Maya Portrait', '#2C3531', '#54665E', 1, [11]],
      ['ph_4', 'Garden Candid', '#1F2D3A', '#435C73', 2, [11, 37]],
      ['ph_5', 'Arjun Speech', '#232023', '#524950', 1, [23]],
      ['ph_6', 'Dancefloor', '#312333', '#68476B', 1, [37]]
    ];
    const photos = specs.map(([id, name, c1, c2, people, seeds]) => {
      const url = svgPhoto(name, c1, c2, people);
      return {
        eventId: ev.eventId, photoId: id, fileName: name.replace(/\s+/g, '_') + '.jpg',
        thumbUrl: url, previewUrl: url, downloadUrl: url,
        status: 'INDEXED', faceCount: seeds.length,
        faces: seeds.map((s) => vec(s, 0.04))
      };
    });
    return { events: [ev], photos };
  }

  function load() {
    try {
      const raw = localStorage.getItem(window.LENSMATCH_CONFIG.STORAGE_KEYS.DEMO_DB);
      if (raw) { const p = JSON.parse(raw); if (p && Array.isArray(p.events)) return p; }
    } catch (e) {}
    const d = build(); save(d); return d;
  }
  function save(d) { try { localStorage.setItem(window.LENSMATCH_CONFIG.STORAGE_KEYS.DEMO_DB, JSON.stringify(d)); } catch (e) {} }

  function getPersonas() {
    return [
      { id: 'maya', label: 'Maya', color: '#B4834C', init: 'M', desc: vec(11, 0.01) },
      { id: 'arjun', label: 'Arjun', color: '#5A4A40', init: 'A', desc: vec(23, 0.01) },
      { id: 'priya', label: 'Priya', color: '#3F6A8A', init: 'P', desc: vec(37, 0.01) }
    ].map((p) => ({
      ...p,
      avatar: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="${p.color}"/><text x="40" y="49" text-anchor="middle" font-family="Georgia,serif" font-size="30" font-weight="bold" fill="#fff">${p.init}</text></svg>`
      )
    }));
  }

  return { load, save, getPersonas };
})();
