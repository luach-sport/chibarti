/* The internet part of "מרחוק" (remote): Google Firebase, reached with plain web requests (no SDK).
   - Sign-in: an anonymous Firebase account per phone (no e-mail, no Google account), kept with its refresh token.
   - Firestore: a few small documents (a phone's code, who may write to whom, a mailbox of waiting messages).
   Everything inside a message is sealed on the phone (js/link/remote-crypto.js), so the server only sees who
   writes to whom and when. Nothing else from the app ever goes through here.
   In a browser without a project (the site's screenshots, the tests) CB.cloud.memory() swaps in a pretend server. */
(function () {
  'use strict';
  const CB = window.CB;

  const C = (CB.cloud = {});
  let auth = null;          // { uid, idToken, refresh, exp }
  let saveAuth = () => {};
  let mem = null;            // the pretend server: path → fields

  C.configured = () => !!mem || !!(CB.CLOUD && CB.CLOUD.apiKey && CB.CLOUD.projectId);
  C.uid = () => (auth ? auth.uid : '');
  C.useAuth = (a, onSave) => { auth = a && a.uid ? a : null; saveAuth = onSave || (() => {}); };

  // ---------- values: Firestore's typed fields ⇄ a flat object ----------
  const enc = (o) => {
    const f = {};
    Object.keys(o).forEach((k) => {
      const v = o[k];
      if (v == null) return;
      if (typeof v === 'boolean') f[k] = { booleanValue: v };
      else if (typeof v === 'number') f[k] = Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
      else f[k] = { stringValue: String(v) };
    });
    return { fields: f };
  };
  const dec = (doc) => {
    const o = {};
    const f = (doc && doc.fields) || {};
    Object.keys(f).forEach((k) => {
      const v = f[k];
      if ('stringValue' in v) o[k] = v.stringValue;
      else if ('integerValue' in v) o[k] = Number(v.integerValue);
      else if ('doubleValue' in v) o[k] = v.doubleValue;
      else if ('booleanValue' in v) o[k] = v.booleanValue;
    });
    return o;
  };
  C.enc = enc; C.dec = dec;

  const err = (code, msg) => { const e = new Error(msg || code); e.code = code; return e; };

  // ---------- signing in ----------
  async function signUp() {
    const r = await CB.http('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + CB.CLOUD.apiKey, { method: 'POST', data: { returnSecureToken: true } });
    if (!r.ok || !r.data || !r.data.idToken) throw err(r.status ? 'auth' : 'net', 'signUp ' + r.status);
    auth = { uid: r.data.localId, idToken: r.data.idToken, refresh: r.data.refreshToken, exp: Date.now() + (Number(r.data.expiresIn) || 3600) * 1000 };
    saveAuth(auth);
  }
  async function refresh() {
    const r = await CB.http('https://securetoken.googleapis.com/v1/token?key=' + CB.CLOUD.apiKey, { method: 'POST', data: { grant_type: 'refresh_token', refresh_token: auth.refresh } });
    if (r.status === 400) throw err('auth-lost', 'refresh refused');
    if (!r.ok || !r.data || !r.data.id_token) throw err('net', 'refresh ' + r.status);
    auth = { uid: r.data.user_id || auth.uid, idToken: r.data.id_token, refresh: r.data.refresh_token || auth.refresh, exp: Date.now() + (Number(r.data.expires_in) || 3600) * 1000 };
    saveAuth(auth);
  }
  /** A valid sign-in: the saved one, refreshed when it's close to expiring, or a new anonymous account. */
  C.signIn = async () => {
    if (mem) { if (!auth) { auth = { uid: 'u' + CB.uid(), idToken: 'x', refresh: 'x', exp: 9e15 }; saveAuth(auth); } return auth.uid; }
    if (!C.configured()) throw err('off');
    if (!auth) await signUp();
    else if (auth.exp - Date.now() < 120000) await refresh();
    return auth.uid;
  };

  // ---------- documents ----------
  const base = () => 'https://firestore.googleapis.com/v1/projects/' + CB.CLOUD.projectId + '/databases/(default)/documents/';
  async function req(method, path, data) {
    await C.signIn();
    const r = await CB.http(base() + path, { method, data, headers: { Authorization: 'Bearer ' + auth.idToken }, timeout: 20000 });
    if (r.status === 401) { auth.exp = 0; await C.signIn(); return CB.http(base() + path, { method, data, headers: { Authorization: 'Bearer ' + auth.idToken }, timeout: 20000 }); }
    return r;
  }
  const fail = (r) => {
    if (!r.status) return err('net');
    if (r.status === 403) return err('denied');
    if (r.status === 409) return err('exists');
    if (r.status === 404) return err('missing');
    return err('server', 'status ' + r.status);
  };

  /** One document, or null when it isn't there. */
  C.get = async (path) => {
    if (mem) return mem[path] ? CB.copy(mem[path]) : null;
    const r = await req('GET', path);
    if (r.status === 404) return null;
    if (!r.ok) throw fail(r);
    return dec(r.data);
  };
  /** A new document with a chosen id; fails with code "exists" if it's already there. */
  C.create = async (coll, id, obj) => {
    if (mem) { const p = coll + '/' + id; if (mem[p]) throw err('exists'); if (mem.__deny && mem.__deny(p, obj)) throw err('denied'); mem[p] = CB.copy(obj); return; }
    const r = await req('POST', coll + '?documentId=' + encodeURIComponent(id), enc(obj));
    if (!r.ok) throw fail(r);
  };
  /** Write a whole document (new or replacing). */
  C.put = async (path, obj) => {
    if (mem) { mem[path] = CB.copy(obj); return; }
    const r = await req('PATCH', path, enc(obj));
    if (!r.ok) throw fail(r);
  };
  C.del = async (path) => {
    if (mem) { delete mem[path]; return; }
    const r = await req('DELETE', path);
    if (!r.ok && r.status !== 404) throw fail(r);
  };
  /** The documents directly in a collection (oldest first, up to n). */
  C.list = async (coll, n) => {
    if (mem) {
      return Object.keys(mem).filter((p) => p.indexOf(coll + '/') === 0 && p.slice(coll.length + 1).indexOf('/') < 0)
        .map((p) => ({ id: p.slice(coll.length + 1), data: CB.copy(mem[p]) }))
        .sort((a, b) => (a.data.ts || 0) - (b.data.ts || 0)).slice(0, n || 30);
    }
    const r = await req('GET', coll + '?pageSize=' + (n || 30));
    if (!r.ok) throw fail(r);
    return ((r.data && r.data.documents) || []).map((d) => ({ id: d.name.slice(d.name.lastIndexOf('/') + 1), data: dec(d) }))
      .sort((a, b) => (a.data.ts || 0) - (b.data.ts || 0));
  };

  /** The pretend server for the browser (tests, screenshots). */
  C.memory = () => { mem = mem || {}; auth = null; return mem; };
})();
