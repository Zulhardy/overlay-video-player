const $ = s => document.getElementById(s);
const cmd = (a, x) => window.ovl.cmd(a, x).then(st => { if (st) render(st); return st; });
const fmt = t => { if (!isFinite(t) || t < 0) t = 0; t = Math.floor(t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
let seeking = false, lastState = null;

function render(st) {
  if (!st) return;
  if ('canGoBack' in st) $('navBack').disabled = !st.canGoBack;
  if ('playlist' in st) document.body.classList.toggle('playlist', !!st.playlist);
  if (st.cc) { $('cc').classList.toggle('on', !!st.cc.on); $('cc').classList.toggle('na', !st.cc.available); }
  if (!st.hasVideo) { $('title').textContent = st.title || ''; return; }
  lastState = st;
  $('play').textContent = $('pillPlayIcon').textContent = st.paused ? '▶' : '⏸';
  $('mute').textContent = st.muted || st.volume === 0 ? '🔇' : '🔊';
  if (document.activeElement !== $('vol')) $('vol').value = Math.round(st.volume * 100);
  if (!seeking) $('seek').value = st.duration ? Math.round(st.currentTime / st.duration * 1000) : 0;
  $('seek').disabled = !st.duration;
  $('time').textContent = st.live ? 'LIVE' : `${fmt(st.currentTime)} / ${fmt(st.duration)}`;
  $('title').textContent = (st.title || '').replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, '');
}

$('play').onclick = () => cmd('toggle');
$('back').onclick = () => cmd('seek', -10);
$('fwd').onclick = () => cmd('seek', 10);
$('prev').onclick = () => window.ovl.cmd('prev');
$('next').onclick = () => window.ovl.cmd('next');
$('mute').onclick = () => cmd('mute');
$('cc').onclick = () => window.ovl.cmd('captions').then(r => { if (r && r.captions) { $('cc').classList.toggle('on', !!r.captions.on); } });
$('vol').oninput = e => cmd('setVolume', e.target.value / 100);
$('seek').onpointerdown = () => { seeking = true; };
$('seek').onchange = e => { cmd('seekTo', e.target.value / 1000).finally(() => { seeking = false; }); };
$('options').onclick = () => window.ovl.cmd('openSettings');
$('op').oninput = e => { $('opv').textContent = e.target.value + '%'; window.ovl.cmd('setOpacity', e.target.value / 100); };
$('reload').onclick = () => window.ovl.cmd('reload');
$('navBack').onclick = () => window.ovl.cmd('navBack');
$('load').onclick = $('emptyLoad').onclick = () => window.ovl.cmd('openLoader');
$('hide').onclick = () => window.ovl.cmd('hide');
$('browserView').onclick = () => window.ovl.cmd('focusMode'); // same cmd action as Ctrl+Alt+F — see main.js hotkeyActions.focusMode
// The pill's eye/play buttons double as the drag handle — most of the pill is just the two button icons, so
// requiring a tap on the sliver of border between them to drag is awkward. Holding and moving drags the pill;
// releasing without having moved is treated as a plain tap and runs the button's normal action instead.
//
// The actual tap-vs-drag decision, and the dragging itself, happen in the main process (see pillDragStart/End
// in main.js) by tracking the real OS cursor position — NOT by watching pointermove deltas here. The pill
// window is tiny and non-focusable, so a real human drag can carry the cursor outside its bounds within the
// first pixel of movement, after which this renderer may never see another pointermove, or even the eventual
// pointerup, if the main process doesn't react until then. Telling it to start tracking immediately, on
// pointerdown, lets it keep the window glued under the cursor from the very first instant, which is what
// keeps the cursor — and so the pointerup — inside our own window for the whole gesture.
let pillDragActive = null; // { onTap } for whichever pill button is currently pressed, or null
function pillButton(el, onTap) {
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0 || pillDragActive) return;
    e.preventDefault(); // belt-and-suspenders: also suppresses native HTML5 drag-start on the <svg> icon itself
    pillDragActive = { onTap };
    window.ovl.cmd('pillDrag', { phase: 'start' });
  });
  // The buttons hold raw <svg> icons, which Chromium treats as natively drag-and-droppable by default — a
  // press-and-hold on one used to start the browser's own HTML5 drag gesture at the same time as our manual
  // tracking above, and the two fighting each other is what actually corrupted the pill's size/position (CSS
  // -webkit-user-drag:none in panel.html is the primary fix; this is a redundant safety net).
  el.addEventListener('dragstart', e => e.preventDefault());
}
pillButton($('pillPlay'), () => cmd('toggle'));
pillButton($('pillUnhide'), () => window.ovl.cmd('show'));
// Top-right corner buttons (relocated Close App + Browser-view) reuse this same press-and-hold helper.
async function endPillDrag(cancel) {
  if (!pillDragActive) return;
  const { onTap } = pillDragActive;
  pillDragActive = null;
  if (cancel) { window.ovl.cmd('pillDrag', { phase: 'cancel' }); return; }
  const result = await window.ovl.cmd('pillDrag', { phase: 'end' });
  if (result && result.tap) onTap();
}
// Move-overlay (top-left) is click-to-arm / click-to-release instead of press-and-hold: a first click on the
// button starts the window following the cursor (still driven by the same main-process pillDrag() used
// above — no new drag implementation), and any click after that drops it. Press-and-hold used to get the
// cursor stuck on this button once the overlay snapped to a display edge: this window never takes real OS
// mouse capture (see the comment above pillButton), so once the cursor left it mid-press, the eventual
// mouse-up was never delivered here to end the drag. Click-to-release doesn't have that problem — it's a
// brand new, independent click, not the tail end of the same press, so it works normally as long as it
// lands anywhere on this window, not specifically back on this one button.
let moveArmed = false;
function setMoveArmed(v) { moveArmed = v; $('moveOverlay').classList.toggle('on', v); }
document.addEventListener('click', e => {
  if (!moveArmed) {
    if (e.target.closest && e.target.closest('#moveOverlay')) {
      setMoveArmed(true);
      window.ovl.cmd('pillDrag', { phase: 'start' });
    }
    return;
  }
  setMoveArmed(false);
  window.ovl.cmd('pillDrag', { phase: 'end' });
});
// Belt-and-suspenders: main.js also force-ends a drag on its own (see pillDrag() in main.js) if the window
// ever gets clamped against a display edge and the cursor carries on past it — covers both the press-and-hold
// buttons above and this one, in case a click-to-release click doesn't land on the window at all (e.g. the
// cursor ends up past the edge of this one too, on a very small window).
window.ovl.on('pillDragEnded', () => { pillDragActive = null; setMoveArmed(false); });
// Listened for on the document, not just the two buttons: since the window tracks the cursor during a drag,
// the release can land anywhere within it, not necessarily back on the exact button that was first pressed.
document.addEventListener('pointerup', () => endPillDrag(false), true);
document.addEventListener('pointercancel', () => endPillDrag(true), true);
window.addEventListener('blur', () => { endPillDrag(true); if (moveArmed) { setMoveArmed(false); window.ovl.cmd('pillDrag', { phase: 'cancel' }); } });
// quit needs two clicks, so a stray click can't close the program mid-game
let quitTimer = null;
$('quit').onclick = () => {
  const b = $('quit');
  if (b.classList.contains('confirm')) { clearTimeout(quitTimer); b.textContent = '…'; window.ovl.cmd('quit'); return; }
  b.classList.add('confirm'); b.textContent = 'Quit?';
  quitTimer = setTimeout(() => { b.classList.remove('confirm'); b.textContent = '✕'; }, 3000);
};

