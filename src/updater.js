// Update checker and installer. Talks only to GitHub Releases of this project, never runs anything it could not verify.
// Pure helpers are exported on their own so they can be tested without Electron or the network.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const REPO = 'Zulhardy/overlay-video-player';
const API_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
const DOWNLOAD_PREFIX = `https://github.com/${REPO}/releases/download/`;
const RELEASE_PREFIX = `https://github.com/${REPO}/releases/`;
const ASSET_RE = /^ovp-setup-.+\.exe$/i;
const INSTALLER_ARGS = ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CLOSEAPPLICATIONS'];
const MIN_STARTUP_GAP_MS = 60 * 60 * 1000; // a startup check is skipped if the last check was less than an hour ago

// "v2.10.0" -> [2, 10, 0]. Returns null if it is not a version number. A "-beta" style suffix marks a pre-release.
function parseVersion(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(String(v ?? '').trim());
  return m ? { nums: [+m[1], +m[2], +m[3]], pre: m[4] || '' } : null;
}
// -1 if a is older than b, 0 if equal, 1 if newer, null if either is not a version.
function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x.nums[i] !== y.nums[i]) return x.nums[i] < y.nums[i] ? -1 : 1;
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1; // 2.2.0 is newer than 2.2.0-beta
  if (!y.pre) return -1;
  return x.pre < y.pre ? -1 : 1;
}

// Turns the GitHub API answer into what the page shows. Returns null for drafts, pre-releases and tags that are not versions.
function parseRelease(json) {
  if (!json || json.draft || json.prerelease || !parseVersion(json.tag_name)) return null;
  const asset = (json.assets || []).find(a => a && ASSET_RE.test(a.name || '') && String(a.browser_download_url || '').startsWith(DOWNLOAD_PREFIX));
  const digest = asset && /^sha256:([0-9a-f]{64})$/i.exec(asset.digest || '');
  return {
    version: json.tag_name.replace(/^v/, ''),
    name: json.name || json.tag_name,
    date: json.published_at || json.created_at || null,
    notes: String(json.body || ''),
    pageUrl: String(json.html_url || '').startsWith(RELEASE_PREFIX) ? json.html_url : RELEASE_PREFIX,
    asset: asset ? { name: asset.name, url: asset.browser_download_url, size: asset.size || 0, sha256: digest ? digest[1].toLowerCase() : null } : null
  };
}

// Release notes are plain text on the page; this only tidies the markdown a little so it reads well.
function notesToText(md) {
  return String(md || '').replace(/\r\n?/g, '\n')
    .replace(/^#{1,6}\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`\n]+)`/g, '$1')
    .replace(/^[ \t]*(?:[-*]|\d+\.)[ \t]+/gm, '- ').replace(/\n{3,}/g, '\n\n').trim();
}

// One command line: wait briefly for the overlay to close, run the installer silently, then (optionally) start the program again.
function buildInstallCommand(installer, programExe, relaunch) {
  const run = `"${installer}" ${INSTALLER_ARGS.join(' ')}`;
  const inner = `ping -n 3 127.0.0.1 >nul && ${run}` + (relaunch ? ` && start "" "${programExe}"` : '');
  return { file: 'cmd.exe', args: ['/d', '/s', '/c', `"${inner}"`] };
}

function createUpdater({ currentVersion, fetchImpl = globalThis.fetch, dir = path.join(os.tmpdir(), 'ovp-update'), log = () => {}, onState = () => {}, now = () => Date.now() }) {
  const state = { status: 'idle', current: currentVersion, release: null, progress: 0, error: '', lastChecked: 0, downloaded: '' };
  const set = (patch) => { Object.assign(state, patch); onState({ ...state }); };
  const fail = (e, what) => { log(`update ${what} failed:`, String(e && e.message || e)); set({ status: 'error', error: what === 'check' ? "Couldn't check for updates. Check your internet connection and try again." : (e && e.userMessage) || "Couldn't download the update. Try again." }); };
  let busy = false;

  async function check() {
    if (busy || state.status === 'downloading') return state;
    busy = true; set({ status: 'checking', error: '' });
    try {
      const res = await fetchImpl(API_URL, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'OverlayVideoPlayer-Updater' }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error('GitHub answered ' + res.status);
      const release = parseRelease(await res.json());
      if (!release) throw new Error('no usable release found');
      const newer = compareVersions(release.version, currentVersion) === 1;
      set({ status: newer ? 'available' : 'uptodate', release, lastChecked: now(), downloaded: '', progress: 0 });
    } catch (e) { fail(e, 'check'); }
    finally { busy = false; }
    return state;
  }

  // Downloads the installer next to a SHA-256 check. A file that does not match is deleted and never run.
  async function download() {
    const a = state.release && state.release.asset;
    if (state.status !== 'available' || busy) return state;
    if (!a || !a.sha256) { set({ status: 'error', error: 'This release has no installer that can be checked. Get it from the release page instead.' }); return state; }
    if (!a.url.startsWith(DOWNLOAD_PREFIX) || !ASSET_RE.test(a.name)) { set({ status: 'error', error: 'This release has no installer from the expected place.' }); return state; }
    busy = true; set({ status: 'downloading', progress: 0, error: '' });
    const file = path.join(dir, a.name);
    try {
      fs.mkdirSync(dir, { recursive: true });
      const res = await fetchImpl(a.url, { headers: { 'User-Agent': 'OverlayVideoPlayer-Updater' }, signal: AbortSignal.timeout(10 * 60 * 1000) });
      if (!res.ok || !res.body) throw new Error('download answered ' + res.status);
      const total = Number(res.headers.get('content-length')) || a.size || 0;
      const hash = crypto.createHash('sha256'), out = fs.createWriteStream(file);
      let got = 0, last = 0;
      try {
        for await (const chunk of res.body) {
          hash.update(chunk); got += chunk.length;
          if (!out.write(chunk)) await new Promise(r => out.once('drain', r));
          if (total && now() - last > 250) { last = now(); set({ progress: Math.min(0.99, got / total) }); }
        }
      } finally { await new Promise(r => out.end(r)); }
      if (hash.digest('hex') !== a.sha256) { const e = new Error('SHA-256 does not match'); e.userMessage = "The download didn't match the published checksum, so it was discarded. Try again later."; throw e; }
      set({ status: 'ready', progress: 1, downloaded: file });
    } catch (e) { try { fs.rmSync(file, { force: true }); } catch {} fail(e, 'download'); }
    finally { busy = false; }
    return state;
  }

  return { state, check, download, parseRelease, MIN_STARTUP_GAP_MS };
}

module.exports = { createUpdater, parseVersion, compareVersions, parseRelease, notesToText, buildInstallCommand, MIN_STARTUP_GAP_MS, REPO };
