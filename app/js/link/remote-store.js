/* Where "מרחוק" keeps its things on the phone: who I am (code, keys, sign-in), the contacts, each conversation,
   and the pictures. Files in the app's private folder (chibarti/remote/…); in a browser, memory + localStorage. */
(function () {
  'use strict';
  const CB = window.CB;
  const DIR = 'DATA';
  const ROOT = 'chibarti/remote/';
  const S = (CB.rstore = {});
  const pending = {}, timers = {};
  const mem = {};

  S.read = async (name) => {
    if (name in pending) return CB.copy(pending[name]);
    if (!CB.isNative()) {
      if (name in mem) return CB.copy(mem[name]);
      try { const raw = localStorage.getItem('chibarti.remote.' + name); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
    }
    try {
      const r = await CB.callRaw('Filesystem', 'readFile', { path: ROOT + name + '.json', directory: DIR, encoding: 'utf8' });
      return r && r.data ? JSON.parse(r.data) : null;
    } catch (e) { return null; }
  };

  async function write(name) {
    const obj = pending[name];
    delete pending[name];
    if (!CB.isNative()) {
      mem[name] = CB.copy(obj);
      try { localStorage.setItem('chibarti.remote.' + name, JSON.stringify(obj)); } catch (e) { /* full: memory only */ }
      return;
    }
    try {
      await CB.callRaw('Filesystem', 'writeFile', { path: ROOT + name + '.json', data: JSON.stringify(obj), directory: DIR, encoding: 'utf8', recursive: true });
    } catch (e) { console.warn('remote save', name, e && e.message); }
  }
  /** Saves soon (several changes in a row become one write). */
  S.write = (name, obj, now) => {
    pending[name] = obj;
    clearTimeout(timers[name]);
    if (now) return write(name);
    timers[name] = setTimeout(() => write(name), 250);
    return Promise.resolve();
  };
  S.flush = () => Promise.all(Object.keys(pending).map((n) => { clearTimeout(timers[n]); return write(n); }));

  // ---------- pictures (base64 JPEG) ----------
  const imgs = {};
  S.putImg = async (id, b64) => {
    imgs[id] = b64;
    if (!CB.isNative()) return;
    try { await CB.callRaw('Filesystem', 'writeFile', { path: ROOT + 'img/' + id + '.jpg', data: b64, directory: DIR, recursive: true }); } catch (e) { console.warn('remote img', e && e.message); }
  };
  S.getImg = async (id) => {
    if (imgs[id]) return imgs[id];
    if (!CB.isNative()) return null;
    try { const r = await CB.callRaw('Filesystem', 'readFile', { path: ROOT + 'img/' + id + '.jpg', directory: DIR }); if (r && r.data) { imgs[id] = r.data; return r.data; } } catch (e) { /* gone */ }
    return null;
  };
  S.delImg = async (id) => {
    delete imgs[id];
    if (!CB.isNative()) return;
    try { await CB.callRaw('Filesystem', 'deleteFile', { path: ROOT + 'img/' + id + '.jpg', directory: DIR }); } catch (e) { /* gone */ }
  };
  S.imgUri = async (id) => {
    if (!CB.isNative()) return null;
    try { return (await CB.callRaw('Filesystem', 'getUri', { path: ROOT + 'img/' + id + '.jpg', directory: DIR })).uri; } catch (e) { return null; }
  };
  S.clearMemory = () => { Object.keys(mem).forEach((k) => delete mem[k]); Object.keys(imgs).forEach((k) => delete imgs[k]); };
})();