window.ovl.on('hover', h => { document.body.classList.toggle('hover', h); if (!h) { $('ccmenu').classList.remove('open'); $('favmenu').classList.remove('open'); } });

// ⚙ subtitle language menu
async function openCcMenu() {
  const m = $('ccmenu'); $('favmenu').classList.remove('open');
  if (m.classList.contains('open')) { m.classList.remove('open'); return; }
  m.innerHTML = '<div class="note">Loading…</div>'; m.classList.add('open');
  const r = await window.ovl.cmd('ccTracks');
  const t = (r && r.ccTracks) || { tracks: [], translations: [] }, on = r && r.captionsOn, cur = on ? t.current : null;
  m.innerHTML = '';
  const add = (cls, text, onClick, sel) => { const d = document.createElement('div'); d.className = cls + (sel ? ' sel' : ''); d.textContent = text; if (onClick) d.onclick = onClick; m.appendChild(d); };
  const pick = async (sel) => { m.classList.remove('open'); await window.ovl.cmd('ccSet', sel); };
  add('h', 'Subtitles');
  add('i', 'Off', () => pick({ off: true }), !cur);
  if (!t.tracks.length) add('note', 'This video has no subtitles.');
  t.tracks.forEach(tr => add('i', tr.label, () => pick(t.site === 'video' ? { id: tr.id, lang: tr.lang } : { lang: tr.lang, auto: tr.auto, translate: null }), cur && !cur.translate && cur.lang === tr.lang && (t.site === 'video' ? cur.id === tr.id : !!cur.auto === !!tr.auto)));
  if (t.translations && t.translations.length) {
    add('h', 'Auto-translate' + (cur ? ' (from ' + (t.tracks.find(x => x.lang === cur.lang) || {}).label + ')' : ''));
    const from = cur ? cur.lang : t.tracks[0] && t.tracks[0].lang;
    t.translations.forEach(tl => add('i', tl.label, () => pick({ lang: from, translate: tl.code }), cur && cur.translate === tl.code));
  }
}
$('ccset').onclick = openCcMenu;

