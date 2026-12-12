/* 工事簿 · 现场采集：拍照压缩、录音、定位 */
(function () {
  'use strict';

  async function compressPhoto(file, maxSide, quality) {
    const max = maxSide || 1280;
    const q = quality || 0.72;
    let source = null;
    let w = 0;
    let h = 0;
    let close = null;

    if ('createImageBitmap' in window) {
      try {
        source = await createImageBitmap(file);
        w = source.width;
        h = source.height;
        close = () => source.close && source.close();
      } catch (e) {
        source = null;
      }
    }
    if (!source) {
      const url = URL.createObjectURL(file);
      source = await new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = () => rej(new Error('图片读取失败'));
        img.src = url;
      });
      w = source.naturalWidth;
      h = source.naturalHeight;
      close = () => URL.revokeObjectURL(url);
    }

    const scale = Math.min(1, max / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0, cw, ch);
    if (close) close();

    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));
    if (!blob) throw new Error('图片压缩失败');
    return { blob, w: cw, h: ch };
  }

  /* ---- 录音 ---- */
  let rec = null;
  let tracks = null;
  let chunks = [];
  let startedAt = 0;
  let tickTimer = null;

  const AudioRec = {
    active() { return !!rec; },

    async start(onTick) {
      if (rec) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !('MediaRecorder' in window)) {
        throw new Error('当前浏览器不支持录音，请用手机浏览器打开');
      }
      tracks = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', ''].find((m) => {
        if (!m) return true;
        try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; }
      });
      rec = new MediaRecorder(tracks, mime ? { mimeType: mime } : undefined);
      chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.start(250);
      startedAt = Date.now();
      if (onTick) {
        onTick(0);
        tickTimer = setInterval(() => onTick((Date.now() - startedAt) / 1000), 500);
      }
    },

    stop() {
      return new Promise((resolve, reject) => {
        if (!rec) { reject(new Error('没有正在进行的录音')); return; }
        const seconds = (Date.now() - startedAt) / 1000;
        const r = rec;
        rec = null;
        if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
        r.onstop = () => {
          const type = r.mimeType || 'audio/webm';
          const blob = new Blob(chunks, { type });
          chunks = [];
          if (tracks) { tracks.getTracks().forEach((t) => t.stop()); tracks = null; }
          resolve({ blob, duration: seconds });
        };
        r.onerror = () => {
          if (tracks) { tracks.getTracks().forEach((t) => t.stop()); tracks = null; }
          reject(r.error || new Error('录音失败'));
        };
        try { r.stop(); } catch (e) { reject(e); }
      });
    },

    cancel() {
      if (!rec) return;
      const r = rec;
      rec = null;
      if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
      try { r.stop(); } catch (e) { /* 忽略 */ }
      if (tracks) { tracks.getTracks().forEach((t) => t.stop()); tracks = null; }
    }
  };

  /* ---- 定位 ---- */
  function locate() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('设备不支持定位'));
        return;
      }
      const timer = setTimeout(() => reject(new Error('定位超时')), 9000);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          clearTimeout(timer);
          resolve({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            acc: Math.round(pos.coords.accuracy || 0)
          });
        },
        (err) => {
          clearTimeout(timer);
          const msg = err && err.code === 1 ? '未授权定位' : '定位失败';
          reject(new Error(msg));
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );
    });
  }

  window.Capture = { compressPhoto, AudioRec, locate };
})();
