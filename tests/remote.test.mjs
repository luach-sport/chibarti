// The "מרחוק" tab in a phone-sized browser, against the pretend server (CB.cloud.memory()) that keeps the same
// paths as Firestore and refuses what the real rules refuse. Friends are played by the test: their own keys,
// sealed messages put straight into the mailbox, and the notes this phone leaves them read back and opened.
// Run: python3 -m http.server 8765 --directory www   then   node tests/remote.test.mjs
import { createRequire } from 'node:module';
const require = createRequire(process.env.PW_FROM || '/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:8765/index.html';
let failed = 0, passed = 0;
const ok = (cond, name, extra) => { if (cond) passed++; else { failed++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const page = await (await browser.newContext({ viewport: { width: 320, height: 640 }, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })).newPage();
page.setDefaultTimeout(6000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(BASE);
await page.waitForTimeout(800);
const ev = (f, a) => page.evaluate(f, a);
const noSideScroll = (name) => ev(() => document.documentElement.scrollWidth <= window.innerWidth + 1).then((v) => ok(v, 'fits 320px: ' + name));

// the pretend server refuses what firebase/firestore.rules refuse
await ev(() => {
  const K = window.__chibarti.CB, mem = K.cloud.memory();
  mem.__deny = (p, o) => {
    const m = p.match(/^chibarti_inbox\/([^/]+)\/m\//);
    return !!m && o.t !== 'req' && !mem['chibarti_allow/' + m[1] + '/from/' + o.from];
  };
  // a friend: own keys, own code
  window.friend = async (name, code) => {
    const keys = await K.rcrypto.newKeys();
    const f = { uid: 'f-' + code, name, code, keys };
    mem['chibarti_codes/' + code] = { uid: f.uid, name, pub: keys.pub, ts: 1 };
    return f;
  };
  window.box = (uid) => Object.keys(mem).filter((p) => p.indexOf('chibarti_inbox/' + uid + '/m/') === 0).map((p) => Object.assign({ id: p.split('/').pop() }, mem[p]));
});

// ---------- the tab before a code ----------
const tabs = await ev(() => document.querySelectorAll('#tabs button[data-tab]').length);
ok(tabs === 6, 'six tabs at the bottom', tabs);
await page.click('#tabs button[data-tab="remote"]');
await page.waitForTimeout(300);
ok(await ev(() => !!document.querySelector('[data-action="r-setup"]')), 'start button before there is a code');
ok(await ev(() => document.querySelectorAll('.r-step').length === 3), 'how it works: 3 steps');
await noSideScroll('remote, new');
await noSideScroll('tab bar with 6 tabs');

// ---------- getting a code ----------
await page.click('[data-action="r-setup"]');
await page.waitForFunction(() => window.__chibarti.CB.R.ready());
const me = await ev(() => { const R = window.__chibarti.CB.R; return { code: R.me.code, uid: R.me.uid, shown: document.querySelector('.r-me .code').textContent }; });
ok(/^[1-9]\d{7}$/.test(me.code), 'an 8-digit code', me.code);
ok(me.shown.replace(/\s/g, '') === me.code && /\d{4} \d{4}/.test(me.shown), 'code shown as 1234 5678', me.shown);
ok(await ev((c) => !!window.__chibarti.CB.cloud.memory()['chibarti_codes/' + c], me.code), 'code saved on the server');
await noSideScroll('remote, with code');

// ---------- adding a friend by code ----------
await ev(() => window.friend('דני', '55556666').then((f) => { window.dani = f; }));
await page.click('[data-action="open-sheet"][data-sheet="r-add"]');
await page.fill('#rcode', '1234');
await page.click('[data-action="r-add-go"]');
await page.waitForTimeout(200);
ok(((await ev(() => (document.querySelector('.sheet .notice') || {}).textContent)) || '').includes('8 ספרות'), 'short code refused');
await page.fill('#rcode', '1111 2222');
await page.click('[data-action="r-add-go"]');
await page.waitForTimeout(300);
ok(((await ev(() => (document.querySelector('.sheet .notice') || {}).textContent)) || '').includes('אין טלפון'), 'unknown code: clear message');
await page.fill('#rcode', '5555 6666');
await page.click('[data-action="r-add-go"]');
await page.waitForTimeout(400);
const asked = await ev(() => ({ sheet: window.__chibarti.CB.ui.sheet, c: window.__chibarti.CB.R.find(window.dani.uid), box: window.box(window.dani.uid) }));
ok(!asked.sheet && asked.c && asked.c.st === 'out', 'friend added, waiting', asked.c);
ok(asked.box.length === 1 && asked.box[0].t === 'req' && asked.box[0].k && asked.box[0].code === me.code, 'request in the friend\'s mailbox', asked.box);
ok(await ev(() => document.body.textContent.includes('ממתין לאישור')), 'shown as waiting');

// the friend approves: allows me and answers "ok"
await ev(async (meUid) => {
  const K = window.__chibarti.CB, mem = K.cloud.memory(), d = window.dani;
  mem['chibarti_allow/' + d.uid + '/from/' + meUid] = { ts: 1 };
  mem['chibarti_inbox/' + meUid + '/m/ok1'] = { from: d.uid, t: 'ok', ts: Date.now(), n: 'דני', k: d.keys.pub, code: d.code };
  await K.R.check();
}, me.uid);
ok(await ev(() => window.__chibarti.CB.R.find(window.dani.uid).st) === 'ok', 'friend approved → connected');
ok(await ev((u) => window.box(u).length, me.uid) === 0, 'my mailbox emptied after reading');

// ---------- a sealed message from the friend ----------
await ev(async (meUid) => {
  const K = window.__chibarti.CB, mem = K.cloud.memory(), d = window.dani;
  const key = await K.rcrypto.shared(d.keys.priv, K.R.me.pub);
  const s = await K.rcrypto.seal(key, { x: 'שלום מדני! https://example.org' });
  mem['chibarti_inbox/' + meUid + '/m/msg1'] = { from: d.uid, t: 'msg', ts: Date.now(), iv: s.iv, c: s.c };
  // and one from a stranger who was never approved: thrown away
  const st = await K.rcrypto.newKeys();
  const k2 = await K.rcrypto.shared(st.priv, K.R.me.pub);
  const s2 = await K.rcrypto.seal(k2, { x: 'spam' });
  mem['chibarti_inbox/' + meUid + '/m/spam'] = { from: 'stranger', t: 'msg', ts: Date.now(), iv: s2.iv, c: s2.c };
  await K.R.check();
}, me.uid);
const got = await ev(() => { const K = window.__chibarti.CB, c = K.R.find(window.dani.uid); return { unread: c.unread, last: c.last, list: K.R.chatNow(c.uid), dot: document.querySelector('#tabs button[data-tab="remote"] .dot').classList.contains('on'), row: document.querySelector('.r-contact .r-unread') && document.querySelector('.r-contact .r-unread').textContent }; });
ok(got.list && got.list.length === 1 && got.list[0].text.indexOf('שלום מדני') === 0, 'message opened', got.list);
ok(got.unread === 1 && got.row === '1', 'unread count on the friend', got);
ok(!(await ev(() => (window.__chibarti.CB.R.chatNow('stranger') || []).length)), 'stranger\'s message thrown away');
const receipt = await ev(() => window.box(window.dani.uid).filter((n) => n.t === 'got'));
ok(receipt.length === 1 && receipt[0].ids === 'msg1', '✓✓ note sent back', receipt);

// ---------- the conversation ----------
await page.click('.r-contact');
await page.waitForTimeout(500);
ok(await ev(() => window.__chibarti.CB.screenName()) === 'rchat', 'conversation opens');
ok(await ev(() => !!document.getElementById('rcomposer') && document.body.classList.contains('no-tabs')), 'typing bar, no tabs');
ok(await ev(() => window.__chibarti.CB.R.find(window.dani.uid).unread) === 0, 'read when opened');
ok(await ev(() => !!document.querySelector('#rthread a[data-action="open-url"]')), 'link in a message');
await noSideScroll('conversation');
await page.fill('#rcomposer', 'מה שלומך?');
await page.click('[data-action="r-send"]');
await page.waitForTimeout(400);
const sent = await ev(async () => {
  const K = window.__chibarti.CB, d = window.dani;
  const note = window.box(d.uid).filter((n) => n.t === 'msg')[0];
  const key = await K.rcrypto.shared(d.keys.priv, K.R.me.pub);
  const p = note ? await K.rcrypto.open(key, note.iv, note.c) : null;
  const l = K.R.chatNow(d.uid);
  return { p, st: l[l.length - 1].st, box: document.getElementById('rcomposer').value, plain: note ? note.c.indexOf('שלומך') : -2, mark: document.querySelector('#rthread .msg.mine:last-child .r-st').textContent };
});
ok(sent.p && sent.p.x === 'מה שלומך?', 'friend opens my message', sent);
ok(sent.plain === -1, 'server copy is sealed');
ok(sent.st === 'sent' && sent.mark === '✓' && sent.box === '', '✓ and an empty typing bar', sent);
await ev(async (meUid) => {
  const K = window.__chibarti.CB, mem = K.cloud.memory(), l = K.R.chatNow(window.dani.uid);
  mem['chibarti_inbox/' + meUid + '/m/g1'] = { from: window.dani.uid, t: 'got', ts: Date.now(), ids: l[l.length - 1].id };
  await K.R.check();
}, me.uid);
await page.waitForTimeout(200);
ok(await ev(() => document.querySelector('#rthread .msg.mine:last-child .r-st').textContent) === '✓✓', '✓✓ when it arrived');

// ---------- a picture ----------
await ev(async () => {
  const c = document.createElement('canvas'); c.width = 3000; c.height = 2000;
  const g = c.getContext('2d');
  for (let i = 0; i < 400; i++) { g.fillStyle = 'hsl(' + (i * 37 % 360) + ',70%,50%)'; g.fillRect((i * 97) % 3000, (i * 53) % 2000, 180, 120); }
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  await window.__chibarti.CB.A['r-send-img'](new File([blob], 'big.png', { type: 'image/png' }));
});
await page.waitForTimeout(600);
const pic = await ev(async () => {
  const K = window.__chibarti.CB, d = window.dani;
  const notes = window.box(d.uid).filter((n) => n.t === 'msg');
  const key = await K.rcrypto.shared(d.keys.priv, K.R.me.pub);
  const p = await K.rcrypto.open(key, notes[notes.length - 1].iv, notes[notes.length - 1].c);
  const img = document.querySelector('#rthread img[data-rimg]');
  return { w: p.w, h: p.h, jpeg: String(p.i).slice(0, 4), size: p.i.length, doc: notes[notes.length - 1].c.length, shown: !!(img && img.getAttribute('src')) };
});
ok(pic.w === 1280 && pic.h === 853 && pic.jpeg === '/9j/', 'picture made smaller, JPEG', pic);
ok(pic.doc < 900000, 'sealed picture fits a note', pic.doc);
ok(pic.shown, 'picture shown in the conversation');
await page.click('#rthread .r-img');
await page.waitForTimeout(300);
ok(await ev(() => window.__chibarti.CB.sheetIs('r-img') && !!document.querySelector('#rbig img')), 'picture opens big');
await ev(() => window.__chibarti.CB.closeSheet());

// a picture from the friend
await ev(async (meUid) => {
  const K = window.__chibarti.CB, mem = K.cloud.memory(), d = window.dani;
  const c = document.createElement('canvas'); c.width = 400; c.height = 300; c.getContext('2d').fillRect(0, 0, 200, 150);
  const b64 = c.toDataURL('image/jpeg', 0.7).split(',')[1];
  const s = await K.rcrypto.seal(await K.rcrypto.shared(d.keys.priv, K.R.me.pub), { i: b64, w: 400, h: 300, x: 'תמונה מדני' });
  mem['chibarti_inbox/' + meUid + '/m/pic1'] = { from: d.uid, t: 'msg', ts: Date.now(), iv: s.iv, c: s.c };
  await K.R.check();
}, me.uid);
await page.waitForTimeout(400);
ok(await ev(() => { const l = window.__chibarti.CB.R.chatNow(window.dani.uid); const m = l[l.length - 1]; return m.img === 'pic1' && m.text === 'תמונה מדני' && !!document.querySelector('#rthread img[data-rimg="pic1"][src]'); }), 'friend\'s picture arrives and shows');

// a message that could not be sent: "try again"
await ev(async () => {
  const K = window.__chibarti.CB, mem = K.cloud.memory();
  const was = mem.__deny;
  mem.__deny = () => true;
  await K.R.sendText(window.dani.uid, 'לא יעבור');
  await K.sleep(100);
  mem.__deny = was;
});
await page.waitForTimeout(200);
ok(await ev(() => !!document.querySelector('#rthread [data-action="r-retry"]')), '"not sent · try again" shown');
await page.click('#rthread [data-action="r-retry"]');
await page.waitForTimeout(300);
ok(await ev(() => !document.querySelector('#rthread [data-action="r-retry"]')), 'sent on the second try');

// ---------- a request from someone else ----------
await ev(() => window.__chibarti.A.back());
await page.waitForTimeout(200);
await ev(async (meUid) => {
  const K = window.__chibarti.CB, mem = K.cloud.memory();
  const f = await window.friend('Moshe Galaxy', '77778888');
  window.moshe = f;
  mem['chibarti_allow/' + f.uid + '/from/' + meUid] = { ts: 1 }; // asking means he already allows my answer
  mem['chibarti_inbox/' + meUid + '/m/rq'] = { from: f.uid, t: 'req', ts: Date.now(), n: 'Moshe Galaxy', k: f.keys.pub, code: f.code };
  await K.R.check();
}, me.uid);
await page.waitForTimeout(300);
ok(await ev(() => !!document.querySelector('.r-req [data-action="r-accept"]')), 'request waiting for approval');
ok(await ev(() => document.querySelector('#tabs button[data-tab="remote"] .dot').classList.contains('on') === false), 'no dot while on the tab');
await page.click('.r-req [data-action="r-accept"]');
await page.waitForTimeout(300);
const acc = await ev(() => ({ st: window.__chibarti.CB.R.find(window.moshe.uid).st, box: window.box(window.moshe.uid).map((n) => n.t), allow: !!window.__chibarti.CB.cloud.memory()['chibarti_allow/' + window.__chibarti.CB.R.me.uid + '/from/' + window.moshe.uid] }));
ok(acc.st === 'ok' && acc.box.indexOf('ok') >= 0 && acc.allow, 'approved: allowed and answered', acc);
await noSideScroll('remote with friends');

// ---------- renaming and removing ----------
await page.click('[data-action="open-sheet"][data-sheet="r-name"]');
await page.fill('#rnm', 'הטלפון של איציק');
await page.click('[data-action="r-name-save"]');
await page.waitForTimeout(300);
ok(await ev(() => window.__chibarti.CB.cloud.memory()['chibarti_codes/' + window.__chibarti.CB.R.me.code].name) === 'הטלפון של איציק', 'new name on the server');
ok(await ev(() => window.box(window.dani.uid).some((n) => n.t === 'ok' && n.n === 'הטלפון של איציק')), 'friends hear the new name');
await ev(() => window.__chibarti.CB.R.remove(window.moshe.uid));
const rem = await ev(() => ({ c: window.__chibarti.CB.R.find(window.moshe.uid), allow: !!window.__chibarti.CB.cloud.memory()['chibarti_allow/' + window.__chibarti.CB.R.me.uid + '/from/' + window.moshe.uid], bye: window.box(window.moshe.uid).some((n) => n.t === 'bye') }));
ok(!rem.c && !rem.allow && rem.bye, 'removed: not allowed any more, told', rem);

// ---------- kept on the phone ----------
const kept = await ev(async () => { const S = window.__chibarti.CB.rstore; const me2 = await S.read('me'); const cs = await S.read('contacts'); return { code: me2 && me2.code, priv: !!(me2 && me2.priv && me2.priv.d), n: (cs || []).length }; });
ok(kept.code === me.code && kept.priv && kept.n === 1, 'code, keys and friends saved', kept);

ok(errors.length === 0, 'no page errors', errors);
console.log(passed + ' passed, ' + failed + ' failed');
await browser.close();
process.exit(failed ? 1 : 0);
