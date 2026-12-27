/**
 * api.js — Simple API wrapper for the single Code.gs backend (+ instant Demo Mode).
 */
window.LMApi = (function () {
  const C = window.LENSMATCH_CONFIG;

  function parseFolderId(link) {
    const s = String(link || '').trim();
    const m = s.match(/\/folders\/([a-zA-Z0-9_-]{10,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    return m ? m[1] : (/^[a-zA-Z0-9_-]{10,}$/.test(s) ? s : '');
  }

  async function live(action, payload, method) {
    const body = Object.assign({ action, token: C.getToken() }, payload || {});
    const res = method === 'GET'
      ? await fetch(C.getApiUrl() + '?' + new URLSearchParams(body).toString())
      : await fetch(C.getApiUrl(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    const json = JSON.parse(await res.text());
    if (!json.ok) throw new Error(json.error || 'Error');
    return json.data;
  }

  async function demo(action, p) {
    const db = window.LMDemoData.load();
    const uid = (pre) => pre + '_' + Math.random().toString(36).slice(2, 8);

    switch (action) {
      case 'login':
        if (p.email.toLowerCase() === 'admin@demo.com' && p.password === 'admin') {
          return { token: 'demo_tok', email: 'admin@demo.com' };
        }
        throw new Error('Use admin@demo.com / admin for demo.');
      case 'me':
        if (C.getToken() !== 'demo_tok') throw new Error('UNAUTHORIZED');
        return { email: 'admin@demo.com' };
      case 'logout':
        return { ok: true };
      case 'listEvents':
        return {
          events: db.events.map((ev) => {
            const ph = db.photos.filter((x) => x.eventId === ev.eventId);
            return {
              ...ev,
              photoCount: ph.length,
              indexedCount: ph.filter((x) => x.status !== 'PENDING').length,
              pendingCount: ph.filter((x) => x.status === 'PENDING').length,
              faceCount: ph.reduce((s, x) => s + (x.faceCount || 0), 0)
            };
          })
        };
      case 'addEvent': {
        const fid = p.folderUrl ? parseFolderId(p.folderUrl) : uid('folder');
        if (p.folderUrl && !fid) throw new Error('Invalid Drive folder link.');
        const id = uid('ev');
        const ev = {
          eventId: id,
          eventName: p.eventName.trim(),
          eventDate: p.eventDate || new Date().toISOString().slice(0, 10),
          folderId: fid,
          folderUrl: 'https://drive.google.com/drive/folders/' + fid,
          qrUrl: C.getSiteUrl() + '/index.html?e=' + id
        };
        db.events.unshift(ev);
        window.LMDemoData.save(db);
        return { ...ev, photoCount: 0, pendingCount: 0, faceCount: 0 };
      }
      case 'deleteEvent':
        db.events = db.events.filter((e) => e.eventId !== p.eventId);
        db.photos = db.photos.filter((ph) => ph.eventId !== p.eventId);
        window.LMDemoData.save(db);
        return { deleted: true };
      case 'syncEvent':
        return { added: 0 };
      case 'listEventPhotos':
        return { photos: db.photos.filter((ph) => ph.eventId === p.eventId) };
      case 'uploadPhoto': {
        const faces = Array.isArray(p.faces) ? p.faces.map((f) => f.descriptor || f) : [];
        const ph = {
          eventId: p.eventId, photoId: uid('ph'), fileName: p.fileName || 'photo.jpg',
          thumbUrl: p.base64Data, previewUrl: p.base64Data, downloadUrl: p.base64Data,
          status: faces.length ? 'INDEXED' : 'NO_FACE', faceCount: faces.length, faces
        };
        db.photos.unshift(ph);
        window.LMDemoData.save(db);
        return ph;
      }
      case 'getEvent': {
        const ev = db.events.find((e) => e.eventId === p.eventId);
        if (!ev) throw new Error('Event not found.');
        return { event: ev, photos: db.photos.filter((ph) => ph.eventId === ev.eventId) };
      }
      default:
        throw new Error('Not supported in demo: ' + action);
    }
  }

  const call = (a, p, m) => C.isDemoMode() ? demo(a, p || {}) : live(a, p || {}, m);

  return {
    isDemo: () => C.isDemoMode(),
    login: (email, password) => call('login', { email, password }, 'POST'),
    me: () => call('me', {}, 'GET'),
    logout: () => call('logout', {}, 'POST'),
    listEvents: () => call('listEvents', {}, 'GET'),
    addEvent: (p) => call('addEvent', p, 'POST'),
    deleteEvent: (eventId) => call('deleteEvent', { eventId }, 'POST'),
    syncEvent: (eventId) => call('syncEvent', { eventId }, 'POST'),
    listEventPhotos: (eventId) => call('listEventPhotos', { eventId }, 'GET'),
    getPhotoImage: (eventId, fileId) => call('getPhotoImage', { eventId, fileId }, 'GET'),
    savePhotoFaces: (p) => call('savePhotoFaces', p, 'POST'),
    uploadPhoto: (p) => call('uploadPhoto', p, 'POST'),
    getEvent: (eventId) => call('getEvent', { eventId }, 'GET')
  };
})();
