// Overlay Video Player — main process
// Shows ONE always-on-top, draggable video panel over a game (borderless/windowed-fullscreen mode).
// It is a separate, normal desktop program: it does NOT inject into, hook, read or modify the game or its files.

const { app, BrowserWindow, screen, globalShortcut, ipcMain, dialog, session, Tray, Menu, nativeImage, nativeTheme, shell, clipboard, desktopCapturer, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const inject = require('./inject');
const updaterLib = require('./updater');

// ---------- paths, logging ----------
const ROOT = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..');
const RES = app.getAppPath(); // bundled profiles/assets
let DATA = ROOT; // config + logs live next to the program (portable). Falls back to %APPDATA% if not writable.
// A real write is the only reliable test: on Windows fs.accessSync only looks at the read-only flag, so a folder such as
// Program Files (where an installed copy lives) would wrongly count as writable.
// Keep the settings folder name from before the product was renamed, so existing installs still find their settings, favourites and cookies.
try { app.setPath('userData', path.join(app.getPath('appData'), 'Video Player Overlay')); } catch {}
try { const probe = path.join(ROOT, '.write-test'); fs.writeFileSync(probe, ''); fs.unlinkSync(probe); } catch { DATA = app.getPath('userData'); }
// An installed copy (the installer puts an uninstaller, unins000.exe, next to the program) keeps its settings in AppData, however the user
// chose to install it: a per-user install or a folder such as D:\Apps is writable, but the uninstaller and the guide expect them in AppData.
// A copy that already has a config.json next to it (installed into a writable folder by an earlier version) keeps using it.
if (app.isPackaged && fs.existsSync(path.join(ROOT, 'unins000.exe')) && !fs.existsSync(path.join(ROOT, 'config.json'))) DATA = app.getPath('userData');
const LOG_DIR = path.join(DATA, 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });
const LOG_FILE = path.join(LOG_DIR, 'overlay.log');
try { if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 2e6) fs.renameSync(LOG_FILE, LOG_FILE + '.old'); } catch {}
function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')}`;
  console.log(line);
  try { fs.appendFileSync(LOG_FILE, line + '\n'); } catch {}
}
// Errors are logged, but the same error is written at most once a minute (so a repeating one can't flood the log).
const seenErr = new Map();
function logErr(kind, e) {
  const msg = (e && e.message) || String(e), now = Date.now(), last = seenErr.get(msg);
  if (last && now - last.t < 60000) { last.n++; return; }
  const extra = last && last.n ? ` (repeated ${last.n} more times)` : '';
  seenErr.set(msg, { t: now, n: 0 });
  log(kind + extra, e && e.stack || String(e));
}
process.on('uncaughtException', e => logErr('UNCAUGHT', e));
process.on('unhandledRejection', e => logErr('UNHANDLED', e));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- config ----------
const CONFIG_FILE = path.join(DATA, 'config.json');

// ---------- graphics mode (must be decided before the app starts) ----------
// On Windows, Chromium may put video on a separate GPU "overlay plane". Inside an always-on-top window that plane can
// stay invisible: sound plays, captions show, but the picture is black. We switch that off, and if the on-screen check
// still sees a black picture we step down to safer modes automatically: auto -> no-hw-decode -> no-dcomp -> software.
// (PCs with two graphics chips, e.g. NVIDIA + Intel, can decode video on one chip and fail to show it on the other.)
const GPU_MODES = ['auto', 'no-hw-decode', 'no-dcomp', 'software'];
let GPU_MODE = 'auto';
try { const c = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); if (GPU_MODES.includes(c.gpuMode)) GPU_MODE = c.gpuMode; } catch {}
if (process.argv.includes('--gpu=software')) GPU_MODE = 'software';
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('disable-direct-composition-video-overlays');
  app.commandLine.appendSwitch('disable-features', 'DirectCompositionVideoOverlays,DirectCompositionVideoSwapChain,UseMultiPlaneFormatForHardwareVideo');
  if (GPU_MODE === 'no-dcomp') app.commandLine.appendSwitch('disable-direct-composition');
}
if (GPU_MODE === 'no-hw-decode' || GPU_MODE === 'no-dcomp') app.commandLine.appendSwitch('disable-accelerated-video-decode');
if (GPU_MODE === 'software') app.disableHardwareAcceleration();
const DEFAULT_CONFIG = {
  profile: 'default',            // file name in profiles/ (default panel position + size)
  display: 'primary',            // 'primary' or a display index (0, 1, ...)
  opacity: 1.0,                  // 0.2 - 1.0
  theme: 'dark',                 // 'dark' or 'light': the settings window and the tray menu
  focusMode: true,               // video fills the panel, rest of the page hidden
  captions: null,                // subtitles: true = on, false = off, null = leave as the site shows them
  captionLang: null,             // { lang, translate } chosen with the ⚙ menu; re-applied on the next videos
  gpuMode: 'auto',               // 'auto' | 'no-hw-decode' | 'no-dcomp' | 'software' — changed automatically if the picture shows up black
  clickThrough: false,           // true = mouse clicks pass through the panel to the game
  url: '',
  volume: 0.5,
  muted: false,
  position: null,                // { x, y, w, h } as fractions of the screen; set by dragging (Edit layout). null = default (top-left)
  resume: null,                  // { url, t } — where playback was when the overlay closed
  recent: [],
  updates: { checkOnStartup: true, autoInstall: false }, // Updates page: tell me about new versions / install them without asking
  favorites: [],                 // pinned videos / playlists: { id, kind: 'video'|'playlist', title, url, added }
  hotkeys: {
    toggleVisible: 'Control+Alt+O',
    openLoader:    'Control+Alt+L',
    pasteUrl:      'Control+Alt+V',
    playPause:     'Control+Alt+P',
    seekBack:      'Control+Alt+Left',
    seekFwd:       'Control+Alt+Right',
    volUp:         'Control+Alt+Up',
    volDown:       'Control+Alt+Down',
    mute:          'Control+Alt+N',
    captions:      'Control+Alt+C',
    nextVideo:     'Control+Alt+PageDown',
    prevVideo:     'Control+Alt+PageUp',
    editLayout:    'Control+Alt+E',
    clickThrough:  'Control+Alt+T',
    focusMode:     'Control+Alt+F',
    opacityDown:   'Control+Alt+-',
    opacityUp:     'Control+Alt+=',
    snapshot:      'Control+Alt+S',
    quit:          'Control+Alt+Q'
  },
  controlApi: { enabled: false, port: 47811, token: '' } // off by default; turned on by openBrowserSetup() the first time the user sets up the browser button
};
function deepMerge(base, over) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over || {})) out[k] = (k in base) ? deepMerge(base[k], over[k]) : over[k];
  return out;
}
let config;
function loadConfig() {
  let user = {};
  try { if (fs.existsSync(CONFIG_FILE)) user = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); }
  catch (e) { log('config.json is invalid, using defaults:', String(e)); try { fs.copyFileSync(CONFIG_FILE, CONFIG_FILE + '.broken'); } catch {} }
  delete user.panels; // settings from the earlier two-panel version
  if (user.hotkeys) { delete user.hotkeys.selectLeft; delete user.hotkeys.selectRight; delete user.hotkeys.swapCorner; }
  config = deepMerge(structuredClone(DEFAULT_CONFIG), user); // a copy, so later changes can't overwrite the defaults
  // from the corner-based version: keep where the user had put the panel
  if (!config.position && user.geometryOverrides && user.corner && user.geometryOverrides[user.corner]) config.position = user.geometryOverrides[user.corner];
  delete config.corner; delete config.geometryOverrides;
  if (config.profile === 'diablo4') config.profile = 'default'; // renamed profile
  delete config.adBlock; delete config.reverseLists; // settings of features that were removed
  if (!config.controlApi.token) config.controlApi.token = crypto.randomBytes(12).toString('hex');
  saveConfig();
}
function saveConfig() {
  try { fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2)); } catch (e) { log('saveConfig failed', String(e)); }
}
let saveTimer = null;
function saveConfigSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveConfig, 1500); }
function loadProfile(name) {
  const f = path.join(RES, 'profiles', `${name}.json`);
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); }
  catch (e) { log('profile not found', f); return { name, panels: { left: { x: 0, y: 0.69, w: 0.258, h: 0.31 }, right: { x: 0.742, y: 0.69, w: 0.258, h: 0.31 } } }; }
}

// ---------- geometry ----------
function targetDisplay() {
  const all = screen.getAllDisplays();
  if (typeof config.display === 'number' && all[config.display]) return all[config.display];
  return screen.getPrimaryDisplay();
}
const DEFAULT_PANEL = { x: 0, y: 0, w: 0.258, h: 0.31 }; // top-left corner
function panelFrac() {
  const p = config.position;
  if (p && [p.x, p.y, p.w, p.h].every(Number.isFinite)) return p;
  const prof = loadProfile(config.profile);
  return prof.panel || DEFAULT_PANEL;
}
function panelBounds() {
  const d = targetDisplay().bounds; // full screen bounds (game covers the taskbar)
  const f = panelFrac();
  return { x: Math.round(d.x + f.x * d.width), y: Math.round(d.y + f.y * d.height),
           width: Math.max(160, Math.round(f.w * d.width)), height: Math.max(90, Math.round(f.h * d.height)) };
}
// Windows at 125%/150% scaling can round a window a few pixels larger than asked. Measure and correct once.
function fitBounds(win, exp) {
  win.setBounds(exp);
  const b = win.getBounds();
  if (b.width !== exp.width || b.height !== exp.height || b.x !== exp.x || b.y !== exp.y) {
    win.setBounds({ x: exp.x - (b.x - exp.x), y: exp.y - (b.y - exp.y), width: exp.width - (b.width - exp.width), height: exp.height - (b.height - exp.height) });
    log('bounds corrected', { asked: exp, got: b, now: win.getBounds() });
  }
}
function clampToDisplay(b, d) {
  const x = Math.min(Math.max(b.x, d.x), d.x + d.width - b.width);
  const y = Math.min(Math.max(b.y, d.y), d.y + d.height - b.height);
  return { x, y, width: b.width, height: b.height };
}
// How close to a screen edge counts as "near" it when the panel is released in edit mode, for deciding
// whether to snap fully into that corner (see snapToCorner below).
const EDGE_SNAP_PX = 40;
// If the panel was dropped within EDGE_SNAP_PX of a corner (near both a horizontal and a vertical edge),
// snap it fully into that corner; otherwise leave it exactly where the user put it. Returns null when no
// corner is close enough to snap to.
function snapToCorner(b, d) {
  const nearLeft = b.x - d.x <= EDGE_SNAP_PX;
  const nearRight = (d.x + d.width) - (b.x + b.width) <= EDGE_SNAP_PX;
  const nearTop = b.y - d.y <= EDGE_SNAP_PX;
  const nearBottom = (d.y + d.height) - (b.y + b.height) <= EDGE_SNAP_PX;
  if (!(nearLeft || nearRight) || !(nearTop || nearBottom)) return null;
  return { x: nearLeft ? d.x : d.x + d.width - b.width, y: nearTop ? d.y : d.y + d.height - b.height, width: b.width, height: b.height };
}

