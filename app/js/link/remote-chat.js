/* "מרחוק": the conversations. Sending a text or a picture (sealed, into the friend's mailbox), reading my mailbox,
   ✓ (it's on the server) and ✓✓ (it reached their phone). Each conversation is kept on this phone only; the server
   copy is deleted as soon as it's read. A message: { id, mine, ts, text | img (id of a saved picture), w, h, st }. */
(function () {
  'use strict';
  const CB = window.CB;
  const R = CB.R;
  const chats = {};          // uid → messages (loaded when needed)
  const KEEP = 600;          // messages kept per conversation
  const MAX_DOC = 900000;    // a mailbox note is at most 1 MB; the sealed picture must fit

  const key = async (c) => CB.rcrypto.shared(R.me.priv, c.pub);

  R.chat = async (uid) => {
    if (!chats[uid]) chats[uid] = (await CB.rstore.read('chat-' + uid)) || [];
    return chats[uid];
  };
  R.chatNow = (uid) => chats[uid] || null;
  const saveChat = (uid) => { const l = chats[uid]; if (l.length > KEEP) l.splice(0, l.length - KEEP); CB.rstore.write('chat-' + uid, l); };
  R.dropChat = async (uid) => {
    const l = await R.chat(uid);
    l.forEach((m) => { if (m.img) CB.rstore.delImg(m.img); });
    chats[uid] = [];
    await CB.rstore.write('chat-' + uid, [], true);
  };
  R.clearChat = R.dropChat;

  function preview(c, m) {
    c.last = { text: m.img ? '📷 תמונה' : CB.clip(m.text, 60), ts: m.ts, mine: !!m.mine };
    R.saveContacts();
  }

  async function deliver(c, m, payload) {
    const sealed = await CB.rcrypto.seal(await key(c), payload);
    if (sealed.c.length > MAX_DOC) throw Object.assign(new Error('big'), { code: 'big' });
    await R.post(c.uid, { t: 'msg', iv: sealed.iv, c: sealed.c }, m.id);
  }

  async function send(c, m, payload) {
    m.st = 'sending';
    R.changed();
    try { await deliver(c, m, payload); m.st = 'sent'; }
    catch (e) {
      // "exists": it got there the first time and only the answer was lost
      if (e.code === 'exists') m.st = 'sent';
      else { m.st = 'fail'; m.err = e.code === 'big' ? 'התמונה גדולה מדי' : ''; if (e.code !== 'big' && R.open === c.uid) CB.toast(R.why(e)); }
    }
    saveChat(c.uid);
    R.changed();
  }

  R.sendText = async (uid, text, reply) => {
    const c = R.find(uid);
    text = String(text || '').trim();
    if (!c || c.st !== 'ok' || !text) return null;
    const l = await R.chat(uid);
    const m = { id: CB.uid() + CB.rcrypto.digits(4), mine: true, ts: Date.now(), text: text.slice(0, 8000), st: 'sending' };
    if (reply) m.reply = reply;
    l.push(m);
    preview(c, m);
    saveChat(uid);
    send(c, m, { x: m.text, r: reply || null });
    return m;
  };

  /** pic: { b64 (JPEG), w, h } from CB.rimage.prepare. */
  R.sendImage = async (uid, pic, caption) => {
    const c = R.find(uid);
    if (!c || c.st !== 'ok' || !pic) return null;
    const l = await R.chat(uid);
    const m = { id: CB.uid() + CB.rcrypto.digits(4), mine: true, ts: Date.now(), img: '', w: pic.w, h: pic.h, text: String(caption || '').trim(), st: 'sending' };
    m.img = m.id;
    await CB.rstore.putImg(m.id, pic.b64);
    l.push(m);
    preview(c, m);
    saveChat(uid);
    send(c, m, { i: pic.b64, w: pic.w, h: pic.h, x: m.text || '' });
    return m;
  };

  /** Trying again after "not sent". */
  R.retry = async (uid, id) => {
    const c = R.find(uid);
    const m = (await R.chat(uid)).find((x) => x.id === id);
    if (!c || !m || m.st !== 'fail') return;
    delete m.err;
    if (m.img) {
      const b64 = await CB.rstore.getImg(m.img);
      if (!b64) { m.err = 'התמונה כבר לא בטלפון'; R.changed(); return; }
      send(c, m, { i: b64, w: m.w, h: m.h, x: m.text || '' });
    } else send(c, m, { x: m.text, r: m.reply || null });
  };

  R.deleteMsg = async (uid, id) => {
    const l = await R.chat(uid);
    const i = l.findIndex((x) => x.id === id);
    if (i < 0) return;
    if (l[i].img) CB.rstore.delImg(l[i].img);
    l.splice(i, 1);
    saveChat(uid);
    R.changed();
  };

  R.unread = () => R.contacts.reduce((n, c) => n + (c.st === 'ok' ? c.unread || 0 : 0) + (c.st === 'in' ? 1 : 0), 0);
  R.markRead = (uid) => { const c = R.find(uid); if (c && c.unread) { c.unread = 0; R.saveContacts(); R.changed(); } };

  // ---------- reading my mailbox ----------
  let checking = null;
  /** Reads what's waiting, handles it, deletes it from the server. Returns how many notes there were. */
  R.check = () => {
    if (checking) return checking;
    checking = (async () => {
      if (!R.ready()) return 0;
      const notes = await CB.cloud.list('chibarti_inbox/' + R.me.uid + '/m', 30);
      const got = {};
      let fresh = 0;
      for (const n of notes) {
        const d = Object.assign({ id: n.id }, n.data);
        try {
          if (d.t === 'msg') { if (await receive(d)) { (got[d.from] = got[d.from] || []).push(d.id); fresh++; } }
          else if (d.t === 'got') await arrived(d);
          else R.onNote(d);
        } catch (e) { console.warn('remote note', d.t, e && e.message); }
        try { await CB.cloud.del('chibarti_inbox/' + R.me.uid + '/m/' + n.id); } catch (e) { /* next time */ }
      }
      // ✓✓ for the sender: one note per friend with every id that arrived now
      Object.keys(got).forEach((uid) => R.post(uid, { t: 'got', ids: got[uid].join(',') }).catch(() => {}));
      if (notes.length) R.changed();
      if (fresh && R.onFresh) R.onFresh(fresh);
      return notes.length;
    })().then((n) => { checking = null; return n; }, (e) => { checking = null; throw e; }); // no .finally on Chrome 61
    return checking;
  };

  async function receive(d) {
    const c = R.find(d.from);
    if (!c || c.st !== 'ok' || !d.iv || !d.c) return false;   // not someone I approved: thrown away
    let p;
    try { p = await CB.rcrypto.open(await key(c), d.iv, d.c); } catch (e) { console.warn('remote: unreadable message'); return false; }
    const l = await R.chat(c.uid);
    if (l.some((x) => x.id === d.id)) return true;            // already have it (deleting failed last time)
    const m = { id: d.id, mine: false, ts: d.ts || Date.now() };
    if (p.i) { m.img = d.id; m.w = p.w; m.h = p.h; m.text = String(p.x || ''); await CB.rstore.putImg(d.id, p.i); }
    else m.text = String(p.x || '');
    if (p.r && p.r.id) m.reply = { id: String(p.r.id), text: CB.clip(p.r.text, 200), mine: !p.r.mine };
    l.push(m);
    l.sort((a, b) => a.ts - b.ts);
    c.unread = (c.unread || 0) + (R.open === c.uid ? 0 : 1);
    preview(c, m);
    saveChat(c.uid);
    return true;
  }

  async function arrived(d) {
    const c = R.find(d.from);
    if (!c) return;
    const ids = String(d.ids || '').split(',');
    const l = await R.chat(c.uid);
    let any = false;
    l.forEach((m) => { if (m.mine && ids.indexOf(m.id) >= 0 && m.st !== 'got') { m.st = 'got'; any = true; } });
    if (any) saveChat(c.uid);
  }
})();
