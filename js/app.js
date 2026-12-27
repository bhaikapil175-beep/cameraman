/**
 * app.js — Simple 3-screen controller:
 *   1. Admin Login
 *   2. Admin Events Panel (Add Event + Drive Link -> Camera Man -> Scan Faces -> QR Code)
 *   3. Guest QR Selfie Screen (?e=<eventId>)
 */
(function () {
  const C = window.LENSMATCH_CONFIG;
  const UI = window.LMUI;
  const API = window.LMApi;
  const Face = window.LMFaceEngine;
  const $ = (id) => document.getElementById(id);

  let events = [];
  let activePoster = null;
  let uploadTargetEventId = '';
  let guestBundle = null;
  let guestDesc = null;
  let guestStream = null;
  let busy = false;

  function show(view) {
    ['viewLogin', 'viewAdmin', 'viewGuest'].forEach((id) => $(id).classList.add('hidden'));
    $(view).classList.remove('hidden');
    $('topbar').classList.toggle('hidden', view !== 'viewAdmin');
  }

  async function init() {
    bindEvents();
    UI.updateModeIndicator();
    $('demoBar').classList.toggle('hidden', !API.isDemo());

    // QR scanned -> open Guest Selfie Screen directly (no login!)
    const evId = UI.getQueryParam('e') || UI.getQueryParam('event');
    if (evId) {
      await openGuest(evId);
      return;
    }

    // Restore admin session
    if (C.getToken()) {
      try {
        await API.me();
        show('viewAdmin');
        await loadEvents();
        return;
      } catch (e) { C.setToken(''); }
    }
    show('viewLogin');
  }

  /* ---------------- ADMIN ---------------- */
  async function login(email, password) {
    $('loginBtn').disabled = true;
    try {
      const res = await API.login(email, password);
      C.setToken(res.token);
      show('viewAdmin');
      await loadEvents();
    } catch (err) {
      UI.toast(err.message, 'error');
    } finally {
      $('loginBtn').disabled = false;
    }
  }

  async function loadEvents() {
    try {
      const res = await API.listEvents();
      events = res.events || [];
      renderEvents();
    } catch (err) {
      UI.toast(err.message, 'error');
    }
  }

  function renderEvents() {
    $('emptyEvents').classList.toggle('hidden', events.length > 0);
    $('eventList').innerHTML = events.map((ev) => `
      <div class="ev-card">
        <div class="flex between center gap-8">
          <h3 class="ev-title">${UI.escapeHtml(ev.eventName)}</h3>
          <span class="badge ${ev.pendingCount > 0 ? 'b-gold' : 'b-green'}">${ev.pendingCount > 0 ? ev.pendingCount + ' new' : 'Ready'}</span>
        </div>
        <div class="ev-stats">
          <span>${UI.escapeHtml(UI.formatDate(ev.eventDate))}</span>
          <span>· <strong>${ev.photoCount || 0}</strong> photos</span>
          <span>· <strong>${ev.faceCount || 0}</strong> faces</span>
        </div>
        <div class="flex gap-8 wrap">
          <button type="button" class="btn btn-accent btn-sm" data-qr="${ev.eventId}">QR Code</button>
          <button type="button" class="btn btn-light btn-sm" data-copy-drive="${UI.escapeHtml(ev.folderUrl)}">Copy Drive Link</button>
          <a class="btn btn-light btn-sm" href="${UI.escapeHtml(ev.folderUrl)}" target="_blank" rel="noopener">Open ↗</a>
        </div>
        <div class="flex gap-8 wrap" style="padding-top:10px;border-top:1px solid var(--border);">
          <button type="button" class="btn btn-dark btn-sm" data-scan="${ev.eventId}">Sync &amp; Scan Faces</button>
          <button type="button" class="btn btn-light btn-sm" data-up="${ev.eventId}">+ Upload</button>
          <button type="button" class="btn btn-danger btn-sm" data-del="${ev.eventId}">Delete</button>
        </div>
      </div>
    `).join('');

    $('eventList').querySelectorAll('[data-qr]').forEach((b) =>
      b.addEventListener('click', () => openQrModal(events.find((e) => e.eventId === b.getAttribute('data-qr'))))
    );
    $('eventList').querySelectorAll('[data-copy-drive]').forEach((b) =>
      b.addEventListener('click', () => UI.copyText(b.getAttribute('data-copy-drive'), 'Drive link copied — share with Camera Man!'))
    );
    $('eventList').querySelectorAll('[data-scan]').forEach((b) =>
      b.addEventListener('click', () => scanEventFaces(b.getAttribute('data-scan')))
    );
    $('eventList').querySelectorAll('[data-up]').forEach((b) =>
      b.addEventListener('click', () => {
        uploadTargetEventId = b.getAttribute('data-up');
        $('directUploadInput').click();
      })
    );
    $('eventList').querySelectorAll('[data-del]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete this event?')) return;
        await API.deleteEvent(b.getAttribute('data-del'));
        UI.toast('Event deleted.', 'success');
        await loadEvents();
      })
    );
  }

  async function scanEventFaces(eventId) {
    if (busy) return;
    busy = true;
    $('scanBar').classList.remove('hidden');
    $('scanText').textContent = 'Checking Drive folder for new photos…';
    $('scanFill').style.width = '10%';
    $('scanPct').textContent = '10%';

    try {
      const sync = await API.syncEvent(eventId);
      if (API.isDemo()) {
        UI.toast('All demo photos are already scanned!', 'success');
        return;
      }
      const list = await API.listEventPhotos(eventId);
      const pending = (list.photos || []).filter((p) => p.status === 'PENDING' || p.status === 'ERROR');
      if (!pending.length) {
        UI.toast(`Synced (${sync.added} new). All photos ready!`, 'success');
        await loadEvents();
        return;
      }

      $('scanText').textContent = 'Loading face scanner…';
      await Face.ensureModels();

      let done = 0;
      for (const p of pending) {
        $('scanText').textContent = `Scanning face ${done + 1} / ${pending.length}: ${p.fileName}`;
        try {
          const img = await API.getPhotoImage(eventId, p.fileId);
          const ext = await Face.extractAllFaces(img.dataUrl);
          await API.savePhotoFaces({ eventId, photoId: p.photoId, faces: ext.faces });
        } catch (err) {
          await API.savePhotoFaces({ eventId, photoId: p.photoId, error: err.message }).catch(() => {});
        }
        done++;
        const pct = Math.round((done / pending.length) * 100);
        $('scanPct').textContent = pct + '%';
        $('scanFill').style.width = pct + '%';
      }
      UI.toast(`Done! Scanned ${done} photo(s).`, 'success');
      await loadEvents();
    } catch (err) {
      UI.toast(err.message, 'error');
    } finally {
      busy = false;
      $('scanBar').classList.add('hidden');
    }
  }

  async function handleDirectUpload(fileList) {
    const files = Array.from(fileList || []).filter((f) => /^image\//.test(f.type));
    if (!files.length || !uploadTargetEventId || busy) return;
    busy = true;
    $('scanBar').classList.remove('hidden');
    $('scanText').textContent = 'Loading face scanner…';
    try { await Face.ensureModels(); } catch (e) {}

    let done = 0;
    for (const file of files) {
      $('scanText').textContent = `Uploading ${done + 1} / ${files.length}…`;
      try {
        const prep = await Face.preparePhotoForUpload(file);
        const faces = Face.isLoaded() ? (await Face.extractAllFaces(prep.dataUrl)).faces : null;
        await API.uploadPhoto({
          eventId: uploadTargetEventId,
          fileName: prep.fileName,
          mimeType: prep.mimeType,
          base64Data: prep.dataUrl,
          faces
        });
      } catch (err) {
        UI.toast(file.name + ': ' + err.message, 'error');
      }
      done++;
      const pct = Math.round((done / files.length) * 100);
      $('scanPct').textContent = pct + '%';
      $('scanFill').style.width = pct + '%';
    }
    busy = false;
    $('directUploadInput').value = '';
    $('scanBar').classList.add('hidden');
    UI.toast(`Uploaded ${done} photo(s)!`, 'success');
    await loadEvents();
  }

  async function openQrModal(ev) {
    if (!ev) return;
    const shareUrl = C.buildQrUrl(ev.eventId, ev.qrUrl);
    activePoster = Object.assign({}, ev, { shareUrl });
    $('pTitle').textContent = ev.eventName;
    $('pDate').textContent = UI.formatDate(ev.eventDate);
    $('pUrl').textContent = shareUrl;
    $('pOpenBtn').href = shareUrl;
    $('pLocalWarn').classList.toggle('hidden', !C.isLocalOrigin());
    await window.LMQrPoster.renderQrInto($('pQrCanvas'), shareUrl, 220);
    UI.openModal('mQr');
  }

  /* ---------------- GUEST QR SCREEN ---------------- */
  async function openGuest(eventId) {
    show('viewGuest');
    $('gSelfieCard').classList.remove('hidden');
    $('gError').classList.add('hidden');
    $('gResults').classList.add('hidden');
    $('gStatus').textContent = 'Loading event photos…';
    try {
      guestBundle = await API.getEvent(eventId);
      const { event, photos } = guestBundle;
      const totalFaces = photos.reduce((s, p) => s + (Array.isArray(p.faces) ? p.faces.length : 0), 0);

      document.title = event.eventName;
      $('gDate').textContent = UI.formatDate(event.eventDate);
      $('gTitle').textContent = event.eventName;
      $('gSub').textContent = `${photos.length} photos · ${totalFaces} faces ready`;
      $('gThresh').value = String(C.DEFAULT_MATCH_THRESHOLD);

      if (photos.length === 0) {
        $('gStatus').textContent = 'No photos uploaded yet — check back soon!';
      } else if (totalFaces === 0) {
        $('gStatus').textContent = 'Photos uploaded — admin needs to click "Sync & Scan Faces".';
      } else {
        $('gStatus').textContent = 'Upload your picture to see all photos with you';
      }

      if (API.isDemo()) {
        const faces = window.LMDemoData.getPersonas();
        $('gDemoFaces').classList.remove('hidden');
        $('gDemoList').innerHTML = faces.map((f) =>
          `<button type="button" class="btn btn-light btn-sm" data-demo-f="${f.id}" style="padding:4px 12px 4px 4px;">
            <img src="${f.avatar}" style="width:24px;height:24px;border-radius:50%;" alt=""> ${f.label}
          </button>`
        ).join('');
        $('gDemoList').querySelectorAll('[data-demo-f]').forEach((b) => {
          b.addEventListener('click', () => {
            const p = faces.find((x) => x.id === b.getAttribute('data-demo-f'));
            stopCam();
            setSelfie(p.avatar);
            guestDesc = p.desc;
            runMatch();
          });
        });
      }
    } catch (err) {
      $('gSelfieCard').classList.add('hidden');
      $('gError').classList.remove('hidden');
      $('gError').innerHTML = `<strong>Cannot open event</strong><div class="sm mt-8">${UI.escapeHtml(err.message)}</div>`;
    }
  }

  function setSelfie(src) {
    $('gIcon').classList.add('hidden');
    $('gVideo').classList.add('hidden');
    $('gImg').src = src;
    $('gImg').classList.remove('hidden');
  }

  async function processSelfie(input) {
    $('gRing').classList.add('scan');
    $('gHeading').textContent = 'Finding your photos…';
    try {
      const dataUrl = input instanceof Blob
        ? await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(input); })
        : input;
      setSelfie(dataUrl);
      guestDesc = await Face.extractSelfieDescriptor(dataUrl, (m) => { $('gStatus').textContent = m; });
      runMatch();
    } catch (err) {
      $('gHeading').textContent = 'Try Again';
      $('gStatus').textContent = err.message;
      UI.toast(err.message, 'error');
    } finally {
      $('gRing').classList.remove('scan');
    }
  }

  function runMatch() {
    if (!guestBundle || !guestDesc) return;
    const thresh = Number($('gThresh').value) || C.DEFAULT_MATCH_THRESHOLD;
    const matches = [];

    guestBundle.photos.forEach((ph) => {
      let best = Infinity;
      (ph.faces || []).forEach((item) => {
        const vec = Array.isArray(item) ? item : (item && Array.isArray(item.descriptor) ? item.descriptor : null);
        if (!vec || !vec.length) return;
        const dist = Face.euclideanDistance(guestDesc, vec);
        if (dist < best) best = dist;
      });
      if (best <= thresh) {
        matches.push({ photo: ph, confidence: Math.max(10, Math.min(99, Math.round((1 - best / 1.15) * 100))), dist: best });
      }
    });
    matches.sort((a, b) => a.dist - b.dist);

    $('gResults').classList.remove('hidden');
    $('gMatchTitle').textContent = `${matches.length} Photo${matches.length === 1 ? '' : 's'} Found`;
    $('gHeading').textContent = matches.length ? 'Here Are Your Photos!' : 'No Match Found';
    $('gStatus').textContent = matches.length
      ? 'Tap any photo to zoom or click Download.'
      : (API.isDemo() ? 'Demo uses sample faces — tap Maya, Arjun, or Priya, or connect Google Script.' : 'Try moving the slider toward Wide or upload a clearer photo.');
    $('gNoMatch').classList.toggle('hidden', matches.length > 0);

    $('gGrid').innerHTML = matches.map((m, i) => `
      <div class="p-card" data-lb="${i}">
        <img src="${UI.escapeHtml(m.photo.thumbUrl || m.photo.previewUrl)}" alt="" loading="lazy">
        <span class="p-tag">${m.confidence}%</span>
        <div class="p-foot">
          <a class="btn btn-accent btn-sm" style="width:100%;" href="${UI.escapeHtml(m.photo.downloadUrl)}" download="${UI.escapeHtml(m.photo.fileName)}" target="_blank" rel="noopener">Download</a>
        </div>
      </div>
    `).join('');

    const lbItems = matches.map((m) => ({
      fileName: m.photo.fileName,
      previewUrl: m.photo.previewUrl,
      thumbnailUrl: m.photo.thumbUrl,
      downloadUrl: m.photo.downloadUrl,
      confidence: m.confidence
    }));
    $('gGrid').querySelectorAll('[data-lb]').forEach((el) =>
      el.addEventListener('click', (e) => {
        if (e.target.tagName === 'A') return;
        UI.openLightbox(lbItems, Number(el.getAttribute('data-lb')));
      })
    );
    if (matches.length) $('gResults').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function startCam() {
    try {
      guestStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      $('gVideo').srcObject = guestStream;
      $('gVideo').classList.remove('hidden');
      $('gIcon').classList.add('hidden');
      $('gImg').classList.add('hidden');
      $('gCamBtn').classList.add('hidden');
      $('gSnapBtn').classList.remove('hidden');
      $('gStopBtn').classList.remove('hidden');
    } catch (e) { UI.toast('Camera blocked — use Take / Upload Selfie.', 'error'); }
  }

  function stopCam() {
    if (guestStream) { guestStream.getTracks().forEach((t) => t.stop()); guestStream = null; }
    $('gVideo').classList.add('hidden');
    $('gCamBtn').classList.remove('hidden');
    $('gSnapBtn').classList.add('hidden');
    $('gStopBtn').classList.add('hidden');
  }

  /* ---------------- BINDINGS ---------------- */
  function bindEvents() {
    $('loginForm').addEventListener('submit', (e) => {
      e.preventDefault();
      login($('loginEmail').value.trim(), $('loginPass').value);
    });
    $('demoAdminBtn').addEventListener('click', () => login('admin@demo.com', 'admin'));
    $('demoGuestBtn').addEventListener('click', () => openGuest('ev_demo_wedding'));
    $('logoutBtn').addEventListener('click', () => { API.logout().catch(() => {}); C.setToken(''); show('viewLogin'); });

    const openSetup = () => { $('apiUrlInput').value = C.getApiUrl(); $('setupMsg').classList.add('hidden'); UI.openModal('mSetup'); };
    $('openSetupBtn').addEventListener('click', openSetup);
    $('topSetupBtn').addEventListener('click', openSetup);
    $('testUrlBtn').addEventListener('click', async () => {
      const url = $('apiUrlInput').value.trim();
      $('setupMsg').classList.remove('hidden');
      try {
        const j = await (await fetch(url + '?action=health')).json();
        $('setupMsg').innerHTML = j.ok ? `<span style="color:var(--green);">✓ Connected!</span>` : `<span style="color:var(--red);">✕ ${UI.escapeHtml(j.error)}</span>`;
      } catch (e) { $('setupMsg').innerHTML = `<span style="color:var(--red);">✕ Cannot reach URL</span>`; }
    });
    $('saveUrlBtn').addEventListener('click', () => {
      C.setApiUrl($('apiUrlInput').value.trim()); C.setToken('');
      UI.closeModal('mSetup'); UI.updateModeIndicator();
      $('demoBar').classList.toggle('hidden', !API.isDemo());
      show('viewLogin'); UI.toast('Saved!', 'success');
    });
    $('useDemoBtn').addEventListener('click', () => {
      C.setApiUrl(''); C.setToken(''); UI.closeModal('mSetup'); UI.updateModeIndicator();
      $('demoBar').classList.remove('hidden'); show('viewLogin');
    });

    $('openAddEventBtn').addEventListener('click', () => {
      $('addEventForm').reset();
      $('evDate').value = new Date().toISOString().slice(0, 10);
      UI.openModal('mAddEvent');
    });
    $('addEventForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const ev = await API.addEvent({
          eventName: $('evName').value.trim(),
          eventDate: $('evDate').value,
          folderUrl: $('evFolder').value.trim(),
          siteUrl: C.getSiteUrl()
        });
        UI.closeModal('mAddEvent');
        await loadEvents();
        openQrModal(ev);
      } catch (err) { UI.toast(err.message, 'error'); }
    });

    $('directUploadInput').addEventListener('change', () => handleDirectUpload($('directUploadInput').files));
    $('pCopyBtn').addEventListener('click', () => activePoster && UI.copyText(activePoster.shareUrl || activePoster.qrUrl, 'QR link copied!'));
    $('pDlBtn').addEventListener('click', () => {
      if (!activePoster) return;
      window.LMQrPoster.downloadPosterPng({
        studioName: 'LensMatch',
        eventName: activePoster.eventName,
        eventDate: UI.formatDate(activePoster.eventDate),
        venue: '',
        url: activePoster.shareUrl || activePoster.qrUrl,
        brandColor: '#B4834C'
      });
    });

    $('gFile').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) { stopCam(); processSelfie(f); } });
    $('gCamBtn').addEventListener('click', startCam);
    $('gStopBtn').addEventListener('click', stopCam);
    $('gSnapBtn').addEventListener('click', () => {
      const v = $('gVideo'), cv = document.createElement('canvas');
      cv.width = v.videoWidth || 640; cv.height = v.videoHeight || 640;
      cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
      stopCam(); processSelfie(cv.toDataURL('image/jpeg', 0.9));
    });
    $('gThresh').addEventListener('input', () => { if (guestDesc) runMatch(); });
    $('gResetBtn').addEventListener('click', () => {
      guestDesc = null; $('gResults').classList.add('hidden');
      $('gImg').classList.add('hidden'); $('gIcon').classList.remove('hidden');
      $('gHeading').textContent = 'Upload a Selfie'; $('gStatus').textContent = 'See only photos with your face';
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