// ---------- state ----------
const P = { win: null, guest: null, pendingUrl: '', hovered: false, forceHoverUntil: 0, audioFor: null, startAt: 0 };
let visible = true, editMode = false, tray = null, loaderWin = null, quitWithoutSaving = false, quitting = false;
let pillDragOrigin = null; // { bounds, start, moved, timer } while a press-and-hold on a pill button is in progress; see pillDrag()
let focusSavedBounds = null; // panel size/position from just before Ctrl+Alt+F expanded it to search; restored on the next press
const panelAlive = () => !!(P.win && !P.win.isDestroyed());
const guestAlive = () => !!(P.guest && !P.guest.isDestroyed());
// Browser-style Back for the page in the panel. The blank start page doesn't count as something to go back to.
function canGoBack() {
  if (!guestAlive()) return false;
  try {
    const history = P.guest.navigationHistory, at = history.getActiveIndex();
    return at > 0 && history.getEntryAtIndex(at - 1).url !== 'about:blank';
  } catch { return false; }
}
function goBack() { if (canGoBack()) P.guest.navigationHistory.goBack(); }
const PARTITION = 'persist:overlay';

function normalizeUrl(raw) {
  let u = String(raw || '').trim().replace(/^"|"$/g, '');
  if (!u) return '';
  if (/^[a-zA-Z]:[\\/]/.test(u) || u.startsWith('\\\\') || (u.startsWith('/') && fs.existsSync(u))) return pathToFileURL(u).href;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
  try {
    const url = new URL(u);
    const host = url.hostname.replace(/^www\.|^m\./, '');
    let id = null;
    if (host === 'youtu.be') id = url.pathname.slice(1);
    else if (host === 'youtube.com' && /^\/(shorts|embed|live)\//.test(url.pathname)) id = url.pathname.split('/')[2];
    if (id) {
      const out = new URL('https://www.youtube.com/watch');
      out.searchParams.set('v', id);
      for (const k of ['list', 'index', 't']) if (url.searchParams.get(k)) out.searchParams.set(k, url.searchParams.get(k));
      return out.href;
    }
    if (host === 'youtube.com' || host === 'music.youtube.com') { url.hostname = 'www.youtube.com'; return url.href; }
    return url.href;
  } catch { return u; }
}
const isYouTube = u => { try { return /(^|\.)youtube\.com$/.test(new URL(u).hostname); } catch { return false; } };
function focusSelectorFor(url) { return isYouTube(url) ? '#movie_player' : ''; }
// Put a start time into the link. YouTube handles &t= itself (also after an ad); other sites get seeked once the video appears.
function withStartTime(url, seconds) {
  const t = Math.max(0, Math.floor(Number(seconds) || 0));
  if (!t) return { url, startAt: 0 };
  if (isYouTube(url)) { const x = new URL(url); x.searchParams.set('t', t + 's'); return { url: x.href, startAt: 0 }; }
  return { url, startAt: t };
}

// ---------- window ----------
function createPanel() {
  const b = panelBounds();
  const win = new BrowserWindow({
    ...b, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    alwaysOnTop: true, skipTaskbar: true, focusable: false, show: false, hasShadow: false, backgroundColor: '#000000',
    title: 'Video Overlay', icon: path.join(RES, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), webviewTag: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.on('will-navigate', (e) => e.preventDefault()); // this window only ever shows the overlay's own page
  win.on('app-command', (_e, command) => { if (command === 'browser-backward') goBack(); }); // the mouse's Back button
  fitBounds(win, b);
  if (config.opacity < 1) win.setOpacity(config.opacity);
  if (config.clickThrough) win.setIgnoreMouseEvents(true, { forward: true });
  P.win = win; P.pendingUrl = config.url;
  // continue where playback stopped last time (same link only)
  if (config.resume && config.resume.url === config.url && config.resume.t > 5) {
    const r = withStartTime(config.url, config.resume.t);
    P.pendingUrl = r.url; P.startAt = r.startAt;
    log('resuming at', config.resume.t + 's');
  }
  config.resume = null;

  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload; prefs.nodeIntegration = false; prefs.contextIsolation = true; prefs.sandbox = true;
    if (params.partition !== PARTITION) e.preventDefault();
  });
  win.webContents.on('did-attach-webview', (e, guest) => {
    P.guest = guest;
    log('video view attached');
    guest.setBackgroundThrottling(false);
    guest.setWindowOpenHandler(() => ({ action: 'deny' })); // no popups over the game
    guest.on('did-finish-load', () => { log('loaded', guest.getURL()); P.audioFor = null; screenChecks = 0; blackStrikes = 0; applyFocus(); ensureAudio(); });
    guest.on('did-navigate-in-page', () => { P.audioFor = null; saveCurrentUrl(); });
    guest.on('did-fail-load', (_e, code, desc, url, isMain) => {
      if (isMain && code !== -3 && !(code === -2 && url.startsWith('file:'))) { log('load failed', code, desc, url); send('status', `Could not load: ${desc}`); }
    });
    guest.on('render-process-gone', (_e, d) => { log('video page crashed', d); send('status', 'Video page crashed — reloading'); setTimeout(() => { if (!guest.isDestroyed()) guest.reload(); }, 1500); });
    // freeze watchdogs: a page that stops responding, or a link that never finishes loading, gets reloaded
    guest.on('unresponsive', () => {
      log('video page not responding'); P.frozenAt = Date.now();
      setTimeout(() => {
        if (P.frozenAt && P.guest === guest && !guest.isDestroyed()) {
          log('video page still frozen after 8 s — restarting it'); send('status', 'Video page froze — restarting it');
          try { guest.forcefullyCrashRenderer(); } catch {}
          setTimeout(() => { if (!guest.isDestroyed()) guest.reload(); }, 600);
        }
      }, 8000);
    });
    guest.on('responsive', () => { if (P.frozenAt) log('video page responding again'); P.frozenAt = 0; });
    guest.on('did-start-loading', () => {
      clearTimeout(P.loadTimer);
      P.loadTimer = setTimeout(() => {
        if (P.guest === guest && !guest.isDestroyed() && guest.isLoading()) { log('page still loading after 30 s — reloading'); guest.reload(); }
      }, 30000);
    });
    guest.on('did-stop-loading', () => clearTimeout(P.loadTimer));
    guest.on('console-message', (_e, level, msg) => {
      const m = String(msg ?? _e.message ?? '');
      if (level >= 3 && !/Blocked script execution in 'about:blank'|ERR_BLOCKED_BY_CLIENT|Permissions-Policy/.test(String(msg))) log('page error:', String(msg).slice(0, 300));
    });
    if (P.pendingUrl) loadUrl(P.pendingUrl, { startAt: P.startAt });
  });
  win.webContents.on('console-message', (_e, level, msg, line, src) => { if (level >= 2) log('panel ' + (level >= 3 ? 'error' : 'warning') + ':', String(msg).slice(0, 300), src ? `(${String(src).split('/').pop()}:${line})` : ''); });
  win.webContents.on('render-process-gone', (_e, d) => { log('panel crashed — reloading it', d); setTimeout(() => { if (!win.isDestroyed()) win.reload(); }, 1000); });
  win.webContents.on('unresponsive', () => { log('panel not responding'); setTimeout(() => { if (!win.isDestroyed() && win.webContents.isCrashed && !win.webContents.isCrashed()) { log('panel still frozen — reloading it'); win.reload(); } }, 8000); });
  // Edit-mode dragging is native OS window movement (win.setMovable), which Electron doesn't clamp on its
  // own — unlike the pill's own poll-based drag (see pillDrag()), which already clamps every tick. 'moved'
  // fires whenever the window's position changes, including repeatedly during a native drag, so re-clamp
  // onto the target display live whenever the user is actually dragging it (editMode), so the panel can
  // never end up off-screen. The reentrancy guard stops our own corrective setBounds() call from
  // re-triggering this same handler.
  let clampingMove = false;
  win.on('moved', () => {
    if (!editMode || clampingMove || win.isDestroyed()) return;
    const b = win.getBounds(), clamped = clampToDisplay(b, targetDisplay().bounds);
    if (clamped.x === b.x && clamped.y === b.y) return;
    clampingMove = true;
    win.setBounds(clamped);
    clampingMove = false;
  });
  // The panel can't be closed by accident (e.g. Alt+F4 while it had focus after editing). Hide = Ctrl+Alt+O, quit = Ctrl+Alt+Q.
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    log('blocked closing the panel (e.g. Alt+F4) — use Ctrl+Alt+O to hide it or Ctrl+Alt+Q to quit');
    send('status', 'To hide: Ctrl+Alt+O · To quit: Ctrl+Alt+Q');
  });
  // If it disappears anyway, build it again and continue the video where it was.
  win.on('closed', () => {
    if (P.win === win) { P.win = null; P.guest = null; }
    if (quitting) return;
    log('panel window disappeared — recreating it');
    setTimeout(() => {
      if (quitting || panelAlive()) return;
      if (lastPos && lastPos.url === config.url) config.resume = lastPos;
      P.hovered = false; P.audioFor = null; P.startAt = 0;
      createPanel(); registerHotkeys(); log('panel recreated');
    }, 800);
  });
  win.loadFile(path.join(__dirname, 'panel.html'));
  win.once('ready-to-show', () => { win.showInactive(); applyHidden(!visible); sendUi(); });
}

