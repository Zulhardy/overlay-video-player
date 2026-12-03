const $ = s => document.getElementById(s);
const NAMES = { toggleVisible: 'Show / hide overlay', openLoader: 'Open this window', pasteUrl: 'Play the link on the clipboard',
playPause: 'Play / pause', seekBack: 'Back 10 s', seekFwd: 'Forward 10 s',
  volUp: 'Volume up', volDown: 'Volume down', mute: 'Mute', captions: 'Subtitles on/off', nextVideo: 'Next video in playlist', prevVideo: 'Previous video in playlist',
  editLayout: 'Move / resize the panel (press again to save)', clickThrough: 'Click-through on/off', focusMode: 'Video fills panel on/off',
  opacityDown: 'Opacity −', opacityUp: 'Opacity +', snapshot: 'Save debug screenshot to logs', quit: 'Quit overlay' };

let filledKeys = false;
async function refresh() {
  const c = await window.ovl.loader.get();
  $('url').value = c.url || '';
  $('opacity').value = Math.round(c.opacity * 100); $('opacityVal').textContent = Math.round(c.opacity * 100) + '%';
  if (c.version) { $('ver').textContent = c.version; $('ver2').textContent = c.version; }
  applyTheme(c.theme); applyToggles(c);
  for (const el of document.querySelectorAll('[data-chip]')) el.textContent = pretty(c.hotkeys[el.dataset.chip]);
  $('recent').innerHTML = '';
  for (const u of c.recent) { const o = document.createElement('option'); o.value = u; $('recent').appendChild(o); }
  if (c.clipboard && c.clipboard !== c.url) { $('clip').classList.add('on'); $('clipText').textContent = c.clipboard.length > 60 ? c.clipboard.slice(0, 60) + '…' : c.clipboard; $('useClip').onclick = () => { $('url').value = c.clipboard; go(); }; }
  else $('clip').classList.remove('on');
  if (current === 'play') { $('url').focus(); $('url').select(); }
}
refresh();
window.ovl.on('refresh', refresh);

