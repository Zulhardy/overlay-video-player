// Code snippets injected into the video page (inside the panel's <webview>).
// They only touch the web page being shown in the overlay — never the game.

// "Focus mode": makes the video (or the site's player) fill the whole panel and hides the rest of the page.
exports.focusScript = (selector) => `(() => {
  try {
    const STYLE_ID = '__ovl_style';
    let target = ${JSON.stringify(selector || '')} ? document.querySelector(${JSON.stringify(selector || '')}) : null;
    if (!target) {
      let best = null, area = 0;
      document.querySelectorAll('video').forEach(v => {
        const r = v.getBoundingClientRect(); const a = r.width * r.height;
        if (!best || a > area) { best = v; area = a; }
      });
      target = best;
    }
    if (!target) {
      // video may live inside an iframe (embedded players): focus the biggest iframe instead
      let best = null, area = 0;
      document.querySelectorAll('iframe').forEach(f => {
        const r = f.getBoundingClientRect(); const a = r.width * r.height;
        if (a > area) { best = f; area = a; }
      });
      if (best && area > innerWidth * innerHeight * 0.15) target = best;
    }
    if (!target) return { ok: false, reason: 'no video yet' };
    if (target.tagName === 'VIDEO' && target.controls) target.controls = false; // our control bar replaces the built-in one
    if (!target.hasAttribute('data-ovl-focus')) {
      document.querySelectorAll('[data-ovl-focus]').forEach(e => e.removeAttribute('data-ovl-focus'));
      document.querySelectorAll('[data-ovl-anc]').forEach(e => e.removeAttribute('data-ovl-anc'));
      target.setAttribute('data-ovl-focus', '1');
      for (let p = target.parentElement; p; p = p.parentElement) p.setAttribute('data-ovl-anc', '1');
      setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    }
    if (!document.getElementById(STYLE_ID)) {
      const s = document.createElement('style'); s.id = STYLE_ID;
      s.textContent = \`
        html, body { overflow: hidden !important; background: #000 !important; }
        [data-ovl-anc] { transform: none !important; filter: none !important; contain: none !important;
                         will-change: auto !important; perspective: none !important; }
        body *:not([data-ovl-anc]):not([data-ovl-focus]):not([data-ovl-focus] *) { visibility: hidden !important; }
        [data-ovl-focus] { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important;
                           max-width: none !important; max-height: none !important; min-width: 0 !important; min-height: 0 !important;
                           margin: 0 !important; z-index: 2147483646 !important; background: #000 !important; visibility: visible !important; }
        [data-ovl-focus] * { visibility: visible; }
        video[data-ovl-focus] { object-fit: contain !important; }
        [data-ovl-focus]:not(video) video { min-width: 100% !important; min-height: 100% !important; max-width: 100% !important; max-height: 100% !important; }
        #movie_player .ytp-chrome-bottom, #movie_player .ytp-chrome-top, #movie_player .ytp-gradient-bottom, #movie_player .ytp-gradient-top,
        #movie_player .ytp-pause-overlay, #movie_player .ytp-ce-element, #movie_player .ytp-paid-content-overlay { display: none !important; }
        #movie_player[data-ovl-focus] .html5-video-container { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; }
        #movie_player[data-ovl-focus] video { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important;
                                              left: 0 !important; top: 0 !important; object-fit: contain !important; }
      \`;
      (document.head || document.documentElement).appendChild(s);
      window.dispatchEvent(new Event('resize'));
    }
    return { ok: true, tag: target.tagName };
  } catch (e) { return { ok: false, reason: String(e) }; }
})()`;

exports.unfocusScript = `(() => {
  document.getElementById('__ovl_style')?.remove();
  document.querySelectorAll('[data-ovl-focus]').forEach(e => e.removeAttribute('data-ovl-focus'));
  document.querySelectorAll('[data-ovl-anc]').forEach(e => e.removeAttribute('data-ovl-anc'));
  window.dispatchEvent(new Event('resize'));
  return true;
})()`;

// Area of the biggest <video> in a frame (used to pick which frame holds the video).
exports.probeScript = `(() => {
  let area = -1;
  document.querySelectorAll('video').forEach(v => { const r = v.getBoundingClientRect(); area = Math.max(area, r.width * r.height, 1); });
  return area;
})()`;