function send(ch, data) { if (panelAlive() && !P.win.webContents.isDestroyed()) P.win.webContents.send(ch, data); }
function sendUi() {
  send('ui', { opacity: config.opacity, editMode, clickThrough: config.clickThrough, url: config.url, focusMode: config.focusMode, hotkeys: config.hotkeys, pillMode: !visible });
}

// Remember where a playlist has got to (YouTube changes the URL without reloading when the next video starts).
function saveCurrentUrl() {
  const u = P.guest && !P.guest.isDestroyed() ? P.guest.getURL() : '';
  if (u) trackPlaylistPosition(u);
  if (u && u !== 'about:blank' && u !== config.url) {
    try { const x = new URL(u); x.searchParams.delete('t'); config.url = x.href; } catch { config.url = u; }
    saveConfigSoon();
  }
}

function loadUrl(raw, { startAt = 0 } = {}) {
  const url = normalizeUrl(raw);
  if (url && !/^(https?|file):/i.test(url)) { // no javascript:, data:, ftp: or browser-internal pages
    log('refused a link with an unsupported scheme', url.split(':')[0]);
    send('status', 'Only web (http/https) and local file links can be opened');
    return;
  }
  config.url = url;
  if (isYouTube(url)) { try { const x = new URL(url); if (x.searchParams.has('t')) { x.searchParams.delete('t'); config.url = x.href; } } catch {} }
  if (url) config.recent = [url, ...config.recent.filter(x => x !== url)].slice(0, 15);
  saveConfig();
  P.startAt = startAt;
  if (!P.guest) { P.pendingUrl = url; return; }
  log('open', url || '(empty)', startAt ? `at ${startAt}s` : '');
  P.guest.loadURL(url || 'about:blank').catch(e => { if (!/ERR_FAILED \(-2\).*file:|ERR_ABORTED/.test(String(e))) log('loadURL error', String(e)); });
  if (url && !visible) setVisible(true);
  sendUi();
}

// ---------- favourites ----------
function ytIds(u) {
  try { const x = new URL(u); return { v: x.searchParams.get('v'), list: x.searchParams.get('list') }; } catch { return { v: null, list: null }; }
}
function cleanUrl(u, keepList) {
  try {
    const x = new URL(u);
    if (isYouTube(u)) {
      const out = new URL('https://www.youtube.com/watch');
      if (x.searchParams.get('v')) out.searchParams.set('v', x.searchParams.get('v'));
      if (keepList && x.searchParams.get('list')) out.searchParams.set('list', x.searchParams.get('list'));
      return out.href;
    }
    x.hash = ''; return x.href;
  } catch { return u; }
}
const favId = (kind, url) => { const { v, list } = ytIds(url); return kind === 'playlist' ? 'pl:' + list : (v ? 'v:' + v : 'u:' + cleanUrl(url)); };
async function currentInfo() {
  const url = P.guest && !P.guest.isDestroyed() ? P.guest.getURL() : '';
  if (!url || url === 'about:blank') return null;
  let titles = { title: '', list: '' };
  try {
    titles = await withTimeout(P.guest.executeJavaScript(`(() => {
      const t = (document.querySelector('#movie_player .ytp-title-link') || {}).textContent || document.title || '';
      const l = document.querySelector('ytd-playlist-panel-renderer #header-description h3, ytd-playlist-panel-renderer .title');
      return { title: t.replace(/^\\(\\d+\\)\\s*/, '').replace(/ - YouTube$/, '').trim(), list: l ? l.textContent.trim() : '' };
    })()`), 2000);
  } catch {}
  const { list } = ytIds(url);
  let fallback = cleanUrl(url);
  if (url.startsWith('file:')) { try { fallback = decodeURIComponent(new URL(url).pathname.split('/').pop()); } catch {} }
  return { url, title: (titles.title && !/^file:/.test(titles.title) ? titles.title : '') || fallback, listTitle: titles.list || (list ? 'Playlist' : ''), hasList: !!list };
}
async function favState() {
  const cur = await currentInfo();
  const vId = cur ? favId('video', cur.url) : null, plId = cur && cur.hasList ? favId('playlist', cur.url) : null;
  return { favorites: config.favorites, current: cur ? { title: cur.title, listTitle: cur.listTitle, hasList: cur.hasList,
           videoPinned: config.favorites.some(f => f.id === vId), playlistPinned: !!plId && config.favorites.some(f => f.id === plId) } : null };
}
async function pinCurrent(kind) {
  const cur = await currentInfo(); if (!cur) return { ok: false, reason: 'nothing playing' };
  if (kind === 'playlist' && !cur.hasList) return { ok: false, reason: 'not a playlist' };
  const id = favId(kind, cur.url);
  if (config.favorites.some(f => f.id === id)) { config.favorites = config.favorites.filter(f => f.id !== id); saveConfig(); log('favourites: unpinned', id); return { ok: true, pinned: false }; }
  const fav = { id, kind, title: kind === 'playlist' ? (cur.listTitle && cur.listTitle !== 'Playlist' ? cur.listTitle : 'Playlist — ' + cur.title) : cur.title,
                url: cleanUrl(cur.url, kind === 'playlist'), added: new Date().toISOString() };
  config.favorites = [fav, ...config.favorites]; saveConfig(); log('favourites: pinned', fav);
  return { ok: true, pinned: true, fav };
}
function removeFavorite(id) { config.favorites = config.favorites.filter(f => f.id !== id); saveConfig(); return { ok: true }; }
function playFavorite(id) {
  const f = config.favorites.find(x => x.id === id); if (!f) return { ok: false };
  loadUrl(f.url); log('favourites: play', f.title); return { ok: true };
}
// a pinned playlist remembers which video you were on, so it reopens there
function trackPlaylistPosition(url) {
  const { list } = ytIds(url); if (!list) return;
  const f = config.favorites.find(x => x.id === 'pl:' + list);
  const now = cleanUrl(url, true);
  if (f && f.url !== now) { f.url = now; saveConfigSoon(); }
}

// ---------- captions ----------
async function captions(want = null) {
  if (!P.guest || P.guest.isDestroyed()) return { available: false, on: false };
  try { return await withTimeout(P.guest.executeJavaScript(inject.captionsScript(want)), 2000); } catch { return { available: false, on: false }; }
}
async function captionTracks() {
  if (!P.guest || P.guest.isDestroyed()) return { tracks: [], translations: [], current: null };
  try { return await withTimeout(P.guest.executeJavaScript(inject.captionTracksScript), 2500); } catch { return { tracks: [], translations: [], current: null }; }
}
async function setCaptionLang(sel) {
  if (!P.guest || P.guest.isDestroyed()) return { ok: false };
  let r = { ok: false };
  try { r = await withTimeout(P.guest.executeJavaScript(inject.setCaptionTrackScript(sel)), 2500); } catch (e) { r = { ok: false, reason: String(e) }; }
  if (r.ok) { config.captions = true; config.captionLang = { lang: sel.lang || (r.current && r.current.lang), auto: !!sel.auto, translate: sel.translate || null }; saveConfig(); }
  log('caption language', sel, r);
  send('captions', { on: !!r.ok || config.captions === true });
  return r;
}
// re-apply the chosen language when a new video starts (YouTube picks its own default per video)
async function enforceCaptionLang() {
  if (config.captions !== true || !config.captionLang) return;
  const t = await captionTracks();
  if (!t.tracks.length) return;
  const want = config.captionLang, cur = t.current;
  if (cur && cur.lang === want.lang && (cur.translate || null) === (want.translate || null) && (want.translate || !!cur.auto === !!want.auto)) return;
  if (!want.translate && !t.tracks.some(x => x.lang === want.lang)) return; // this video doesn't have it
  await setCaptionLang(want);
}

async function toggleCaptions() {
  const now = await captions(null);
  const want = !(config.captions === null ? now.on : config.captions);
  config.captions = want; saveConfig();
  const st = await captions(want);
  log('captions', want ? 'on' : 'off', st);
  send('captions', { ...st, on: want });
  return st;
}

async function applyFocus() {
  if (!P.guest || P.guest.isDestroyed()) return null;
  const url = P.guest.getURL();
  if (!url || url === 'about:blank') return null;
  try {
    if (config.focusMode) return await withTimeout(P.guest.executeJavaScript(inject.focusScript(focusSelectorFor(url)), false));
    return await withTimeout(P.guest.executeJavaScript(inject.unfocusScript, false));
  } catch (e) { return null; }
}
// Apply the saved volume/mute (and a pending start time) once per loaded video — videos often appear after the page loads.
async function ensureAudio() {
  if (!P.guest || P.guest.isDestroyed()) return;
  const url = P.guest.getURL(); if (!url || url === 'about:blank' || P.audioFor === url) return;
  const st = await control('state', null, true);
  if (!st.hasVideo) return;
  await control('setVolume', config.volume, true);
  await control('setMuted', config.muted, true);
  if (P.startAt > 0) { await control('seekAbs', P.startAt, true); P.startAt = 0; }
  P.audioFor = url;
}