// ---------- hotkey editor ----------
const pretty = a => a ? a.replace(/Control/g, 'Ctrl').replace(/Super/g, 'Win').replace(/\+/g, '+') : 'off';
let recording = null;
function renderKeys(h) {
  const t = $('keys'); t.innerHTML = '';
  for (const [name, accel] of Object.entries(h.hotkeys)) {
    const tr = document.createElement('tr'); tr.dataset.hk = name;
    const k = document.createElement('td'); k.className = 'key' + (accel ? (h.status[name] === false ? ' bad' : '') : ' off');
    k.textContent = pretty(accel) + (accel && h.status[name] === false ? '  (taken by another program)' : '');
    const n = document.createElement('td'); n.textContent = NAMES[name] || name;
    const b = document.createElement('td'); b.className = 'act';
    const chg = document.createElement('button'); chg.className = 'btn small chg'; chg.textContent = 'Change'; chg.onclick = () => startRecord(name, tr);
    const off = document.createElement('button'); off.className = 'btn small'; off.textContent = '✕'; off.title = 'Turn this hotkey off'; off.setAttribute('aria-label', 'Turn this hotkey off');
    off.onclick = async () => show(await window.ovl.hotkeys.set(name, ''), 'Turned off');
    b.append(chg, ' ', off); tr.append(k, n, b); t.appendChild(tr);
  }
}
function show(r, okText) {
  renderKeys(r); const m = $('hkMsg');
  m.className = 'hkmsg ' + (r.ok ? 'ok' : 'err'); m.textContent = r.ok ? (okText || 'Saved') : r.error;
}
async function startRecord(name, tr) {
  if (recording) await stopRecord();
  recording = name; tr.classList.add('rec'); tr.querySelector('.key').textContent = 'Press keys… (Esc cancels)';
  $('hkMsg').textContent = '';
  await window.ovl.hotkeys.pause(); // so the current hotkeys don't fire while recording
}
async function stopRecord() { recording = null; await window.ovl.hotkeys.resume(); }
// keyboard event -> Electron accelerator
function toAccel(e) {
  const c = e.code || '';
  let key = null;
  if (/^Key[A-Z]$/.test(c)) key = c.slice(3);
  else if (/^Digit\d$/.test(c)) key = c.slice(5);
  else if (/^F([1-9]|1\d|2[0-4])$/.test(c)) key = c;
  else if (/^Numpad\d$/.test(c)) key = 'num' + c.slice(6);
  else key = ({ ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', PageUp: 'PageUp', PageDown: 'PageDown', Home: 'Home', End: 'End',
    Insert: 'Insert', Delete: 'Delete', Space: 'Space', Backspace: 'Backspace', Enter: 'Return', Tab: 'Tab', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
    Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`', NumpadAdd: 'numadd', NumpadSubtract: 'numsub',
    NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec', NumpadEnter: 'Return', Pause: 'Pause', ScrollLock: 'Scrolllock', PrintScreen: 'PrintScreen' })[c] || null;
  if (!key) return null; // a modifier on its own: keep waiting
  const mods = [];
  if (e.ctrlKey) mods.push('Control'); if (e.altKey) mods.push('Alt'); if (e.shiftKey) mods.push('Shift'); if (e.metaKey) mods.push('Super');
  return [...mods, key].join('+');
}
document.addEventListener('keydown', async (e) => {
  if (!recording) return;
  e.preventDefault(); e.stopPropagation();
  const name = recording;
  if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) { await stopRecord(); renderKeys(await window.ovl.hotkeys.get()); $('hkMsg').textContent = ''; return; }
  const accel = toAccel(e);
  if (!accel) return;
  await stopRecord();
  show(await window.ovl.hotkeys.set(name, accel), (NAMES[name] || name) + ' → ' + pretty(accel));
}, true);
$('hkReset').onclick = async () => show(await window.ovl.hotkeys.reset(), 'All hotkeys back to defaults');
window.ovl.hotkeys.get().then(renderKeys);
window.addEventListener('blur', () => { if (recording) stopRecord().then(() => window.ovl.hotkeys.get().then(renderKeys)); });
const PAGES = ['play', 'appearance', 'hotkeys', 'send', 'updates', 'about'];
let current = 'play';
function showPage(name) {
  if (!PAGES.includes(name)) name = 'play';
  if (recording && name !== 'hotkeys') stopRecord().then(() => window.ovl.hotkeys.get().then(renderKeys));
  current = name;
  for (const p of PAGES) $('page-' + p).classList.toggle('on', p === name);
  for (const n of document.querySelectorAll('nav .nav')) { if (n.dataset.page === name) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current'); }
  if (name === 'play') { $('url').focus(); $('url').select(); }
}
for (const n of document.querySelectorAll('nav .nav')) n.onclick = () => showPage(n.dataset.page);
// opened with a section: from the tray ("Customize hotkeys…"), the panel's gear, or older links
const sectionPage = (s) => ({ hotkeys: 'hotkeys', settings: 'appearance', send: 'send', updates: 'updates', appearance: 'appearance', about: 'about' })[s] || 'play';
showPage(sectionPage(location.hash.slice(1)));
window.ovl.on('section', s => showPage(sectionPage(s)));

function renderFav(st) {
  const c = st.current;
  $('pinVideo').style.display = c ? '' : 'none'; $('pinList').style.display = c && c.hasList ? '' : 'none';
  if (c) { $('pinVideo').textContent = c.videoPinned ? '★ Unpin this video' : '☆ Pin this video'; $('pinList').textContent = c.playlistPinned ? '★ Unpin this playlist' : '☆ Pin this playlist'; }
  const box = $('favList'); box.innerHTML = '';
  if (!st.favorites.length) { box.innerHTML = '<div class="hint">Nothing pinned yet. Play something, then pin it here or with ★ on the panel.</div>'; return; }
  for (const f of st.favorites) {
    const d = document.createElement('div'); d.className = 'fav';
    const k = document.createElement('span'); k.className = 'k'; k.textContent = f.kind === 'playlist' ? 'PLAYLIST' : 'VIDEO';
    const t = document.createElement('span'); t.className = 't'; t.textContent = f.title; t.title = f.url;
    const play = document.createElement('button'); play.className = 'btn small'; play.textContent = '▶ Play'; play.onclick = async () => { renderFav(await window.ovl.loader.fav('play', f.id)); window.ovl.loader.close(); };
    const rm = document.createElement('button'); rm.className = 'btn small'; rm.textContent = '✕'; rm.title = 'Remove'; rm.setAttribute('aria-label', 'Remove from favourites'); rm.onclick = async () => renderFav(await window.ovl.loader.fav('remove', f.id));
    d.append(k, t, play, rm); box.appendChild(d);
  }
}
$('pinVideo').onclick = async () => renderFav(await window.ovl.loader.fav('pin', 'video'));
$('pinList').onclick = async () => renderFav(await window.ovl.loader.fav('pin', 'playlist'));
window.ovl.loader.fav('state').then(renderFav);
window.ovl.on('refresh', () => window.ovl.loader.fav('state').then(renderFav));

$('browse').onclick = async () => { const f = await window.ovl.loader.browse(); if (f) $('url').value = f; };
$('clear').onclick = () => { $('url').value = ''; $('url').focus(); };
$('opacity').oninput = e => { $('opacityVal').textContent = e.target.value + '%'; window.ovl.loader.opacity(e.target.value / 100); };
$('setup').onclick = () => window.ovl.loader.setup();
$('copyBm').onclick = async () => { await window.ovl.loader.copyBookmarklet(); $('copied').textContent = 'Copied — paste it as the URL of a new bookmark'; };
const go = async () => {
  await window.ovl.loader.load({ url: $('url').value });
  window.ovl.loader.close();
};
$('go').onclick = go;

// ---------- appearance ----------
function applyTheme(t) {
  const theme = t === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  $('themeDark').setAttribute('aria-checked', String(theme === 'dark')); $('themeLight').setAttribute('aria-checked', String(theme === 'light'));
}
function applyToggles(c) {
  $('swFocus').setAttribute('aria-checked', String(!!c.focusMode)); $('swClick').setAttribute('aria-checked', String(!!c.clickThrough));
}
const setTheme = async (t) => { applyTheme(t); await window.ovl.loader.setTheme(t); };
$('themeDark').onclick = () => setTheme('dark');
$('themeLight').onclick = () => setTheme('light');
$('swFocus').onclick = async () => applyToggles(await window.ovl.loader.action('focusMode'));
$('swClick').onclick = async () => applyToggles(await window.ovl.loader.action('clickThrough'));
$('editLayout').onclick = async () => { await window.ovl.loader.action('editLayout'); window.ovl.loader.close(); }; // out of the way, so the panel can be dragged
$('resetPos').onclick = () => window.ovl.loader.action('resetLayout');
$('openLogs').onclick = () => window.ovl.loader.openLogs();

// ---------- browser button key ----------
$('newKey').onclick = () => { $('nkDone').classList.remove('on'); $('nkConfirm').classList.add('on'); $('nkNo').focus(); };
$('nkNo').onclick = () => { $('nkConfirm').classList.remove('on'); $('newKey').focus(); };
$('nkYes').onclick = async () => { $('nkConfirm').classList.remove('on'); await window.ovl.loader.newKey(); $('nkDone').classList.add('on'); };

document.addEventListener('keydown', e => {
  if (recording) return;
  if (e.key === 'Enter' && e.target.id === 'url') go();
  if (e.key === 'Escape') { if ($('nkConfirm').classList.contains('on')) $('nkNo').click(); else window.ovl.loader.close(); }
});

// ---------- updates ----------
function fmtDate(iso) { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
function fmtWhen(t) { if (!t) return 'Not checked yet'; const d = new Date(t), today = new Date().toDateString() === d.toDateString(); return 'Last checked ' + (today ? 'today' : fmtDate(d)) + ', ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); }
function renderUpdates(u) {
  $('updCur').textContent = u.current;
  const st = $('updStatus'), r = u.release, newer = u.status === 'available' || u.status === 'downloading' || u.status === 'ready';
  st.className = 'st' + (newer ? ' ok' : u.status === 'error' ? ' err' : '');
  st.textContent = ({ idle: 'Not checked yet', checking: 'Checking…', uptodate: "You're up to date", error: u.error,
    available: r ? 'Update available: ' + r.version : '', downloading: 'Downloading ' + (r ? r.version : '') + '… ' + Math.round(u.progress * 100) + '%',
    ready: 'Version ' + (r ? r.version : '') + ' is ready to install' })[u.status] || '';
  $('updWhen').textContent = fmtWhen(u.lastChecked);
  $('updCheck').disabled = u.status === 'checking' || u.status === 'downloading';
  $('swUpdStart').setAttribute('aria-checked', String(u.prefs.checkOnStartup));
  $('swUpdAuto').setAttribute('aria-checked', String(u.prefs.autoInstall));
  $('updDot').hidden = !(u.status === 'available' || u.status === 'ready');
  $('updRel').style.display = r ? '' : 'none';
  if (r) {
    $('updRelVer').textContent = 'v' + r.version; $('updRelDate').textContent = fmtDate(r.date);
    $('updNewBadge').hidden = !newer; $('updNotes').textContent = r.notes || 'No release notes were published for this version.';
    $('updTrack').classList.toggle('on', u.status === 'downloading'); $('updBar').style.width = Math.round(u.progress * 100) + '%';
    $('updInstall').style.display = u.status === 'available' && u.canInstall && r.hasInstaller ? '' : 'none';
    $('updRestart').style.display = u.status === 'ready' ? '' : 'none';
    $('updGithub').textContent = newer && !(u.canInstall && r.hasInstaller) ? 'Get it from GitHub' : 'View on GitHub';
  }
}
$('updCheck').onclick = async () => renderUpdates(await window.ovl.updates.check());
$('updInstall').onclick = async () => { $('updInstall').disabled = true; renderUpdates(await window.ovl.updates.install()); $('updInstall').disabled = false; };
$('updRestart').onclick = () => window.ovl.updates.restart();
$('updGithub').onclick = () => window.ovl.updates.openRelease();
$('swUpdStart').onclick = async () => renderUpdates(await window.ovl.updates.setPref('checkOnStartup', $('swUpdStart').getAttribute('aria-checked') !== 'true'));
$('swUpdAuto').onclick = async () => renderUpdates(await window.ovl.updates.setPref('autoInstall', $('swUpdAuto').getAttribute('aria-checked') !== 'true'));
window.ovl.on('updates', renderUpdates);
window.ovl.updates.get().then(renderUpdates);
