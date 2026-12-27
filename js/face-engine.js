/**
 * face-engine.js
 * Client-side neural face detection & 128-D embedding matching wrapper
 * powered by @vladmandic/face-api (WebGL/WASM directly in the browser).
 *
 * Privacy win: Guest selfies never need to be uploaded or stored on a server.
 */
window.LMFaceEngine = (function () {
  let modelsLoaded = false;
  let loadPromise = null;
  const SCRIPT_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/dist/face-api.js';

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (window.faceapi) return resolve(window.faceapi);
      const existing = document.querySelector('script[data-faceapi]');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.faceapi));
        existing.addEventListener('error', reject);
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.setAttribute('data-faceapi', 'true');
      s.onload = () => resolve(window.faceapi);
      s.onerror = () => reject(new Error('Failed to load face recognition library from CDN.'));
      document.head.appendChild(s);
    });
  }

  async function ensureModels(onStatus) {
    if (modelsLoaded && window.faceapi) return window.faceapi;
    if (loadPromise) return loadPromise;

    loadPromise = (async () => {
      if (onStatus) onStatus('Loading face recognition engine…');
      const faceapi = await loadScript(SCRIPT_URL);
      const modelUrl = window.LENSMATCH_CONFIG.FACE_MODEL_CDN;

      if (onStatus) onStatus('Downloading neural face models (cached after first load)…');
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri(modelUrl),
        faceapi.nets.faceLandmark68Net.loadFromUri(modelUrl),
        faceapi.nets.faceRecognitionNet.loadFromUri(modelUrl)
      ]);
      modelsLoaded = true;
      if (onStatus) onStatus('Face engine ready.');
      return faceapi;
    })();

    try {
      return await loadPromise;
    } catch (err) {
      loadPromise = null;
      throw err;
    }
  }

  /**
   * Read an image File/Blob or data URL into an HTMLImageElement.
   */
  function loadImageElement(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode image.'));
      if (src instanceof Blob) {
        const reader = new FileReader();
        reader.onload = () => { img.src = reader.result; };
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(src);
      } else {
        img.src = src;
      }
    });
  }

  /**
   * Resize an image on an offscreen canvas to a maximum dimension.
   * Returns both the canvas (for fast inference) and a compressed JPEG data URL.
   */
  function resizeToCanvas(img, maxDim, quality) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    let targetW = w;
    let targetH = h;
    if (Math.max(w, h) > maxDim) {
      const scale = maxDim / Math.max(w, h);
      targetW = Math.round(w * scale);
      targetH = Math.round(h * scale);
    }
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return {
      canvas,
      width: targetW,
      height: targetH,
      dataUrl: canvas.toDataURL('image/jpeg', quality || 0.88)
    };
  }

  /**
   * Detect ALL faces and compute 128-D embeddings for an event photo.
   */
  async function extractAllFaces(input, onStatus) {
    const faceapi = await ensureModels(onStatus);
    const img = await loadImageElement(input);
    const resized = resizeToCanvas(img, 1280, 0.88);
    const options = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.45 });
    const detections = await faceapi
      .detectAllFaces(resized.canvas, options)
      .withFaceLandmarks()
      .withFaceDescriptors();

    return {
      width: img.naturalWidth || resized.width,
      height: img.naturalHeight || resized.height,
      faces: detections.map((det) => ({
        descriptor: Array.from(det.descriptor).map((v) => Math.round(v * 10000) / 10000),
        confidence: Math.round(det.detection.score * 1000) / 1000,
        box: {
          x: Math.round(det.detection.box.x),
          y: Math.round(det.detection.box.y),
          w: Math.round(det.detection.box.width),
          h: Math.round(det.detection.box.height)
        }
      }))
    };
  }

  /**
   * Extract the dominant (largest) face descriptor from a guest selfie.
   * Picks the largest face so background bystanders don't steal the match.
   */
  async function extractSelfieDescriptor(input, onStatus) {
    const faceapi = await ensureModels(onStatus);
    const img = await loadImageElement(input);
    const resized = resizeToCanvas(img, 960, 0.92);
    const options = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.32 });
    const detections = await faceapi
      .detectAllFaces(resized.canvas, options)
      .withFaceLandmarks()
      .withFaceDescriptors();

    if (!detections || detections.length === 0) {
      throw new Error('No face found in your selfie. Please try a bright, front-facing photo.');
    }

    // Choose the largest face box (closest person to the camera = the guest!)
    detections.sort((a, b) => {
      const areaA = a.detection.box.width * a.detection.box.height;
      const areaB = b.detection.box.width * b.detection.box.height;
      return areaB - areaA;
    });
    return Array.from(detections[0].descriptor);
  }

  /**
   * Euclidean distance between two 128-D descriptors.
   */
  function euclideanDistance(a, b) {
    let sum = 0;
    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i++) {
      const d = Number(a[i]) - Number(b[i]);
      sum += d * d;
    }
    return Math.sqrt(sum);
  }

  /**
   * Match a selfie descriptor against the event's descriptor bundle locally (<50ms for thousands of faces).
   * Returns deduplicated photo matches sorted by best (lowest) distance.
   */
  function matchAgainstBundle(queryDescriptor, bundle, threshold) {
    const maxDist = Number(threshold) || (bundle.event && bundle.event.matchThreshold) || window.LENSMATCH_CONFIG.DEFAULT_MATCH_THRESHOLD;
    const bestByPhoto = {};

    (bundle.descriptors || []).forEach((item) => {
      if (!Array.isArray(item.d) || item.d.length === 0) return;
      const dist = euclideanDistance(queryDescriptor, item.d);
      if (dist <= maxDist) {
        if (!bestByPhoto[item.p] || dist < bestByPhoto[item.p].distance) {
          bestByPhoto[item.p] = { distance: dist, faceIndex: item.i };
        }
      }
    });

    return Object.keys(bestByPhoto)
      .map((photoId) => {
        const photo = bundle.photos[photoId];
        if (!photo) return null;
        const m = bestByPhoto[photoId];
        // Map Euclidean distance [0.0 -> 0.8] cleanly onto intuitive [99% -> 40%] match score
        const confidence = Math.max(10, Math.min(99, Math.round((1 - m.distance / 1.15) * 100)));
        return {
          photo,
          distance: Math.round(m.distance * 10000) / 10000,
          confidence
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.distance - b.distance);
  }

  /**
   * Prepare an uploaded photo for GAS single-request upload (resizing only if > MAX_UPLOAD_DIMENSION).
   */
  async function preparePhotoForUpload(file) {
    const img = await loadImageElement(file);
    const maxDim = window.LENSMATCH_CONFIG.MAX_UPLOAD_DIMENSION;
    const quality = window.LENSMATCH_CONFIG.JPEG_QUALITY;
    const resized = resizeToCanvas(img, maxDim, quality);
    return {
      fileName: file.name.replace(/\.[^.]+$/, '') + '.jpg',
      mimeType: 'image/jpeg',
      width: resized.width,
      height: resized.height,
      dataUrl: resized.dataUrl
    };
  }

  return {
    isLoaded: () => modelsLoaded,
    ensureModels,
    loadImageElement,
    extractAllFaces,
    extractSelfieDescriptor,
    euclideanDistance,
    matchAgainstBundle,
    preparePhotoForUpload
  };
})();
