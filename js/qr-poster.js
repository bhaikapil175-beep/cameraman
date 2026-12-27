/**
 * qr-poster.js
 * Renders crisp QR codes into a container and generates a high-resolution,
 * print-ready PNG Event Tent Card poster for tables and venue check-in desks.
 */
window.LMQrPoster = (function () {
  const QR_CDN = 'https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js';
  let qrLoadPromise = null;

  function loadQrLib() {
    if (window.QRCode && typeof window.QRCode.toCanvas === 'function') {
      return Promise.resolve(window.QRCode);
    }
    if (qrLoadPromise) return qrLoadPromise;
    qrLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = QR_CDN;
      s.async = true;
      s.onload = () => resolve(window.QRCode);
      s.onerror = () => reject(new Error('QR library CDN unavailable'));
      document.head.appendChild(s);
    });
    return qrLoadPromise;
  }

  /**
   * Render a QR code into targetEl (canvas if library loads, or fallback img).
   */
  async function renderQrInto(targetEl, url, size = 210) {
    targetEl.innerHTML = '';
    try {
      const QRCode = await loadQrLib();
      const canvas = document.createElement('canvas');
      await QRCode.toCanvas(canvas, url, {
        width: size,
        margin: 1,
        color: { dark: '#18181B', light: '#FFFFFF' },
        errorCorrectionLevel: 'M'
      });
      targetEl.appendChild(canvas);
      return canvas;
    } catch (e) {
      const img = document.createElement('img');
      img.width = size;
      img.height = size;
      img.alt = 'Event QR Code';
      img.crossOrigin = 'anonymous';
      img.src = 'https://api.qrserver.com/v1/create-qr-code/?size=' + size + 'x' + size + '&margin=8&data=' + encodeURIComponent(url);
      targetEl.appendChild(img);
      return img;
    }
  }

  /**
   * Export a crisp 1000x1400 branded QR Tent Card PNG ready for printing.
   */
  async function downloadPosterPng(opts) {
    const { studioName, eventName, eventDate, venue, url, brandColor } = opts;
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 1400;
    const ctx = canvas.getContext('2d');
    const accent = brandColor || '#B4834C';

    // Background & editorial frame
    ctx.fillStyle = '#FAF9F7';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#D6D3D1';
    ctx.lineWidth = 4;
    ctx.strokeRect(48, 48, 904, 1304);

    ctx.fillStyle = accent;
    ctx.fillRect(48, 48, 904, 14);

    // Studio name
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText(String(studioName || 'PHOTO STUDIO').toUpperCase(), 500, 175);

    // Event title (wrapped cleanly)
    ctx.fillStyle = '#18181B';
    ctx.font = 'bold 58px Georgia, serif';
    wrapText(ctx, eventName || 'Event Gallery', 500, 270, 780, 68);

    // Date & venue
    const meta = [eventDate, venue].filter(Boolean).join('  ·  ');
    if (meta) {
      ctx.fillStyle = '#78716C';
      ctx.font = '26px Arial, sans-serif';
      ctx.fillText(meta, 500, 415);
    }

    // QR Frame
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, 210, 480, 580, 580, 32);
    ctx.fill();
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 6;
    ctx.stroke();

    const qrHolder = document.createElement('div');
    const qrEl = await renderQrInto(qrHolder, url, 500);
    if (qrEl.tagName === 'CANVAS') {
      ctx.drawImage(qrEl, 250, 520, 500, 500);
    } else {
      await new Promise((res) => {
        if (qrEl.complete) return res();
        qrEl.onload = res;
        qrEl.onerror = res;
      });
      try { ctx.drawImage(qrEl, 250, 520, 500, 500); } catch (e) {}
    }

    // Footer CTA
    ctx.fillStyle = '#18181B';
    ctx.font = 'bold 38px Arial, sans-serif';
    ctx.fillText('Scan to Find Your Photos', 500, 1155);

    ctx.fillStyle = '#52525B';
    ctx.font = '26px Arial, sans-serif';
    ctx.fillText('Upload a quick selfie to unlock your', 500, 1212);
    ctx.fillText('personal high-resolution gallery.', 500, 1250);

    ctx.fillStyle = '#A8A29E';
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText('Private · Instant · Powered by LensMatch Studio', 500, 1315);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = String(eventName || 'event-qr').replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '-qr-poster.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = String(text).split(' ');
    let line = '';
    let currY = y;
    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + ' ';
      if (ctx.measureText(testLine).width > maxWidth && n > 0) {
        ctx.fillText(line.trim(), x, currY);
        line = words[n] + ' ';
        currY += lineHeight;
      } else {
        line = testLine;
      }
    }
    ctx.fillText(line.trim(), x, currY);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  return { renderQrInto, downloadPosterPng };
})();