// Never wait forever on a page (a page that is busy loading may not answer).
const withTimeout = (p, ms = 2000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
// Find the frame (main page or embedded iframe) that holds the main video, then run a command there.
async function control(action, arg, internal = false) {
  if (!P.guest || P.guest.isDestroyed()) return { hasVideo: false };
  let frames = [];
  try { frames = P.guest.mainFrame.framesInSubtree; } catch { frames = [P.guest.mainFrame]; }
  let best = null, bestArea = -1;
  for (const f of frames) {
    try { const a = await withTimeout(f.executeJavaScript(inject.probeScript), 1000); if (a > bestArea) { bestArea = a; best = f; } } catch {}
  }
  if (!best || bestArea < 0) return { hasVideo: false };
  try {
    const st = await withTimeout(best.executeJavaScript(inject.controlScript(action, arg)));
    if (!internal && st && st.hasVideo && ['volume', 'setVolume', 'mute', 'setMuted'].includes(action)) {
      config.volume = st.volume; config.muted = st.muted; saveConfigSoon();
    }
    return st;
  } catch (e) { return { hasVideo: false, error: String(e) }; }
}

// Hiding shrinks the panel window down to a small two-part pill (shown at the panel's own top-left corner):
// left half arms-then-unhides (two taps, so a stray click can't pop the overlay back up mid-game), right half
// is play/pause. The video keeps playing — nothing is paused or resumed on hide/show anymore. Only the pill
// itself is interactive; everywhere else on screen is simply not covered by the (now tiny) window, so clicks
// reach the game with no click-through bookkeeping needed.
const PILL_W = 74, PILL_H = 40;
function pillBounds() {
  const d = targetDisplay().bounds;
  const from = P.visibleBounds || panelBounds();
  const x = Math.min(Math.max(from.x, d.x), d.x + d.width - PILL_W);
  const y = Math.min(Math.max(from.y, d.y), d.y + d.height - PILL_H);
  return { x, y, width: PILL_W, height: PILL_H };
}
// Press-and-hold drag for the pill's own buttons. panel.js only tells us when the press starts and ends —
// it can't reliably track pointermove itself once the cursor leaves this tiny window — so we poll the real
// OS cursor position here and move the window to follow it. If the cursor never strays more than
// PILL_TAP_SLOP px from where the press started, it's a tap rather than a drag; the 'end' result tells the
// renderer which it was, so it knows whether to run the tapped button's action.
const PILL_TAP_SLOP = 4;
function pillDrag({ phase }) {
  if (phase === 'start') {
    if (!panelAlive()) return { tap: false };
    if (pillDragOrigin) clearInterval(pillDragOrigin.timer); // a stray second 'start' shouldn't leak the old timer
    pillDragOrigin = { bounds: P.win.getBounds(), start: screen.getCursorScreenPoint(), moved: false, timer: null };
    pillDragOrigin.timer = setInterval(() => {
      if (!pillDragOrigin) return;
      if (!panelAlive()) { clearInterval(pillDragOrigin.timer); pillDragOrigin = null; return; }
      const pt = screen.getCursorScreenPoint();
      const dx = pt.x - pillDragOrigin.start.x, dy = pt.y - pillDragOrigin.start.y;
      if (!pillDragOrigin.moved && Math.hypot(dx, dy) > PILL_TAP_SLOP) pillDragOrigin.moved = true;
      if (pillDragOrigin.moved) {
        const b = pillDragOrigin.bounds, d = targetDisplay().bounds;
        const x = Math.min(Math.max(b.x + dx, d.x), d.x + d.width - b.width);
        const y = Math.min(Math.max(b.y + dy, d.y), d.y + d.height - b.height);
        // Re-assert the pill's original width/height on every tick (not just setPosition) — this machine's
        // display scaling rounds window bounds by a pixel or so on nearly every geometry call (see
        // fitBounds()'s own "bounds corrected" logging), and always setting size from the one fixed original
        // (never from whatever size the window currently reports) stops that rounding noise from compounding
        // into visible growth over the course of a drag.
        const fx = Math.round(x), fy = Math.round(y);
        P.win.setBounds({ x: fx, y: fy, width: b.width, height: b.height });
        // Once the window is clamped against a display edge it can't follow the cursor any further, so the
        // cursor (still moving) quickly ends up outside the window we just placed -- exactly the risk the
        // comment above pillButton() in panel.js already calls out: this window never takes real OS mouse
        // capture, so once the cursor leaves it, panel.js's own pointerup/pointercancel never arrives and the
        // drag used to stay "stuck" (cursor visually glued to the button) until an unrelated click happened
        // to reset it. The cursor's screen position always exactly equals the unclamped target (dx/dy come
        // from it), so it landing outside [fx, fx+b.width] x [fy, fy+b.height] here can only happen once
        // clamping has actually altered the position -- never during an ordinary, unclamped drag -- so this
        // can't cut a real drag short.
        if (pt.x < fx || pt.x > fx + b.width || pt.y < fy || pt.y > fy + b.height) {
          clearInterval(pillDragOrigin.timer);
          pillDragOrigin = null;
          send('pillDragEnded'); // panel.js never saw its own pointerup/pointercancel -- tell it the drag is over
        }
      }
    }, 16);
    return null;
  }
  // 'end' and 'cancel' both stop tracking; panel.js only acts on the tap result for a real 'end'.
  if (!pillDragOrigin) return { tap: false };
  clearInterval(pillDragOrigin.timer);
  const tap = !pillDragOrigin.moved;
  pillDragOrigin = null;
  return { tap };
}
function applyHidden(h) {
  if (!panelAlive()) return;
  if (h) {
    P.visibleBounds = P.win.getBounds();
    fitBounds(P.win, pillBounds());
    P.win.setMovable(true);
    P.win.setIgnoreMouseEvents(false);
    P.hovered = false;
    send('hover', false);
  } else {
    // Restore at the pill's CURRENT position (it may have been dragged while hidden) rather than
    // wherever the panel was before hiding - that dragged spot is now the overlay's anchor. Width and
    // height are unchanged; only the top-left corner moves, clamped to stay fully on screen the same way
    // pillBounds()/pillDrag() clamp the pill itself.
    const size = P.visibleBounds || panelBounds();
    const pillNow = P.win.getBounds(); // window is still pill-sized/positioned at this point
    const d = targetDisplay().bounds;
    const x = Math.min(Math.max(pillNow.x, d.x), d.x + d.width - size.width);
    const y = Math.min(Math.max(pillNow.y, d.y), d.y + d.height - size.height);
    const target = { x, y, width: size.width, height: size.height };
    if (!P.win.isVisible()) P.win.showInactive();
    fitBounds(P.win, target);
    P.visibleBounds = target; // so a later hide/show with no further drag restores to the same spot
    P.win.setOpacity(config.opacity);
    P.win.setMovable(editMode);
    P.win.setIgnoreMouseEvents(config.clickThrough && !editMode, { forward: true });
    // Show the bar right away: the cursor is usually already over the restored panel (e.g. right after
    // clicking the pill's unhide button). A single point-in-time cursor check here is unreliable on real
    // Windows (the window's reported bounds can lag a frame behind the resize, and OS cursor queries can
    // briefly race a just-resized window), so instead force the bar on for a short window and let the
    // normal polling below reconcile it against the real cursor position once that settles.
    P.hovered = true;
    P.forceHoverUntil = Date.now() + 1200;
    send('hover', true);
  }
}
async function setVisible(v) {
  if (v === visible) { if (v) applyHidden(false); return; }
  visible = v;
  applyHidden(!v);
  sendUi();
  log('visible =', v);
  updateTray();
}
function setClickThrough(v) {
  config.clickThrough = v; saveConfig();
  if (panelAlive() && visible) P.win.setIgnoreMouseEvents(v && !editMode, { forward: true });
  sendUi(); updateTray(); log('clickThrough =', v);
}
function setEditMode(v) {
  editMode = v;
  const w = panelAlive() ? P.win : null;
  // While hidden (the pill), the window is deliberately always movable and never click-through or resizable —
  // edit mode has no business touching it. Just remember the flag; applyHidden() already re-applies it
  // correctly (movable/ignoreMouseEvents) the next time the overlay is shown.
  if (w && visible) {
    w.setFocusable(v); w.setMovable(v); w.setResizable(v);
    if (!v) { try { w.blur(); } catch {} } // hand keyboard focus back (so Alt+F4 etc. go to the game, not the panel)
    w.setIgnoreMouseEvents(!v && config.clickThrough, { forward: true });
    if (!v) { // save where the panel was dragged to, as fractions of the screen
      const d = targetDisplay().bounds;
      let b = w.getBounds();
      const corner = snapToCorner(b, d); // dropped near a corner -> snap fully into it; otherwise leave as-is
      if (corner) { fitBounds(w, corner); b = w.getBounds(); }
      config.position = { x: (b.x - d.x) / d.width, y: (b.y - d.y) / d.height, w: b.width / d.width, h: b.height / d.height };
      saveConfig();
    }
  }
  sendUi(); updateTray(); log('editMode =', v);
}
function resetLayout() {
  config.position = null; saveConfig();
  if (panelAlive()) fitBounds(P.win, panelBounds());
}
function setOpacity(o) {
  config.opacity = Math.min(1, Math.max(0.2, Math.round(o * 100) / 100)); saveConfigSoon();
  if (panelAlive() && visible) P.win.setOpacity(config.opacity); // while hidden, just remember it
  sendUi();
  if (loaderWin && !loaderWin.isDestroyed()) loaderWin.webContents.send('refresh');
}
async function clipboardVideoUrl() {
  let t = '';
  try { const r = await clipboard.readText(); t = typeof r === 'string' ? r.trim() : ''; } catch (e) { log('clipboard read failed', String(e)); }
  if (/^https?:\/\/\S+$/i.test(t) || /^[a-zA-Z]:\\.+\.(mp4|webm|mkv|mov|m4v)$/i.test(t)) return t;
  return '';
}
async function pasteUrl() {
  const u = await clipboardVideoUrl();
  if (!u) { send('status', 'Clipboard has no link — copy a YouTube/video link first'); setVisible(true); return; }
  loadUrl(u);
}
// YouTube playlist next/previous (uses the YouTube player's own buttons)
async function playlistStep(dir) {
  if (!P.guest || !isYouTube(P.guest.getURL())) return;
  const sel = dir > 0 ? '.ytp-next-button' : '.ytp-prev-button';
  try { await P.guest.executeJavaScript(`(()=>{const b=document.querySelector('${sel}'); if(b){b.click(); return true;} if(${dir} < 0){history.back(); return true;} return false;})()`); } catch {}
}

function openLoader(section) {
  if (loaderWin && !loaderWin.isDestroyed()) { loaderWin.show(); loaderWin.focus(); loaderWin.webContents.send('refresh'); if (section) loaderWin.webContents.send('section', section); return; }
  loaderWin = new BrowserWindow({
    width: 860, height: 600, useContentSize: true, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, alwaysOnTop: true,
    title: 'Overlay Video Player', icon: path.join(RES, 'assets', 'icon.png'), autoHideMenuBar: true, backgroundColor: config.theme === 'light' ? '#f4f4f7' : '#1c1c20',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  loaderWin.setAlwaysOnTop(true, 'screen-saver');
  loaderWin.webContents.on('will-navigate', (e) => e.preventDefault()); // this window only ever shows the overlay's own page
  loaderWin.loadFile(path.join(__dirname, 'loader.html'), section ? { hash: section } : undefined);
  loaderWin.on('closed', () => { loaderWin = null; });
}
// Constant-time comparison, so the response time doesn't reveal how much of a guessed key was right.
const sameToken = (given) => {
  const a = Buffer.from(String(given ?? '')), b = Buffer.from(String(config.controlApi.token));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
// The setup address carries no key, so the key never lands in the browser's history or address bar. The setup page is
// still safe to serve without it: only requests addressed to localhost are answered, and another website cannot read the reply.
const setupUrl = () => `http://127.0.0.1:${config.controlApi.port}/setup`;
// A new key makes every existing browser button stop working, e.g. after a button was shared or leaked by mistake.
function newControlKey() { config.controlApi.token = crypto.randomBytes(12).toString('hex'); saveConfig(); log('control key replaced'); }
async function resetBrowserButtonKey() {
  const r = await dialog.showMessageBox({ type: 'question', buttons: ['Make a new key', 'Cancel'], defaultId: 1, cancelId: 1, title: 'New browser button key',
    message: 'Make a new key for the browser button?', detail: 'The old button stops working. You then add the new button to your bookmarks bar, and can delete the old one.' });
  if (r.response !== 0) return;
  newControlKey();
  openBrowserSetup();
}
function openBrowserSetup() {
  // The control server is off by default (reduces always-on local-listening-socket surface for users who
  // never use this feature). Turn it on the first time the user actually asks to set up the browser button.
  if (!config.controlApi.enabled) { config.controlApi.enabled = true; saveConfig(); if (!apiServer) startApi(); }
  shell.openExternal(setupUrl());
}

// The browser button ("bookmarklet"): grabs the page link + current time of the biggest video, pauses it,
// and hands it to the overlay through a small popup to the local control server.
function bookmarkletCode() {
  // The key goes in a form POST into the small popup, not in the popup's address, so it is never visible there or kept in history.
  const send = `http://127.0.0.1:${config.controlApi.port}/send`;
  return `javascript:(()=>{const v=[...document.querySelectorAll('video')].sort((a,b)=>b.offsetWidth*b.offsetHeight-a.offsetWidth*a.offsetHeight)[0];`
    + `const t=v&&isFinite(v.currentTime)?Math.floor(v.currentTime):0;if(v)v.pause();`
    + `const w=window.open('','ovlsend','width=420,height=170');if(!w)return;`
    + `const f=document.createElement('form');f.method='POST';f.action=${JSON.stringify(send)};f.target='ovlsend';`
    + `for(const [k,x] of [['token',${JSON.stringify(config.controlApi.token)}],['t',t],['url',location.href]]){const i=document.createElement('input');i.type='hidden';i.name=k;i.value=x;f.appendChild(i);}`
    + `document.body.appendChild(f);f.submit();f.remove();})()`;
}


// ---------- hotkeys (work while the game has focus) ----------
const hotkeyActions = {
  toggleVisible: () => setVisible(!visible),
  openLoader: () => openLoader(),
  pasteUrl: () => pasteUrl(),
  playPause: () => control('toggle'),
  seekBack: () => control('seek', -10),
  seekFwd: () => control('seek', 10),
  volUp: () => control('volume', 0.1),
  volDown: () => control('volume', -0.1),
  mute: () => control('mute'),
  captions: () => toggleCaptions(),
  nextVideo: () => playlistStep(1),
  prevVideo: () => playlistStep(-1),
  editLayout: () => setEditMode(!editMode),
  clickThrough: () => setClickThrough(!config.clickThrough),
  focusMode: () => {
    config.focusMode = !config.focusMode; saveConfig();
    if (panelAlive() && visible) {
      if (!config.focusMode) {
        // Leaving video-only mode to browse/search: remember the current size/position, then grow the
        // panel to a quarter of the screen (centered) so there's room to read the full page.
        focusSavedBounds = P.win.getBounds();
        const d = targetDisplay().bounds;
        fitBounds(P.win, { x: Math.round(d.x + d.width * 0.25), y: Math.round(d.y + d.height * 0.25),
                            width: Math.round(d.width * 0.5), height: Math.round(d.height * 0.5) });
        // The panel is normally non-focusable so it never steals keyboard input from the game. Full-page/
        // search mode needs real OS keyboard focus (e.g. to type in a search box), so grant it here.
        P.win.setFocusable(true);
        P.win.focus();
      } else if (focusSavedBounds) {
        // Back to video-only: restore the size/position it had before it was expanded for searching.
        fitBounds(P.win, focusSavedBounds);
        focusSavedBounds = null;
      }
      if (config.focusMode && !editMode) {
        // Back to video-only (and not mid-edit, which also needs focusable): hand keyboard focus back
        // to the game.
        try { P.win.blur(); } catch {}
        P.win.setFocusable(false);
      }
    }
    applyFocus(); sendUi(); updateTray();
  },
  opacityDown: () => setOpacity(config.opacity - 0.01), // 1% per press
  opacityUp: () => setOpacity(config.opacity + 0.01),
  snapshot: () => snapshot('hotkey'),
  quit: () => app.quit()
};
const hotkeyStatus = {};
function registerHotkeys() {
  globalShortcut.unregisterAll();
  for (const [name, accel] of Object.entries(config.hotkeys)) {
    if (!accel || !hotkeyActions[name]) continue;
    let ok = false;
    try { ok = globalShortcut.register(accel, () => { log('hotkey', name); hotkeyActions[name](); }); } catch (e) { log('bad hotkey', accel, String(e)); }
    hotkeyStatus[name] = ok;
    if (!ok) log(`hotkey ${accel} (${name}) could not be registered — another program may be using it. Change it in the Load window (Ctrl+Alt+L → Hotkeys).`);
  }
}

// ---------- hotkey customisation ----------
const MODS = ['Control', 'Alt', 'Shift', 'Super'];
const HOTKEY_NAMES = { toggleVisible: 'Show / hide overlay', openLoader: 'Open the Load window', pasteUrl: 'Play the link on the clipboard',
  playPause: 'Play / pause', seekBack: 'Back 10 s', seekFwd: 'Forward 10 s', volUp: 'Volume up', volDown: 'Volume down', mute: 'Mute',
  captions: 'Subtitles on/off', nextVideo: 'Next video in playlist', prevVideo: 'Previous video in playlist', editLayout: 'Move / resize the panel',
  clickThrough: 'Click-through on/off', focusMode: 'Video fills panel on/off', opacityDown: 'Opacity −', opacityUp: 'Opacity +',
  snapshot: 'Save debug screenshot', quit: 'Quit overlay' };
const norm = a => String(a || '').split('+').map(x => x.trim()).filter(Boolean)
  .map(x => ({ ctrl: 'Control', commandorcontrol: 'Control', cmdorctrl: 'Control', option: 'Alt', win: 'Super', meta: 'Super', cmd: 'Super' }[x.toLowerCase()] || x))
  .sort((a, b) => (MODS.indexOf(a) === -1 ? 9 : MODS.indexOf(a)) - (MODS.indexOf(b) === -1 ? 9 : MODS.indexOf(b))).join('+').toLowerCase();
function validateHotkey(name, accel) {
  if (!hotkeyActions[name]) return 'Unknown action';
  if (!accel) return null; // empty = turn off
  const parts = accel.split('+'), key = parts[parts.length - 1], mods = parts.slice(0, -1);
  if (!key || MODS.includes(key)) return 'Press a key together with the modifier(s)';
  if (mods.some(m => !MODS.includes(m))) return 'Unsupported key combination';
  if (!mods.length && !/^F([1-9]|1[0-2])$/.test(key)) return 'Use Ctrl, Alt, Shift or Win with it (only F1–F12 work alone), so it can\'t take over a key you use in the game';
  if (mods.length === 1 && mods[0] === 'Shift' && !/^F\d+$/.test(key)) return 'Shift alone would block typing capitals — add Ctrl or Alt';
  const clash = Object.entries(config.hotkeys).find(([n, a]) => n !== name && a && norm(a) === norm(accel));
  if (clash) return `Already used for "${HOTKEY_NAMES[clash[0]] || clash[0]}"`;
  return null;
}
// returns { ok, error?, hotkeys, status }
function setHotkey(name, accel) {
  const err = validateHotkey(name, accel);
  if (err) return { ok: false, error: err, hotkeys: config.hotkeys, status: hotkeyStatus };
  const old = config.hotkeys[name];
  config.hotkeys[name] = accel || '';
  registerHotkeys();
  if (accel && !hotkeyStatus[name]) { // Windows refused it: another program holds it
    config.hotkeys[name] = old; registerHotkeys();
    return { ok: false, error: `${accel.replace(/Control/g, 'Ctrl')} is already taken by another program — pick a different one`, hotkeys: config.hotkeys, status: hotkeyStatus };
  }
  saveConfig(); log('hotkey changed', name, old, '->', accel || '(off)');
  updateTray();
  return { ok: true, hotkeys: config.hotkeys, status: hotkeyStatus };
}
function resetHotkeys() {
  config.hotkeys = { ...DEFAULT_CONFIG.hotkeys }; registerHotkeys(); saveConfig(); updateTray(); log('hotkeys reset to defaults');
  return { ok: true, hotkeys: config.hotkeys, status: hotkeyStatus };
}

// ---------- tray ----------
function updateTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Load video…  (Ctrl+Alt+L)', click: openLoader },
    { label: 'Play link from clipboard  (Ctrl+Alt+V)', click: pasteUrl },
    ...(updater.state.status === 'available' || updater.state.status === 'ready' ? [{ label: `Update available: v${updater.state.release.version}…`, click: () => openLoader('updates') }] : []),
    { label: 'Set up "Send to Overlay" browser button…', click: openBrowserSetup },
    { label: 'New key for the browser button…', click: resetBrowserButtonKey },
    { label: 'Customize hotkeys…', click: () => openLoader('hotkeys') },
    { label: visible ? 'Hide overlay  (Ctrl+Alt+O)' : 'Show overlay  (Ctrl+Alt+O)', click: () => setVisible(!visible) },
    { type: 'separator' },
    { label: 'Edit layout (move/resize)  (Ctrl+Alt+E)', type: 'checkbox', checked: editMode, click: () => setEditMode(!editMode) },
    { label: 'Reset position to top-left', click: resetLayout },
    { label: 'Click-through (mouse goes to game)  (Ctrl+Alt+T)', type: 'checkbox', checked: config.clickThrough, click: () => setClickThrough(!config.clickThrough) },
    { label: 'Video fills panel (focus mode)  (Ctrl+Alt+F)', type: 'checkbox', checked: config.focusMode, click: hotkeyActions.focusMode },
    { type: 'separator' },
    { label: 'Save debug screenshot  (Ctrl+Alt+S)', click: () => snapshot('tray') },
    { label: 'Run video diagnostics (writes to log)', click: () => runDiag() },
    { label: 'Open log folder', click: () => shell.openPath(LOG_DIR) },
    { label: 'Open config.json', click: () => shell.openPath(CONFIG_FILE) },
    { type: 'separator' },
    { label: 'Quit  (Ctrl+Alt+Q)', click: () => app.quit() }
  ]));
}
function createTray() {
  const icon = nativeImage.createFromPath(path.join(RES, 'assets', 'icon.png'));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('Overlay Video Player');
  tray.on('click', openLoader);
  updateTray();
}

