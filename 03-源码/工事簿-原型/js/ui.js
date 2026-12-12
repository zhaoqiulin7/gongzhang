/* 工事簿 · 通用 UI：图标、弹层、提示、通知、图片预览、音频播放 */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function icon(name, cls) {
    return '<svg class="ic ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  /* ---------- toast ---------- */
  let toastTimer = null;
  function toast(msg, kind, ms) {
    const el = $('#toast');
    if (!el) return;
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    requestAnimationFrame(() => el.classList.add('show'));
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
      toastTimer = null;
    }, ms || 2200);
  }

  /* ---------- 底部弹层 ---------- */
  const sheetRoot = $('#sheetRoot');
  let sheet = null;

  function sheetInner(opts) {
    return (
      '<div class="sheet-grab"><i></i></div>' +
      '<div class="sheet-head">' +
        '<div class="st"><b>' + esc(opts.title || '') + '</b>' +
          (opts.sub ? '<span>' + esc(opts.sub) + '</span>' : '') +
        '</div>' +
        '<button class="sheet-close" type="button" data-sheet-close aria-label="关闭">' + icon('close') + '</button>' +
      '</div>' +
      '<div class="sheet-body">' + (opts.body || '') + '</div>' +
      (opts.foot ? '<div class="sheet-foot">' + opts.foot + '</div>' : '') +
      (opts.compact ? '' : '')
    );
  }

  function openSheet(opts) {
    if (!sheetRoot) return null;
    const replace = !!sheet;
    if (!replace) {
      sheetRoot.innerHTML = '<div class="sheet-scrim" data-sheet-close></div><section class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(opts.title || '编辑') + '"></section>';
      sheetRoot.classList.add('show');
      sheetRoot.setAttribute('aria-hidden', 'false');
      sheetRoot.querySelector('.sheet').innerHTML = sheetInner(opts);
      history.pushState({ gsbSheet: 1 }, '');
      sheet = { root: sheetRoot, opts: opts };
      requestAnimationFrame(() => sheetRoot.classList.add('open'));
      setTimeout(() => {
        const first = sheetRoot.querySelector('.sheet-body textarea, .sheet-body input, .sheet-body [data-autofocus]');
        if (first && opts.autofocus) first.focus({ preventScroll: true });
      }, 300);
    } else {
      if (sheet.opts && sheet.opts.onClose) {
        try { sheet.opts.onClose(); } catch (e) { /* 忽略 */ }
      }
      sheetRoot.querySelector('.sheet').setAttribute('aria-label', opts.title || '编辑');
      sheetRoot.querySelector('.sheet').innerHTML = sheetInner(opts);
      sheet.opts = opts;
    }

    sheetRoot.querySelectorAll('[data-sheet-close]').forEach((el) => {
      el.onclick = () => closeSheet();
    });

    if (opts.onReady) {
      try { opts.onReady(sheetRoot.querySelector('.sheet')); } catch (e) { console.error(e); }
    }
    return sheet;
  }

  function closeSheet() {
    if (!sheet) return;
    const opts = sheet.opts;
    sheet = null;
    sheetRoot.classList.remove('open');
    if (opts && opts.onClose) {
      try { opts.onClose(); } catch (e) { /* 忽略 */ }
    }
    setTimeout(() => {
      sheetRoot.classList.remove('show');
      sheetRoot.setAttribute('aria-hidden', 'true');
      sheetRoot.innerHTML = '';
    }, 240);
    if (history.state && history.state.gsbSheet) history.back();
  }

  function closeSheetFromPop() {
    if (!sheet) return;
    const opts = sheet.opts;
    sheet = null;
    sheetRoot.classList.remove('open');
    if (opts && opts.onClose) {
      try { opts.onClose(); } catch (e) { /* 忽略 */ }
    }
    setTimeout(() => {
      sheetRoot.classList.remove('show');
      sheetRoot.setAttribute('aria-hidden', 'true');
      sheetRoot.innerHTML = '';
    }, 240);
  }

  window.addEventListener('popstate', () => {
    if (sheet) closeSheetFromPop();
  });

  /* ---------- 大图 ---------- */
  const lb = $('#lightbox');
  function lightbox(url) {
    if (!lb || !url) return;
    lb.innerHTML = '<button class="lb-close" type="button" aria-label="关闭">' + icon('close') + '</button><img alt="现场照片" src="' + url + '">';
    lb.classList.add('show');
    lb.setAttribute('aria-hidden', 'false');
    lb.querySelector('.lb-close').onclick = closeLightbox;
    lb.onclick = (e) => { if (e.target === lb) closeLightbox(); };
  }
  function closeLightbox() {
    if (!lb) return;
    lb.classList.remove('show');
    lb.setAttribute('aria-hidden', 'true');
    lb.innerHTML = '';
  }

  /* ---------- 系统通知 ---------- */
  function notifSupported() {
    return typeof window.Notification !== 'undefined';
  }

  async function permission() {
    if (!notifSupported()) return 'unsupported';
    return Notification.permission;
  }

  async function requestPermission() {
    if (!notifSupported()) return 'unsupported';
    try {
      return await Notification.requestPermission();
    } catch (e) {
      return 'denied';
    }
  }

  async function notify(title, body, tag) {
    if (!notifSupported() || Notification.permission !== 'granted') return false;
    const options = {
      body: body,
      tag: tag || 'gsb-reminder',
      icon: 'icon.svg',
      badge: 'icon.svg',
      lang: 'zh-CN',
      vibrate: [80, 40, 80]
    };
    try {
      if (navigator.serviceWorker) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && reg.showNotification) {
          await reg.showNotification(title, options);
          return true;
        }
      }
      new Notification(title, options);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------- 音频播放（全局单实例） ---------- */
  let audioEl = null;
  let audioState = null;

  function toggleAudio(url, onTick, onEnd) {
    if (!url) return;
    if (audioState && audioState.url === url) {
      if (audioEl.paused) audioEl.play(); else audioEl.pause();
      return;
    }
    stopAudio();
    audioEl = new Audio(url);
    audioState = { url: url, onTick: onTick, onEnd: onEnd, raf: null };
    audioEl.addEventListener('timeupdate', () => {
      if (audioState && audioState.onTick) {
        const d = audioEl.duration || 0;
        audioState.onTick(d ? Math.min(1, audioEl.currentTime / d) : 0, audioEl.currentTime, d);
      }
    });
    audioEl.addEventListener('ended', () => {
      if (audioState) {
        if (audioState.onTick) audioState.onTick(0, 0, audioEl.duration || 0);
        if (audioState.onEnd) audioState.onEnd();
      }
    });
    audioEl.play().catch(() => toast('录音无法播放'));
    if (onTick) onTick(0, 0, 0);
  }

  function stopAudio() {
    if (audioEl) {
      audioEl.pause();
      audioEl.src = '';
      audioEl = null;
    }
    audioState = null;
  }

  function audioPlaying(url) {
    return !!(audioState && audioState.url === url && audioEl && !audioEl.paused);
  }

  window.UI = {
    $, $$, esc, icon, toast,
    openSheet, closeSheet,
    lightbox, closeLightbox,
    notifSupported, permission, requestPermission, notify,
    toggleAudio, stopAudio, audioPlaying
  };
})();
