/* "מרחוק": the buttons. */
(function () {
  'use strict';
  const CB = window.CB;
  const A = CB.A;
  const R = CB.R;
  const ui = CB.ui;

  const uidOf = (el) => (el && el.dataset && el.dataset.uid) || (CB.view() && CB.view().uid) || '';

  A['r-setup'] = async () => {
    if (R.busy) return;
    if (!CB.online()) { CB.toast('צריך אינטרנט כדי לקבל קוד'); return; }
    R.busy = true; CB.refresh();
    try { await R.setup(); CB.haptic(); R.poke(); }
    catch (e) { CB.toast(e && e.message === 'crypto' ? 'הטלפון הזה ישן מדי להצפנה שהחיבור מרחוק צריך' : R.why(e), 4000); }
    R.busy = false;
    CB.refresh();
  };

  const shareText = () => 'הקוד שלי בחיברתי: ' + R.fmtCode(R.me.code) + '\nמוסיפים אותי בלשונית "מרחוק" ← "הוספת חבר".\nלהורדת חיברתי (חינם): ' + CB.SITE_URL;
  A['r-share-code'] = () => CB.shareText(shareText(), 'הקוד שלי בחיברתי');
  A['r-copy-code'] = async () => { const ok = await CB.writeClipboard(R.me.code); CB.toast(ok ? 'הקוד הועתק' : 'לא הצלחתי להעתיק'); };

  A['r-paste-code'] = async () => {
    const t = CB.readClipboard ? await CB.readClipboard() : '';
    const m = String(t || '').replace(/\s/g, '').match(/\d{8}/);
    if (!m) { CB.toast('בלוח אין קוד של 8 ספרות'); return; }
    ui.form.code = m[0].replace(/^(\d{4})/, '$1 ');
    CB.renderSheet();
  };
  A['r-add-go'] = async () => {
    if (ui.form.busy) return;
    const input = document.getElementById('rcode');
    if (input) ui.form.code = input.value;
    ui.form.busy = true; ui.form.err = ''; CB.renderSheet();
    const r = await R.add(ui.form.code);
    ui.form.busy = false;
    if (r.ok) { CB.closeSheet(); CB.toast('הבקשה נשלחה. כשהחבר יאשר, הוא יופיע כאן.', 3500); CB.refresh(); return; }
    ui.form.err = r.error;
    if (CB.sheetIs('r-add')) CB.renderSheet();
  };

  A['r-name-save'] = async () => {
    const name = String(ui.form.name || '').trim();
    if (!name) { CB.toast('צריך שם'); return; }
    CB.closeSheet();
    try { await R.rename(name); CB.toast('השם נשמר'); } catch (e) { CB.toast(R.why(e)); }
  };

  A['r-accept'] = async (el) => { CB.haptic(); if (await R.accept(uidOf(el))) CB.toast('מחוברים. אפשר לכתוב.'); CB.refresh(); };
  A['r-decline'] = (el) => { const c = R.find(uidOf(el)); if (!c) return; CB.confirm('לדחות את הבקשה?', c.name + ' לא יוכל לשלוח לך הודעות.', 'דחייה', () => R.decline(c.uid), true); };

  A['r-open'] = (el) => {
    const c = R.find(uidOf(el));
    if (!c) return;
    CB.haptic();
    CB.pushView({ name: 'rchat', uid: c.uid });
  };

  A['r-send'] = async () => {
    const t = document.getElementById('rcomposer');
    if (!t) return;
    const text = t.value.trim();
    if (!text) return;
    const m = await R.sendText(uidOf(), text);
    if (!m) return;
    t.value = ''; if (ui.rdraft) ui.rdraft[uidOf()] = ''; CB.growComposer(t); t.focus();
    CB.refresh();
    window.scrollTo(0, document.body.scrollHeight);
  };

  A['r-pick-img'] = () => { const f = document.getElementById('rfile'); if (f) f.click(); };
  A['r-send-img'] = async (file) => {
    const uid = uidOf();
    CB.toast('מכין את התמונה…', 4000);
    let pic;
    try { pic = await CB.rimage.prepare(file); }
    catch (e) { CB.toast('לא הצלחתי לפתוח את התמונה הזו'); return; }
    const t = CB.$('#toast-root'); if (t) t.innerHTML = '';
    await R.sendImage(uid, pic);
    CB.refresh();
    window.scrollTo(0, document.body.scrollHeight);
  };

  A['r-retry'] = (el) => R.retry(uidOf(), el.dataset.id);
  A['r-copy'] = async (el) => {
    const m = (R.chatNow(uidOf()) || []).find((x) => x.id === el.dataset.id);
    if (!m) return;
    const ok = await CB.writeClipboard(m.text);
    CB.toast(ok ? 'הועתק' : 'לא הצלחתי להעתיק');
  };
  A['r-view-img'] = (el) => CB.openSheet('r-img', { id: el.dataset.id });
  A['r-share-img'] = async (el) => {
    const b64 = await CB.rstore.getImg(el.dataset.id);
    if (!b64) return;
    try {
      const path = 'share/chibarti-' + el.dataset.id.slice(0, 10) + '.jpg';
      await CB.callRaw('Filesystem', 'writeFile', { path, data: b64, directory: 'CACHE', recursive: true });
      const uri = (await CB.callRaw('Filesystem', 'getUri', { path, directory: 'CACHE' })).uri;
      await CB.callRaw('Share', 'share', { files: [uri], dialogTitle: 'שמירה או שליחה' });
    } catch (e) { if (!/cancel/i.test(String(e && (e.message || e)))) CB.toast('לא הצלחתי לפתוח את השיתוף'); }
  };

  A['r-clear'] = () => {
    const uid = uidOf();
    CB.closeSheet();
    CB.confirm('למחוק את ההודעות?', 'ההודעות והתמונות יימחקו מהטלפון הזה בלבד.', 'מחיקה', async () => { await R.clearChat(uid); const c = R.find(uid); if (c) { c.last = null; R.saveContacts(); } CB.render('none'); }, true);
  };
  A['r-remove'] = () => {
    const c = R.find(uidOf());
    CB.closeSheet();
    if (!c) return;
    CB.confirm('להסיר את ' + c.name + '?', 'הוא לא יוכל לשלוח לך יותר, וההודעות איתו יימחקו מהטלפון הזה. אפשר להוסיף אותו שוב לפי הקוד.', 'הסרה', async () => { await R.remove(c.uid); ui.stack = []; CB.render(); }, true);
  };

  // the screen follows what happens: a new message, a request, an answer
  R.onChange(() => {
    const n = CB.screenName();
    if (n === 'remote' || n === 'rchat') CB.refresh(); else CB.tabBadges();
  });
  R.onFresh = (n) => {
    const n2 = CB.screenName();
    if (n2 === 'rchat' || n2 === 'remote') return;
    const c = R.contacts.find((x) => x.unread);
    if (c) CB.toast((n > 1 ? n + ' הודעות חדשות' : 'הודעה חדשה') + ' מ' + c.name + ' בלשונית "מרחוק"', 3200);
  };
})();