// Run a playback command against the main video of a frame and return its state.
exports.controlScript = (action, arg) => `(() => {
  const pick = () => {
    const f = document.querySelector('[data-ovl-focus]');
    let v = f && (f.tagName === 'VIDEO' ? f : f.querySelector('video'));
    if (!v) { let area = -1; document.querySelectorAll('video').forEach(x => { const r = x.getBoundingClientRect(); const a = r.width * r.height; if (a > area) { area = a; v = x; } }); }
    return v;
  };
  const v = pick();
  if (!v) return { hasVideo: false, title: document.title };
  const action = ${JSON.stringify(action)}, arg = ${JSON.stringify(arg ?? null)};
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  try {
    switch (action) {
      case 'toggle': if (v.paused) v.play().catch(() => {}); else v.pause(); break;
      case 'play': v.play().catch(() => {}); break;
      case 'pause': v.pause(); break;
      case 'seek': v.currentTime = clamp(v.currentTime + Number(arg), 0, isFinite(v.duration) ? v.duration : 1e9); break;
      case 'seekAbs': v.currentTime = clamp(Number(arg), 0, isFinite(v.duration) ? v.duration : 1e9); break;
      case 'seekTo': if (isFinite(v.duration)) v.currentTime = clamp(Number(arg), 0, 1) * v.duration; break;
      case 'volume': v.volume = clamp(v.volume + Number(arg), 0, 1); if (v.volume > 0) v.muted = false; break;
      case 'setVolume': v.volume = clamp(Number(arg), 0, 1); if (v.volume > 0) v.muted = false; break;
      case 'mute': v.muted = !v.muted; break;
      case 'setMuted': v.muted = !!arg; break;
      case 'rate': v.playbackRate = clamp(Number(arg), 0.25, 4); break;
      case 'state': default: break;
    }
  } catch (e) {}
  return { hasVideo: true, paused: v.paused, currentTime: v.currentTime, duration: isFinite(v.duration) ? v.duration : 0,
           volume: v.volume, muted: v.muted, rate: v.playbackRate, live: !isFinite(v.duration),
           title: document.title, readyState: v.readyState };
})()`;

// Diagnostics: how the main video looks from inside the page (frame pixels drawn to a canvas, size, styles, decoder stats).
exports.diagScript = `(() => {
  const v = document.querySelector('[data-ovl-focus] video') || document.querySelector('video[data-ovl-focus]') || document.querySelector('video');
  if (!v) return { noVideo: true };
  const r = v.getBoundingClientRect(), cs = getComputedStyle(v);
  let frameLit = null, err = null;
  try {
    const c = document.createElement('canvas'); c.width = 64; c.height = 36;
    const x = c.getContext('2d'); x.drawImage(v, 0, 0, 64, 36);
    const d = x.getImageData(0, 0, 64, 36).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if ((d[i] + d[i + 1] + d[i + 2]) / 3 > 24) n++;
    frameLit = +(n / (64 * 36)).toFixed(3);
  } catch (e) { err = String(e); }
  const q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : {};
  const anc = []; for (let p = v.parentElement, i = 0; p && i < 6; p = p.parentElement, i++) { const s = getComputedStyle(p); anc.push(p.id || p.className.toString().slice(0, 30) || p.tagName, s.visibility, s.opacity, s.display); }
  const box = el => { const s = getComputedStyle(el), b = el.getBoundingClientRect();
    return { el: (el.tagName + (el.id ? '#' + el.id : '') + (el.className ? '.' + el.className.toString().split(' ').slice(0, 2).join('.') : '')).slice(0, 60),
             pos: s.position, w: Math.round(b.width), h: Math.round(b.height), cssH: s.height, top: s.top, inline: (el.getAttribute('style') || '').slice(0, 120) }; };
  const layout = [box(v)]; for (let p = v.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) layout.push(box(p));
  return { rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, view: { w: innerWidth, h: innerHeight },
           videoSize: [v.videoWidth, v.videoHeight], t: +v.currentTime.toFixed(1), paused: v.paused, ad: !!document.querySelector('.ad-showing'),
           style: { display: cs.display, visibility: cs.visibility, opacity: cs.opacity, transform: cs.transform, objectFit: cs.objectFit },
           frameLit, err, decoded: q.totalVideoFrames, dropped: q.droppedVideoFrames, ancestors: anc, layout };
})()`;

// Captions (subtitles). want: true = on, false = off, null = just report.
// YouTube: uses the player's own subtitles button (state read from aria-pressed) and, when off, also hides the caption layer
// so a caption YouTube re-enables on the next video never shows. Other sites: the <video>'s text tracks.
exports.captionsScript = (want) => `(() => {
  const want = ${JSON.stringify(want)};
  const p = document.querySelector('#movie_player');
  const setHide = (h) => {
    let s = document.getElementById('__ovl_nocc');
    if (h && !s) { s = document.createElement('style'); s.id = '__ovl_nocc';
      s.textContent = '.ytp-caption-window-container, .caption-window { display: none !important; } video::cue { opacity: 0 !important; }';
      (document.head || document.documentElement).appendChild(s); }
    if (!h && s) s.remove();
  };
  if (p) {
    const btn = p.querySelector('.ytp-subtitles-button');
    const available = !!btn && getComputedStyle(btn).display !== 'none' && !btn.hasAttribute('disabled');
    const isOn = () => btn ? btn.getAttribute('aria-pressed') === 'true' : false;
    if (want !== null && available && isOn() !== want) {
      try { if (typeof p.toggleSubtitles === 'function') p.toggleSubtitles(); else btn.click(); } catch (e) { btn.click(); }
      if (isOn() !== want) { try { btn.click(); } catch (e) {} }
    }
    if (want !== null) setHide(!want);
    return { site: 'youtube', available, on: want === false ? false : isOn() };
  }
  const v = document.querySelector('[data-ovl-focus] video') || document.querySelector('video[data-ovl-focus]') || document.querySelector('video');
  if (!v) return { available: false, on: false };
  const tracks = [...v.textTracks].filter(t => t.kind === 'subtitles' || t.kind === 'captions');
  if (want !== null && tracks.length) {
    if (want) { if (!tracks.some(t => t.mode === 'showing')) tracks[0].mode = 'showing'; }
    else tracks.forEach(t => { t.mode = 'disabled'; });
  }
  if (want !== null) setHide(!want);
  return { site: 'video', available: tracks.length > 0, on: tracks.some(t => t.mode === 'showing') };
})()`;

