// HUB-Konto: Anmeldung (gleiches Konto wie im NxS-HUB) und Spielstände in der Cloud (Firestore, profiles/{uid}/games/planet-red-{slot})
const K = 'AIzaSyCiMQjFS-J8J8yQKyBiod51qoAEccQjCGM';
const DOC = 'https://firestore.googleapis.com/v1/projects/hub-infos/databases/(default)/documents/';
const ID = 'https://identitytoolkit.googleapis.com/v1/accounts:';
export const HUB_URL = 'https://niemand-nxs.github.io/HUB/';
export const SLOTS = 3;

const ld = () => { try { return JSON.parse(localStorage.getItem('nxs_auth') || 'null'); } catch { return null; } };
const sv = (a) => { try { a ? localStorage.setItem('nxs_auth', JSON.stringify(a)) : localStorage.removeItem('nxs_auth'); } catch {} };
export const account = () => { const a = ld(); return a && a.uid ? { uid: a.uid, name: a.name || 'Spieler' } : null; };
export function logout() { sv(null); try { localStorage.removeItem('nxs_name'); } catch {} }

async function token() {
  const a = ld(); if (!a) throw new Error('Nicht angemeldet.');
  if (a.idt && a.exp > Date.now() + 60000) return a.idt;
  const r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + K, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(a.rt) });
  if (!r.ok) { sv(null); throw new Error('Bitte neu anmelden.'); }
  const j = await r.json();
  a.idt = j.id_token; a.rt = j.refresh_token || a.rt; a.exp = Date.now() + (+j.expires_in || 3600) * 1000; sv(a);
  return a.idt;
}

const ERR = { INVALID_LOGIN_CREDENTIALS: 'Benutzername oder Passwort stimmt nicht.', EMAIL_NOT_FOUND: 'Benutzername oder Passwort stimmt nicht.', INVALID_PASSWORD: 'Benutzername oder Passwort stimmt nicht.', TOO_MANY_ATTEMPTS_TRY_LATER: 'Zu viele Versuche, bitte später erneut probieren.' };
export async function login(user, pw) {
  const email = user.includes('@') ? user : user.toLowerCase().replace(/[^a-z0-9._-]/g, '') + '@nxs-hub.app';
  let r; try { r = await fetch(ID + 'signInWithPassword?key=' + K, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw, returnSecureToken: true }) }); } catch { throw new Error('Keine Verbindung.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const c = ((j.error || {}).message || '').split(/[ :]/)[0]; throw new Error(ERR[c] || 'Anmeldung fehlgeschlagen' + (c ? ' (' + c + ')' : '') + '.'); }
  const name = (j.displayName || user.split('@')[0]).slice(0, 16);
  sv({ uid: j.localId, email, name, rt: j.refreshToken, idt: j.idToken, exp: Date.now() + (+j.expiresIn || 3600) * 1000 });
  try { localStorage.setItem('nxs_name', name); } catch {}
  return account();
}

// Spielstand komprimieren (gzip, wenn der Browser es kann), damit er sicher unter dem Limit von 30000 Zeichen bleibt
async function pack(str) {
  if (window.CompressionStream) {
    const buf = new Uint8Array(await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    let b = ''; for (let i = 0; i < buf.length; i += 8192) b += String.fromCharCode(...buf.subarray(i, i + 8192));
    return { z: 1, d: btoa(b) };
  }
  return { z: 0, d: btoa(unescape(encodeURIComponent(str))) };
}
async function unpack({ z, d }) {
  const bin = atob(d);
  if (!z) return decodeURIComponent(escape(bin));
  const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

async function fs(path, method = 'GET', body) {
  const t = await token();
  const r = await fetch(DOC + path + '?key=' + K, { method, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok && !(method === 'DELETE' && r.status === 404)) throw new Error('Cloud-Fehler ' + r.status + (r.status === 403 ? ' (Firestore-Regeln oder Anmeldung prüfen)' : ''));
  return r;
}
const docId = (slot) => 'planet-red-' + slot;
const val = (f) => (f ? f.stringValue ?? +(f.doubleValue ?? f.integerValue ?? 0) : undefined);

// Spielstand in die Cloud schreiben
export async function put(slot, save) {
  const a = account(); if (!a) throw new Error('Nicht angemeldet.');
  const z = await pack(JSON.stringify(save));
  const j = JSON.stringify({ name: a.name, slot, day: save.day, play: save.play || 0, energy: Math.round(save.energy || 0), ...z });
  if (j.length > 29500) throw new Error('Spielstand zu groß für die Cloud.');
  await fs(`profiles/${a.uid}/games/${docId(slot)}`, 'PATCH', { fields: { game: { stringValue: docId(slot) }, name: { stringValue: 'PLANET-RED Slot ' + slot }, j: { stringValue: j }, t: { doubleValue: save.savedAt || Date.now() } } });
}
// Kurzinfos aller Slots: { 1: {t, day, play}, ... }
export async function list() {
  const a = account(); if (!a) return {};
  const out = {};
  const r = await fs(`profiles/${a.uid}/games`); const docs = (await r.json()).documents || [];
  for (const d of docs) {
    const m = /planet-red-(\d)$/.exec(d.name); if (!m) continue;
    try { const j = JSON.parse(val(d.fields.j)); out[+m[1]] = { t: val(d.fields.t) || 0, day: j.day, play: j.play }; } catch {}
  }
  return out;
}
export async function get(slot) {
  const a = account(); if (!a) throw new Error('Nicht angemeldet.');
  const d = await (await fs(`profiles/${a.uid}/games/${docId(slot)}`)).json();
  return JSON.parse(await unpack(JSON.parse(val(d.fields.j))));
}
export async function remove(slot) { const a = account(); if (a) await fs(`profiles/${a.uid}/games/${docId(slot)}`, 'DELETE'); }