// ---------- IPC from panel / loader UI ----------
ipcMain.handle('cmd', async (e, { action, arg }) => {
  if (!['favState', 'ccTracks', 'state', 'pillDrag'].includes(action)) log('panel button:', action, arg === undefined ? '' : JSON.stringify(arg).slice(0, 80));
  if (action === 'hide') { setVisible(false); return null; }
  if (action === 'show') { setVisible(true); return null; }
  if (action === 'pillDrag') { return pillDrag(arg || {}); }
  if (action === 'quit') { log('quit from the panel button'); setTimeout(() => app.quit(), 100); return null; }
  if (action === 'openLoader') { openLoader(); return null; }
  if (action === 'openSettings') { openLoader('settings'); return null; }
  if (action === 'reload') { P.guest?.reload(); return null; }
  if (action === 'navBack') { goBack(); return null; }
  if (action === 'focusMode') { hotkeyActions.focusMode(); return null; } // Browser-view button — identical call to the Ctrl+Alt+F hotkey/tray item
  if (action === 'setOpacity') { setOpacity(Number(arg)); return null; }
  if (action === 'captions') { return { captions: await toggleCaptions() }; }
  if (action === 'favState') { return { fav: await favState() }; }
  if (action === 'favPin') { return { fav: await pinCurrent(arg) }; }
  if (action === 'favPlay') { return { fav: playFavorite(arg) }; }
  if (action === 'favRemove') { return { fav: removeFavorite(arg) }; }
  if (action === 'ccTracks') { return { ccTracks: await captionTracks(), captionsOn: (await captions(null)).on && config.captions !== false }; }
  if (action === 'ccSet') { if (arg && arg.off) { config.captions = true; await toggleCaptions(); return { ccSet: { ok: true, off: true } }; } return { ccSet: await setCaptionLang(arg || {}) }; }
  if (action === 'next') { playlistStep(1); return null; }
  if (action === 'prev') { playlistStep(-1); return null; }
  return control(action, arg);
});
// Dark or light look for the settings window and, where Windows allows it, the tray menu. It also tells web pages the
// preferred colour scheme (prefers-color-scheme), the same way a browser's own theme setting does.
function applyTheme() { try { nativeTheme.themeSource = config.theme === 'light' ? 'light' : 'dark'; } catch (e) { log('theme failed', String(e)); } }
function setTheme(t) {
  if (t !== 'dark' && t !== 'light') return false;
  config.theme = t; saveConfig(); applyTheme();
  if (loaderWin && !loaderWin.isDestroyed()) loaderWin.setBackgroundColor(t === 'light' ? '#f4f4f7' : '#1c1c20');
  return true;
}
const loaderState = () => ({ theme: config.theme, focusMode: config.focusMode, clickThrough: config.clickThrough });
ipcMain.handle('loader:get', async () => ({ url: config.url, recent: config.recent, hotkeys: config.hotkeys, version: app.getVersion(),
  opacity: config.opacity, clipboard: await clipboardVideoUrl(), bookmarklet: bookmarkletCode(), ...loaderState() }));