// Subtitle languages. list: what the video offers (+ YouTube auto-translate targets) and what is selected now.
exports.captionTracksScript = `(() => {
  const p = document.querySelector('#movie_player');
  if (p && typeof p.getOption === 'function') {
    try { if (typeof p.loadModule === 'function') p.loadModule('captions'); } catch (e) {}
    let list = [], cur = null, tl = [];
    try { list = p.getOption('captions', 'tracklist') || []; } catch (e) {}
    try { cur = p.getOption('captions', 'track') || null; } catch (e) {}
    try { tl = p.getOption('captions', 'translationLanguages') || []; } catch (e) {}
    const tracks = list.map((t, i) => ({ id: String(i), lang: t.languageCode, label: t.displayName || (t.languageName && (t.languageName.simpleText || t.languageName)) || t.languageCode, auto: t.kind === 'asr' }));
    const translations = tl.map(t => ({ code: t.languageCode, label: (t.languageName && (t.languageName.simpleText || t.languageName)) || t.languageCode }));
    const on = cur && cur.languageCode ? { lang: cur.languageCode, auto: cur.kind === 'asr', translate: cur.translationLanguage ? cur.translationLanguage.languageCode : null } : null;
    return { site: 'youtube', tracks, translations, current: on };
  }
  const v = document.querySelector('[data-ovl-focus] video') || document.querySelector('video[data-ovl-focus]') || document.querySelector('video');
  if (!v) return { site: 'none', tracks: [], translations: [], current: null };
  const all = [...v.textTracks].filter(t => t.kind === 'subtitles' || t.kind === 'captions');
  const tracks = all.map((t, i) => ({ id: String(i), lang: t.language, label: t.label || t.language || ('Track ' + (i + 1)), auto: false }));
  const i = all.findIndex(t => t.mode === 'showing');
  return { site: 'video', tracks, translations: [], current: i >= 0 ? { lang: all[i].language || String(i), translate: null, id: String(i) } : null };
})()`;

// Choose a subtitle language. sel = { lang, translate } (translate = target language for YouTube auto-translate, or null)
exports.setCaptionTrackScript = (sel) => `(() => {
  const sel = ${JSON.stringify(sel)};
  const p = document.querySelector('#movie_player');
  document.getElementById('__ovl_nocc')?.remove();
  if (p && typeof p.setOption === 'function') {
    try { if (typeof p.loadModule === 'function') p.loadModule('captions'); } catch (e) {}
    let list = []; try { list = p.getOption('captions', 'tracklist') || []; } catch (e) {}
    // prefer a human-made track in that language over the automatic one
    const base = list.find(t => t.languageCode === sel.lang && (t.kind === 'asr') === !!sel.auto) || list.find(t => t.languageCode === sel.lang && t.kind !== 'asr') || list.find(t => t.languageCode === sel.lang) || (sel.translate ? list[0] : null);
    if (!base) return { ok: false, reason: 'language not available' };
    const btn = p.querySelector('.ytp-subtitles-button');
    if (btn && btn.getAttribute('aria-pressed') !== 'true') { try { p.toggleSubtitles ? p.toggleSubtitles() : btn.click(); } catch (e) {} }
    const track = sel.translate ? Object.assign({}, base, { translationLanguage: { languageCode: sel.translate } }) : base;
    try { p.setOption('captions', 'track', track); } catch (e) { return { ok: false, reason: String(e) }; }
    let cur = null; try { cur = p.getOption('captions', 'track'); } catch (e) {}
    return { ok: true, current: cur && cur.languageCode ? { lang: cur.languageCode, auto: cur.kind === 'asr', translate: cur.translationLanguage ? cur.translationLanguage.languageCode : null } : null };
  }
  const v = document.querySelector('[data-ovl-focus] video') || document.querySelector('video[data-ovl-focus]') || document.querySelector('video');
  if (!v) return { ok: false, reason: 'no video' };
  const all = [...v.textTracks].filter(t => t.kind === 'subtitles' || t.kind === 'captions');
  const pick = all.find((t, i) => (sel.id !== undefined && String(i) === String(sel.id)) || (sel.lang && t.language === sel.lang));
  if (!pick) return { ok: false, reason: 'language not available' };
  all.forEach(t => { t.mode = t === pick ? 'showing' : 'disabled'; });
  return { ok: true, current: { lang: pick.language, translate: null } };
})()`;