// ★ favourites menu
async function openFavMenu() {
  const m = $('favmenu');
  if (m.classList.contains('open')) { m.classList.remove('open'); return; }
  $('ccmenu').classList.remove('open');
  m.innerHTML = '<div class="note">Loading…</div>'; m.classList.add('open');
  const r = await window.ovl.cmd('favState'); const st = (r && r.fav) || { favorites: [], current: null };
  m.innerHTML = '';
  const row = (cls, html, onClick) => { const d = document.createElement('div'); d.className = cls; if (typeof html === 'string') d.textContent = html; else d.appendChild(html); if (onClick) d.onclick = onClick; m.appendChild(d); return d; };
  const refresh = async () => { m.classList.remove('open'); await openFavMenu(); };
  if (st.current) {
    row('i pin', (st.current.videoPinned ? '★ Unpin this video' : '☆ Pin this video'), async () => { await window.ovl.cmd('favPin', 'video'); refresh(); });
    if (st.current.hasList) row('i pin', (st.current.playlistPinned ? '★ Unpin this playlist' : '☆ Pin this playlist'), async () => { await window.ovl.cmd('favPin', 'playlist'); refresh(); });
  }
  row('h', 'Favourites');
  if (!st.favorites.length) row('note', 'Nothing pinned yet.');
  st.favorites.forEach(f => {
    const span = document.createElement('span');
    const k = document.createElement('span'); k.className = 'k'; k.textContent = f.kind === 'playlist' ? 'PLAYLIST' : 'VIDEO';
    const t = document.createElement('span'); t.textContent = f.title;
    const x = document.createElement('span'); x.className = 'x'; x.textContent = '✕'; x.title = 'Remove from favourites';
    x.onclick = async (e) => { e.stopPropagation(); await window.ovl.cmd('favRemove', f.id); refresh(); };
    span.append(k, t, x);
    const d = row('i', span, async () => { m.classList.remove('open'); await window.ovl.cmd('favPlay', f.id); });
    d.title = f.title;
  });
}
$('fav').onclick = openFavMenu;
window.__openFavMenu = openFavMenu;
window.__openCcMenu = openCcMenu; // used by the self-test screenshot
window.ovl.on('state', render);
window.ovl.on('captions', c => $('cc').classList.toggle('on', !!c.on));
window.ovl.on('status', s => { $('status').textContent = s; setTimeout(() => { $('status').textContent = ''; }, 6000); });
window.ovl.on('ui', u => {
  document.body.classList.toggle('edit', u.editMode);
  document.body.classList.toggle('pillmode', !!u.pillMode);
  $('browserView').classList.toggle('on', !!u.focusMode); // highlights the button while focus mode is on
  if (typeof u.opacity === 'number' && document.activeElement !== $('op')) { $('op').value = Math.round(u.opacity * 100); $('opv').textContent = Math.round(u.opacity * 100) + '%'; }
  document.body.classList.toggle('nourl', !u.url);
  $('empty').style.display = u.url ? 'none' : 'flex';
  $('wv').style.visibility = u.url ? 'visible' : 'hidden';
  $('badge').textContent = u.clickThrough ? 'click-through' : ''; // only shown when click-through is on
  $('badge').style.display = u.clickThrough ? '' : 'none';
});