// The few actions the settings window may trigger (a fixed list, nothing else is reachable from the page).
const LOADER_ACTIONS = { focusMode: () => hotkeyActions.focusMode(), clickThrough: () => hotkeyActions.clickThrough(), editLayout: () => hotkeyActions.editLayout(), resetLayout: () => resetLayout() };
ipcMain.handle('loader:action', async (e, name) => {
  if (!Object.hasOwn(LOADER_ACTIONS, name)) return null;
  await LOADER_ACTIONS[name]();
  return loaderState();
});
ipcMain.handle('loader:setTheme', (e, t) => setTheme(t));
ipcMain.handle('loader:newKey', () => { newControlKey(); openBrowserSetup(); return true; }); // the window asks for confirmation first
ipcMain.handle('loader:openLogs', () => shell.openPath(LOG_DIR));
ipcMain.handle('loader:load', (e, { url }) => {
  if (url !== undefined && (normalizeUrl(url) !== config.url || !P.guest || P.guest.getURL() === 'about:blank')) loadUrl(url);
  if (url) setVisible(true);
  return true;
});
ipcMain.handle('loader:browse', async () => {
  const r = await dialog.showOpenDialog(loaderWin, { properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'webm', 'mkv', 'mov', 'm4v', 'ogv', 'mp3', 'm4a'] }, { name: 'All files', extensions: ['*'] }] });
  return r.canceled ? '' : r.filePaths[0];
});
ipcMain.handle('loader:opacity', (e, o) => setOpacity(o));
ipcMain.handle('loader:setup', () => openBrowserSetup());
ipcMain.handle('loader:copyBookmarklet', async () => { await clipboard.writeText(bookmarkletCode()); return true; });
ipcMain.on('loader:close', () => loaderWin?.close());
ipcMain.handle('hotkeys:get', () => ({ hotkeys: config.hotkeys, status: hotkeyStatus, defaults: DEFAULT_CONFIG.hotkeys }));
ipcMain.handle('hotkeys:set', (e, { name, accel }) => setHotkey(name, accel));
ipcMain.handle('hotkeys:reset', () => resetHotkeys());
// while a new key is being recorded, release the global hotkeys so the key press reaches the window
ipcMain.handle('hotkeys:pause', () => { globalShortcut.unregisterAll(); return true; });
ipcMain.handle('hotkeys:resume', () => { registerHotkeys(); return true; });
ipcMain.handle('loader:fav', async (e, { action, arg }) => {
  if (action === 'pin') await pinCurrent(arg);
  if (action === 'play') playFavorite(arg);
  if (action === 'remove') removeFavorite(arg);
  return favState();
});

// While the mouse is over the panel, stream its playback state to the control bar — also while hidden, so the
// pill's own play/pause icon stays in sync if playback is toggled some other way (e.g. a hotkey).
setInterval(async () => {
  if (!panelAlive() || !P.win.isVisible()) return;
  const pt = screen.getCursorScreenPoint(), b = P.win.getBounds();
  const over = pt.x >= b.x && pt.x < b.x + b.width && pt.y >= b.y && pt.y < b.y + b.height;
  // Right after an unhide, applyHidden() forces the bar on for a short window (see forceHoverUntil) instead
  // of trusting a single immediate cursor check, so don't let this poll undo that until the window elapses.
  const effectiveOver = Date.now() < P.forceHoverUntil ? true : over;
  if (visible && effectiveOver !== P.hovered) { P.hovered = effectiveOver; send('hover', effectiveOver); }
  if (!visible) { const cc = await captions(null); send('state', { ...(await control('state')), playlist: false, canGoBack: canGoBack(), cc: { available: cc.available, on: config.captions === false ? false : cc.on } }); return; }
  if (over) {
    const cc = await captions(null);
    send('state', { ...(await control('state')), playlist: P.guest ? /[?&]list=/.test(P.guest.getURL()) : false, canGoBack: canGoBack(),
                    cc: { available: cc.available, on: config.captions === false ? false : cc.on } });
  }
}, 400);

// Keep the panel on top (some games re-assert their own z-order) and keep focus mode applied (sites are dynamic).
setInterval(() => {
  if (!visible || !panelAlive() || !P.win.isVisible()) return;
  P.win.setAlwaysOnTop(true, 'screen-saver');
  applyFocus();
  ensureAudio();
  if (config.captions !== null) captions(config.captions).then(() => enforceCaptionLang());
}, 2500);

