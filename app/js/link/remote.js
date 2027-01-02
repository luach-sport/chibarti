/* "מרחוק": phones that aren't nearby, through the internet, with a permanent code (like a phone number).
   This file: who I am (code, name, keys) and the contacts (asking, approving, removing).
   The mailbox on the server (Firestore):
     chibarti_codes/{code}     { uid, name, pub }        – so a code can be found; anyone signed in may read one by its code
     chibarti_allow/{me}/from/{them} { ts }              – I agreed to hear from them (written only by me)
     chibarti_inbox/{me}/m/{id} { from, t, ts, … }        – waiting for me; only I can read and delete it
   t: req (asking to connect: n name, k public key, code) · ok (approved, same fields) · no (declined) · bye (removed)
      msg (sealed text or picture: iv, c) · got (ids that arrived, for ✓✓).
   Anyone may leave a "req"; anything else is refused by the server unless the receiver allowed the sender. */
(function () {
  'use strict';
  const CB = window.CB;
  const R = (CB.R = { me: null, contacts: [], loaded: false, net: '', busy: false });
  const listeners = [];

  R.onChange = (fn) => listeners.push(fn);
  R.changed = () => listeners.forEach((fn) => { try { fn(); } catch (e) { console.warn(e); } });
  R.ready = () => !!(R.me && R.me.code && CB.cloud.configured());
  R.find = (uid) => R.contacts.find((c) => c.uid === uid) || null;
  R.saveMe = () => CB.rstore.write('me', R.me);
  R.saveContacts = () => CB.rstore.write('contacts', R.contacts);
  R.fmtCode = (c) => String(c || '').replace(/^(\d{4})(\d{4})$/, '$1 $2');
  R.myName = () => (R.me && R.me.name) || ((CB.L().me || {}).custom || (CB.L().me || {}).name || 'הטלפון שלי');

  R.load = async () => {
    if (R.loaded) return;
    R.me = await CB.rstore.read('me');
    R.contacts = (await CB.rstore.read('contacts')) || [];
    R.loaded = true;
    if (R.me && R.me.auth) CB.cloud.useAuth(R.me.auth, (a) => { R.me.auth = a; R.saveMe(); });
    R.changed();
  };

  const why = (e) => {
    const c = e && e.code;
    if (c === 'net' || !CB.online()) return 'אין חיבור לאינטרנט. מתחברים ומנסים שוב.';
    if (c === 'off') return 'החיבור מרחוק עוד לא פעיל בגרסה הזו';
    if (c === 'denied') return 'השרת סירב. אולי החבר כבר לא מאשר הודעות ממך.';
    return 'משהו השתבש. נסו שוב בעוד רגע.';
  };
  R.why = why;

  /** First time: keys, an anonymous sign-in and a code of 8 digits that nobody else has. */
  R.setup = async (name) => {
    if (!CB.cloud.configured()) throw Object.assign(new Error('off'), { code: 'off' });
    if (!CB.rcrypto.ok()) throw new Error('crypto');
    const keys = (R.me && R.me.priv) ? { priv: R.me.priv, pub: R.me.pub } : await CB.rcrypto.newKeys();
    R.me = Object.assign(R.me || {}, { priv: keys.priv, pub: keys.pub, name: (name || R.myName()).slice(0, 40) });
    CB.cloud.useAuth(R.me.auth, (a) => { R.me.auth = a; R.saveMe(); });
    const uid = await CB.cloud.signIn();
    R.me.uid = uid;
    for (let i = 0; i < 6 && !R.me.code; i++) {
      const code = CB.rcrypto.digits(8);
      try { await CB.cloud.create('chibarti_codes', code, { uid, name: R.me.name, pub: R.me.pub, ts: Date.now() }); R.me.code = code; } catch (e) { if (e.code !== 'exists') throw e; }
    }
    if (!R.me.code) throw new Error('no code');
    await CB.rstore.write('me', R.me, true);
    R.changed();
  };

  R.rename = async (name) => {
    name = String(name || '').trim().slice(0, 40);
    if (!name || !R.me) return;
    R.me.name = name;
    R.saveMe();
    R.changed();
    await CB.cloud.put('chibarti_codes/' + R.me.code, { uid: R.me.uid, name, pub: R.me.pub, ts: Date.now() });
    // the people I talk with see the new name the next time they hear from me (the "ok" carries it)
    await Promise.all(R.contacts.filter((c) => c.st === 'ok').map((c) => R.post(c.uid, { t: 'ok', n: name, k: R.me.pub, code: R.me.code }).catch(() => {})));
  };

  /** Leaves a note in someone's mailbox. */
  R.post = (to, fields, id) => CB.cloud.create('chibarti_inbox/' + to + '/m', id || CB.uid() + CB.rcrypto.digits(4), Object.assign({ from: R.me.uid, ts: Date.now() }, fields));
  const allow = (uid) => CB.cloud.put('chibarti_allow/' + R.me.uid + '/from/' + uid, { ts: Date.now() });

  /** Adding a friend by their code: they get a request and approve it on their phone. */
  R.add = async (code) => {
    code = String(code || '').replace(/\D/g, '');
    if (code.length !== 8) return { error: 'הקוד הוא 8 ספרות' };
    if (code === R.me.code) return { error: 'זה הקוד של הטלפון הזה. צריך את הקוד של החבר.' };
    let doc;
    try { doc = await CB.cloud.get('chibarti_codes/' + code); } catch (e) { return { error: why(e) }; }
    if (!doc || !doc.uid || !doc.pub) return { error: 'אין טלפון עם הקוד הזה. כדאי לבדוק את הספרות.' };
    const had = R.find(doc.uid);
    if (had && had.st === 'ok') return { error: CB.pre('כבר מחוברים עם ', had.name), uid: had.uid };
    try {
      await allow(doc.uid);
      await R.post(doc.uid, { t: 'req', n: R.myName(), k: R.me.pub, code: R.me.code });
    } catch (e) { return { error: why(e) }; }
    const c = had || { uid: doc.uid, at: Date.now() };
    Object.assign(c, { name: doc.name || 'חבר', code, pub: doc.pub, st: had && had.st === 'in' ? 'ok' : 'out' });
    if (!had) R.contacts.unshift(c);
    R.saveContacts();
    R.changed();
    return { ok: true, uid: c.uid };
  };

  R.accept = async (uid) => {
    const c = R.find(uid);
    if (!c) return false;
    try { await allow(uid); await R.post(uid, { t: 'ok', n: R.myName(), k: R.me.pub, code: R.me.code }); } catch (e) { CB.toast(why(e)); return false; }
    c.st = 'ok'; c.at = Date.now();
    R.saveContacts();
    R.changed();
    return true;
  };

  R.decline = async (uid) => {
    const c = R.find(uid);
    if (!c) return;
    R.contacts = R.contacts.filter((x) => x.uid !== uid);
    R.saveContacts();
    R.changed();
    try { await R.post(uid, { t: 'no' }); } catch (e) { /* they'll just keep waiting */ }
  };

  /** Removing a contact: they can't write any more, and the conversation is deleted from this phone. */
  R.remove = async (uid) => {
    const c = R.find(uid);
    if (!c) return;
    if (c.st === 'ok') { try { await R.post(uid, { t: 'bye' }); } catch (e) { /* fine */ } }
    try { await CB.cloud.del('chibarti_allow/' + R.me.uid + '/from/' + uid); } catch (e) { /* stays harmless: we ignore them */ }
    R.contacts = R.contacts.filter((x) => x.uid !== uid);
    R.saveContacts();
    if (R.dropChat) await R.dropChat(uid);
    R.changed();
  };

  // A note about a contact arrived (requests and answers). Messages are in remote-chat.js.
  R.onNote = (d) => {
    let c = R.find(d.from);
    if (d.t === 'req' || d.t === 'ok') {
      if (!d.k) return;
      if (d.t === 'ok' && !c) return; // an answer to something I never asked
      if (!c) { c = { uid: d.from, at: d.ts || Date.now(), st: 'in' }; R.contacts.unshift(c); }
      const was = c.st;
      Object.assign(c, { name: CB.clip(d.n || c.name || 'חבר', 40), pub: d.k, code: d.code || c.code });
      if (d.t === 'ok' && was === 'out') { c.st = 'ok'; c.at = Date.now(); CB.toast(c.name + ' אישר. אפשר לכתוב.'); }
      // they asked me while I had asked them (or we were connected and they added me again): that's a yes both ways
      if (d.t === 'req' && (was === 'out' || was === 'ok' || was === 'gone')) { R.accept(c.uid); }
      else if (d.t === 'req' && was === 'in') { /* the same request again */ }
      else if (d.t === 'req') CB.toast(c.name + ' רוצה להתחבר אליך מרחוק', 3500);
      R.saveContacts();
    } else if (d.t === 'no' && c && c.st === 'out') {
      R.contacts = R.contacts.filter((x) => x.uid !== c.uid);
      CB.toast(c.name + ' לא אישר את החיבור');
      R.saveContacts();
    } else if (d.t === 'bye' && c) {
      c.st = 'gone';
      R.saveContacts();
    }
  };
})();