// ---------- debug snapshot ----------
// Saves a picture of the whole screen (game + overlay) to logs/ so you can check the overlay really sits on top.
// Triggered by hotkey, the tray menu, or by creating an empty file logs/snap.request (handy for remote debugging).
async function snapshot(tag = 'manual') {
  try {
    const d = targetDisplay();
    const size = { width: Math.round(d.bounds.width * d.scaleFactor), height: Math.round(d.bounds.height * d.scaleFactor) };
    const sources = await withTimeout(desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size }), 8000);
    const src = sources.find(x => String(x.display_id) === String(d.id)) || sources[0];
    const file = path.join(LOG_DIR, `screen-${tag}-${new Date().toISOString().replace(/[:.]/g, '-')}.png`);
    fs.writeFileSync(file, src.thumbnail.toPNG());
    log('snapshot saved', file, panelAlive() ? { visible: P.win.isVisible(), onTop: P.win.isAlwaysOnTop(), bounds: P.win.getBounds() } : { panel: 'missing' });
    pruneScreens();
    return file;
  } catch (e) { log('snapshot failed', String(e)); return null; }
}
// Remember the playback position so a restart continues where it was.
let lastPos = null;
setInterval(async () => {
  if (!P.guest || P.guest.isDestroyed() || !config.url) return;
  const st = await control('state', null, true);
  if (st.hasVideo && !st.live && st.currentTime > 5) lastPos = { url: config.url, t: Math.floor(st.currentTime) };
}, 5000);
function writeResume(toDisk) {
  if (!lastPos || lastPos.url !== config.url) return;
  config.resume = lastPos;
  if (toDisk) { // patch only the resume field, so edits made to config.json while running are kept
    try { const c = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); c.resume = lastPos; fs.writeFileSync(CONFIG_FILE, JSON.stringify(c, null, 2)); } catch {}
  }
}
// debug screenshots are big (10+ MB at 4K): keep only the newest few
function pruneScreens(keep = 6) {
  try {
    const files = fs.readdirSync(LOG_DIR).filter(f => /^screen-.*\.png$/.test(f))
      .map(f => ({ f, t: fs.statSync(path.join(LOG_DIR, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const x of files.slice(keep)) { try { fs.unlinkSync(path.join(LOG_DIR, x.f)); } catch {} }
  } catch {}
}
function relaunch(reason, { keepDiskConfig = false } = {}) {
  quitting = true;
  log('restarting overlay:', reason);
  writeResume(keepDiskConfig);
  if (keepDiskConfig) quitWithoutSaving = true; else { saveCurrentUrl(); saveConfig(); }
  app.relaunch({ args: process.argv.slice(1).filter(a => !a.startsWith('--gpu=')) });
  app.exit(0);
}
setInterval(() => {
  const req = path.join(LOG_DIR, 'snap.request');
  if (fs.existsSync(req)) { try { fs.unlinkSync(req); } catch {} snapshot('requested'); }
  const dg = path.join(LOG_DIR, 'diag.request');
  if (fs.existsSync(dg)) { try { fs.unlinkSync(dg); } catch {} runDiag(); }
  const rr = path.join(LOG_DIR, 'restart.request');
  if (fs.existsSync(rr)) { try { fs.unlinkSync(rr); } catch {} relaunch('restart requested (config.json re-read from disk)', { keepDiskConfig: true }); }
}, 2000);

// Full video diagnostic (trigger: Run Diagnostics in the tray, or an empty file logs/diag.request). Results go to overlay.log.
async function runDiag() {
  try {
    log('DIAG start', { gpuMode: GPU_MODE, url: P.guest && P.guest.getURL(), focusMode: config.focusMode, opacity: config.opacity });
    const feat = app.getGPUFeatureStatus(); log('DIAG gpu features', { video_decode: feat.video_decode, gpu_compositing: feat.gpu_compositing, webgl: feat.webgl, rasterization: feat.rasterization });
    log('DIAG video (focus on)', await withTimeout(P.guest.executeJavaScript(inject.diagScript), 3000));
    log('DIAG screen (focus on)', await screenVideoCheck());
    await snapshot('diag-focus-on');
    await withTimeout(P.guest.executeJavaScript(inject.unfocusScript, false)); const keep = config.focusMode; config.focusMode = false; await sleep(2000);
    log('DIAG video (focus off)', await withTimeout(P.guest.executeJavaScript(inject.diagScript), 3000));
    await snapshot('diag-focus-off');
    config.focusMode = keep; await applyFocus();
    log('DIAG captions', { setting: config.captions, lang: config.captionLang, ...(await captions(null)) });
    { const t = await captionTracks(); log('DIAG caption languages', { tracks: t.tracks, current: t.current, translations: (t.translations || []).length }); }
    { const t0 = Date.now(); let ok = false; try { ok = (await withTimeout(P.win.webContents.executeJavaScript('1+1'), 3000)) === 2; } catch {}
      log('DIAG panel responds', { ok, ms: Date.now() - t0, visible: panelAlive() && P.win.isVisible(), hiddenFlag: !visible }); }
    log('DIAG done');
  } catch (e) { log('DIAG failed', String(e)); }
}

// Share of "lit" pixels in an image (0 = all black).
function litShare(img) {
  const bmp = img.toBitmap(); let lit = 0, n = 0;
  for (let i = 0; i + 2 < bmp.length; i += 4 * 7) { n++; if ((bmp[i] + bmp[i + 1] + bmp[i + 2]) / 3 > 24) lit++; }
  return n ? lit / n : 0;
}
// Compare what is really on the screen where the panel is with what the video page renders.
async function screenVideoCheck() {
  if (!panelAlive() || !P.win.isVisible() || !guestAlive()) return null;
  const st = await control('state', null, true);
  if (!st.hasVideo || st.paused || st.readyState < 2) return null;
  const d = targetDisplay();
  const sources = await withTimeout(desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(d.bounds.width * d.scaleFactor), height: Math.round(d.bounds.height * d.scaleFactor) } }), 8000);
  const src = sources.find(x => String(x.display_id) === String(d.id)) || sources[0];
  const sz = src.thumbnail.getSize(), fx = sz.width / d.bounds.width, fy = sz.height / d.bounds.height;
  const b = P.win.getBounds();
  // middle 60% x 50% of the panel: away from captions, ad buttons and our control bar
  const mb = { x: b.x + b.width * 0.2, y: b.y + b.height * 0.15, width: b.width * 0.6, height: b.height * 0.5 };
  const rect = { x: Math.max(0, Math.round((mb.x - d.bounds.x) * fx)), y: Math.max(0, Math.round((mb.y - d.bounds.y) * fy)), width: Math.round(mb.width * fx), height: Math.round(mb.height * fy) };
  rect.width = Math.min(rect.width, sz.width - rect.x); rect.height = Math.min(rect.height, sz.height - rect.y);
  const onScreen = litShare(src.thumbnail.crop(rect));
  const pg = await withTimeout(P.guest.capturePage(), 4000), ps = pg.getSize();
  const inPage = litShare(pg.crop({ x: Math.round(ps.width * 0.2), y: Math.round(ps.height * 0.15), width: Math.round(ps.width * 0.6), height: Math.round(ps.height * 0.5) }));
  let frame = null; try { frame = await withTimeout(P.guest.executeJavaScript(inject.diagScript), 3000); } catch {}
  // Black = (almost) nothing lit where the panel is, while the video is playing. Captions/controls light up only a few %.
  const black = onScreen < 0.03;
  const decodes = !!(frame && frame.frameLit > 0.05);                       // the video itself has a picture
  const collapsed = !!(frame && frame.rect && (frame.rect.w < 20 || frame.rect.h < 20)); // ...but is laid out with no size
  const cause = !black ? null : collapsed ? 'layout' : decodes ? 'render' : 'decode-or-dark';
  return { onScreen: +onScreen.toFixed(3), inPage: +inPage.toFixed(3), frameLit: frame && frame.frameLit, videoRect: frame && frame.rect, black, cause, t: +st.currentTime.toFixed(1), gpuMode: GPU_MODE };
}
// After a video starts, check a few times that its picture really reaches the screen; fix automatically if not.
// A video can be dark for a moment, so it takes 3 black checks in a row (~18 s of playback) before acting.
let screenChecks = 0, blackStrikes = 0;
async function autoScreenCheck() {
  if (screenChecks >= 6) return;
  let r = null; try { r = await screenVideoCheck(); } catch (e) { log('screen check failed', String(e)); return; }
  if (!r) return;
  screenChecks++;
  log('screen check', r);
  if (!r.black) { blackStrikes = 0; screenChecks = 6; return; }
  if (++blackStrikes < 3) return;
  if (r.cause === 'layout') {
    // The page squeezed the video to zero size: show the normal page instead of the cropped one.
    if (config.focusMode) { log('video has no size in focus mode — turning focus mode off for this page'); config.focusMode = false; applyFocus(); sendUi(); updateTray(); send('status', 'Showing full page (video sizing problem) — Ctrl+Alt+F to try again'); }
    screenChecks = 6; return;
  }
  const next = GPU_MODES[GPU_MODES.indexOf(GPU_MODE) + 1];
  if (!next) { log('video still black in software mode — giving up'); send('status', 'Video picture is black. See logs/overlay.log'); screenChecks = 6; return; }
  config.gpuMode = next;
  send('status', `Video picture was black — switching graphics mode (${next}) and restarting…`);
  setTimeout(() => relaunch(`black video picture on screen (${r.cause}); gpuMode -> ${next}`), 1500);
}
setInterval(autoScreenCheck, 6000);

// ---------- local control server (browser button, Stream Deck, G-Assist plugin, scripts) ----------
// Listens on 127.0.0.1 only. Every request except the setup page needs the secret token from config.json.
let apiServer = null;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function setupPage() {
  const bm = bookmarkletCode();
  return `<!doctype html><meta charset="utf-8"><title>Send to Overlay — setup</title>
<style>body{font:15px/1.5 "Segoe UI",system-ui,sans-serif;background:#15151a;color:#ddd;max-width:720px;margin:40px auto;padding:0 20px}
h1{color:#e8c37a;font-size:22px} a.bm{display:inline-block;padding:10px 18px;background:#8e2a1f;border:1px solid #c0392b;color:#fff;border-radius:6px;text-decoration:none;font-weight:600;cursor:grab}
ol li{margin:8px 0} code,textarea{background:#0d0d10;color:#ccc;border:1px solid #333;border-radius:4px} textarea{width:100%;height:90px;font:12px monospace}
button{background:#2a2a33;color:#eee;border:1px solid #444;border-radius:4px;padding:6px 12px;cursor:pointer}</style>
<h1>“Send to Overlay” browser button</h1>
<p>One click on YouTube (or any video page) moves what you're watching — <b>same video, same playlist, same time</b> — into the game overlay and pauses it in the browser.</p>
<ol>
<li>Show your bookmarks bar: press <b>Ctrl+Shift+B</b> (Chrome / Edge / Brave) or right-click the toolbar → Bookmarks Toolbar (Firefox).</li>
<li><b>Drag this button onto the bookmarks bar:</b> &nbsp; <a class="bm" href="${esc(bm)}" onclick="alert('Drag me to your bookmarks bar instead of clicking.');return false;">▶ Send to Overlay</a></li>
<li>On YouTube, click <b>▶ Send to Overlay</b>. A small window says “Sent” and closes itself.</li>
</ol>
<p>If dragging doesn't work: right-click the bookmarks bar → <i>Add page…</i>, name it <code>Send to Overlay</code>, and paste this as the URL:</p>
<textarea readonly id="c">${esc(bm)}</textarea>
<p><button onclick="navigator.clipboard.writeText(document.getElementById('c').value).then(()=>this.textContent='Copied ✓')">Copy</button></p>
<p style="color:#888;font-size:13px">The overlay must be running. The button only talks to the overlay on this PC (127.0.0.1) and contains a private key — don't share it. If your browser asks to allow access to devices on your local network, allow it.</p>`;
}
function sentPage(ok, msg) {
  return `<!doctype html><meta charset="utf-8"><title>${ok ? 'Sent to overlay' : 'Overlay'}</title>
<body style="font:16px 'Segoe UI',system-ui,sans-serif;background:#15151a;color:${ok ? '#e8c37a' : '#f88'};display:flex;align-items:center;justify-content:center;height:90vh;margin:0;text-align:center">
<div>${ok ? '▶ Sent to overlay' : '✗ ' + esc(msg)}<br><small style="color:#888">${ok ? 'This window closes by itself.' : ''}</small></div>
<script>${ok ? 'setTimeout(()=>window.close(),1200)' : ''}</script></body>`;
}
function startApi() {
  if (!config.controlApi.enabled) return;
  apiServer = http.createServer(async (req, res) => {
    const reply = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const html = (code, body) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'" }); res.end(body); };
    // DNS-rebinding guard: only accept requests addressed to localhost
    const host = String(req.headers.host || '').split(':')[0];
    if (!['127.0.0.1', 'localhost'].includes(host)) return reply(403, { error: 'bad host' });
    const u = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'GET' && u.pathname === '/setup') return html(200, setupPage());
    const sendLink = (target, t) => {
      if (!/^https?:\/\//i.test(target)) return html(400, sentPage(false, 'Only web links can be sent.'));
      const { url, startAt } = withStartTime(normalizeUrl(target), t);
      loadUrl(url, { startAt });
      log('received from browser', url, startAt ? `start ${startAt}s` : '');
      return html(200, sentPage(true));
    };
    const wrongKey = () => html(403, sentPage(false, 'Wrong key. Open the overlay tray menu → “Set up Send to Overlay browser button” and drag the new button.'));
    if (req.method === 'POST' && u.pathname === '/send') { // what the browser button uses: the key is in the form body
      let body = ''; req.on('data', c => { body += c; if (body.length > 1e5) req.destroy(); });
      req.on('end', () => {
        const form = new URLSearchParams(body);
        if (!sameToken(form.get('token'))) return wrongKey();
        return sendLink(form.get('url') || '', form.get('t'));
      });
      return;
    }
    const token = req.headers['x-overlay-token'] || u.searchParams.get('token');
    if (!sameToken(token)) {
      if (req.method === 'GET' && u.pathname === '/send') return wrongKey();
      return reply(403, { error: 'missing or wrong token (see config.json → controlApi.token)' });
    }
    if (req.method === 'GET' && u.pathname === '/send') return sendLink(u.searchParams.get('url') || '', u.searchParams.get('t')); // older buttons and scripts
    if (req.method === 'GET' && u.pathname === '/state') {
      return reply(200, { visible, editMode, position: P.win && P.win.getBounds(), clickThrough: config.clickThrough, url: config.url, ...(await control('state')) });
    }
    if (req.method === 'POST' && u.pathname === '/cmd') {
      let body = ''; req.on('data', c => { body += c; if (body.length > 1e5) req.destroy(); });
      req.on('end', async () => {
        try {
          const { action, arg } = JSON.parse(body || '{}');
          if (action === 'load') { loadUrl(arg); return reply(200, { ok: true }); }
          if (action === 'favorites') return reply(200, await favState());
          if (action === 'favPin') return reply(200, await pinCurrent(arg || 'video'));
          if (action === 'favPlay') return reply(200, playFavorite(arg));
          if (action === 'show') { setVisible(true); return reply(200, { ok: true }); }
          if (action === 'hide') { setVisible(false); return reply(200, { ok: true }); }
          if (hotkeyActions[action] && action !== 'quit') { await hotkeyActions[action](); return reply(200, { ok: true }); }
          return reply(200, await control(action, arg));
        } catch (e) { return reply(400, { error: String(e) }); }
      });
      return;
    }
    reply(404, { error: 'use GET /state, GET /send?url=&t=, GET /setup or POST /cmd' });
  });
  apiServer.on('error', e => log('control server error', String(e)));
  apiServer.listen(config.controlApi.port, '127.0.0.1', () => log(`control server on http://127.0.0.1:${config.controlApi.port}`));
}


// ---------- updates ----------
// Checks GitHub Releases for a newer version. Only an installed copy (it has an uninstaller next to it) can update itself;
// a copy run from a build folder is only told that a new version exists.
const installedCopy = () => app.isPackaged && fs.existsSync(path.join(ROOT, 'unins000.exe'));
let installOnQuit = false;
const updater = updaterLib.createUpdater({
  currentVersion: app.getVersion(), log,
  onState: (st) => { if (loaderWin && !loaderWin.isDestroyed()) loaderWin.webContents.send('updates', updatesView(st)); updateTray(); }
});
function updatesView(st = updater.state) {
  return { status: st.status, current: st.current, progress: st.progress, error: st.error, lastChecked: st.lastChecked, canInstall: installedCopy(),
    prefs: { checkOnStartup: config.updates.checkOnStartup, autoInstall: config.updates.autoInstall },
    release: st.release && { version: st.release.version, date: st.release.date, notes: updaterLib.notesToText(st.release.notes), pageUrl: st.release.pageUrl, hasInstaller: !!(st.release.asset && st.release.asset.sha256) } };
}
function runInstaller(relaunch) {
  const file = updater.state.downloaded;
  if (!file || !fs.existsSync(file)) return false;
  const cmd = updaterLib.buildInstallCommand(file, process.execPath, relaunch);
  try { spawn(cmd.file, cmd.args, { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref(); } catch (e) { log('could not start the installer', String(e)); return false; }
  installOnQuit = false; log('update: installer started for v' + updater.state.release.version);
  return true;
}
async function restartToUpdate() {
  if (updater.state.status !== 'ready') return false;
  if (!runInstaller(true)) return false;
  app.quit();
  return true;
}
async function askRestart(version) {
  const r = await dialog.showMessageBox({ type: 'info', title: 'Overlay Video Player', buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1, noLink: true,
    message: `Version ${version} is ready to install`, detail: 'The overlay will close, update and start again. Windows may ask for permission. Choose Later to install it the next time you quit.' });
  if (r.response === 0) restartToUpdate();
}
function notifyUpdate(version) {
  try { if (Notification && Notification.isSupported()) { const n = new Notification({ title: 'Overlay Video Player', body: `Version ${version} is available. Open Settings > Updates to get it.` }); n.on('click', () => openLoader('updates')); n.show(); } } catch (e) { log('notification failed', String(e)); }
}
async function checkForUpdates({ startup = false } = {}) {
  await updater.check();
  if (updater.state.status !== 'available') return;
  const v = updater.state.release.version;
  if (startup && config.updates.autoInstall && installedCopy() && updater.state.release.asset) {
    await updater.download();
    if (updater.state.status === 'ready') { installOnQuit = true; askRestart(v); }
  } else if (startup) notifyUpdate(v);
}
function startupUpdateCheck() {
  if (!config.updates.checkOnStartup) return;
  setTimeout(() => { checkForUpdates({ startup: true }).catch(e => logErr('update check', e)); }, 10000);
}
ipcMain.handle('updates:get', () => updatesView());
ipcMain.handle('updates:check', async () => { await checkForUpdates(); return updatesView(); });
ipcMain.handle('updates:install', async () => {
  if (updater.state.status === 'available' && installedCopy()) { await updater.download(); if (updater.state.status === 'ready') installOnQuit = true; }
  return updatesView();
});
ipcMain.handle('updates:restart', () => restartToUpdate());
ipcMain.handle('updates:setPref', (e, { key, value }) => {
  if (!['checkOnStartup', 'autoInstall'].includes(key) || typeof value !== 'boolean') return updatesView();
  config.updates[key] = value; saveConfig();
  return updatesView();
});
ipcMain.handle('updates:openRelease', () => { const u = updater.state.release && updater.state.release.pageUrl; return u ? shell.openExternal(u) : false; });

// ---------- startup ----------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); }
else {
  app.on('second-instance', () => openLoader());
  app.on('before-quit', () => { quitting = true; });
  app.whenReady().then(async () => {
    loadConfig();
    log(`start v${app.getVersion()} electron ${process.versions.electron} on ${process.platform}; gpuMode=${GPU_MODE}; data=${DATA}`);
    app.getGPUInfo('basic').then(g => log('gpu', (g.gpuDevice || []).map(x => ({ vendor: x.vendorId, device: x.deviceId, active: x.active, driver: x.driverVersion })))).catch(() => {});
    const ses = session.fromPartition(PARTITION);
    ses.setPermissionRequestHandler((wc, perm, cb) => cb(['fullscreen', 'mediaKeySystem'].includes(perm))); // no mic/camera/notifications etc.
    applyTheme();
    createPanel();
    registerHotkeys();
    startApi();
    // Only re-fit to the full panel size here when the panel is actually showing as the full panel — while
    // hidden (the tiny pill) this must not run: panelBounds() is the full-size panel, not the pill, and
    // firing it mid pill-drag (or any time while hidden) would snap the pill up to full panel size.
    screen.on('display-metrics-changed', () => { if (!editMode && visible && panelAlive()) fitBounds(P.win, panelBounds()); });
    pruneScreens();
    createTray();
    if (!config.url) openLoader();
    startupUpdateCheck();
  });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); if (installOnQuit) runInstaller(false); if (!quitWithoutSaving) { saveCurrentUrl(); writeResume(false); saveConfig(); } });
  app.on('window-all-closed', () => { /* keep running in tray */ });
}
