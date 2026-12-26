/* "מרחוק": a conversation with one friend. Bubbles (text or picture), ✓ / ✓✓, "not sent, try again",
   and a typing bar with a picture button. New messages are added in place, so the keyboard stays open. */
(function () {
  'use strict';
  const CB = window.CB;
  const { esc, icon } = CB;
  const V = CB.views;
  const R = CB.R;
  const ui = CB.ui;

  const linkify = (s) => esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="#" dir="ltr" data-action="open-url" data-url="$1">$1</a>');
  const cur = () => { const v = CB.view(); return v && v.name === 'rchat' ? v.uid : ''; };

  function mark(m) {
    if (!m.mine) return '';
    if (m.st === 'sending') return '<span class="r-st">שולח…</span>';
    if (m.st === 'fail') return '<button type="button" class="r-st fail" data-action="r-retry" data-id="' + esc(m.id) + '">' + icon('alert', 'xs') + esc(m.err || 'לא נשלח') + ' · לנסות שוב</button>';
    if (m.st === 'got') return '<span class="r-st got" aria-label="הגיע">✓✓</span>';
    return '<span class="r-st" aria-label="נשלח">✓</span>';
  }

  function pic(m) {
    const W = 230, k = Math.min(1, W / (m.w || W)), w = Math.round((m.w || W) * k), h = Math.round((m.h || W) * k);
    return '<button type="button" class="r-img" data-action="r-view-img" data-id="' + esc(m.img) + '" style="width:' + w + 'px;height:' + Math.min(h, 360) + 'px" aria-label="תמונה">' +
      '<img alt="" data-rimg="' + esc(m.img) + '"></button>';
  }

  function bubble(m) {
    const body = (m.img ? pic(m) : '') + (m.text ? '<span class="r-txt">' + linkify(m.text) + '</span>' : '');
    return '<div class="msg ' + (m.mine ? 'mine' : 'theirs') + (m.img ? ' has-img' : '') + '" data-id="' + esc(m.id) + '">' +
      '<div class="bubble" dir="auto">' + body + '</div>' +
      '<div class="info"><span class="num">' + CB.time(m.ts) + '</span>' + mark(m) +
      (m.text ? '<button type="button" class="copy" data-action="r-copy" data-id="' + esc(m.id) + '">' + icon('copy', 'xs') + 'העתקה</button>' : '') + '</div></div>';
  }

  // a day line between messages of different days
  function thread(list) {
    let out = '', day = '';
    list.forEach((m) => {
      const d = new Date(m.ts).toDateString();
      if (d !== day) { day = d; out += '<div class="r-day"><span>' + esc(dayName(m.ts)) + '</span></div>'; }
      out += bubble(m);
    });
    return out;
  }
  function dayName(ts) { const w = CB.rwhen(ts); return w.indexOf(':') > 0 ? 'היום' : w; }

  function loadPics() {
    document.querySelectorAll('img[data-rimg]').forEach((img) => {
      if (img.getAttribute('src')) return;
      CB.rstore.getImg(img.getAttribute('data-rimg')).then((b64) => { if (b64) img.src = CB.rimage.src(b64); else img.parentNode.classList.add('gone'); });
    });
  }

  function statusLine(c) {
    if (c.st === 'out') return '<div class="notice warn">' + icon('clock', 'sm') + '<span class="grow">' + esc(c.name) + ' עוד לא אישר. כשהוא יאשר, אפשר יהיה לכתוב לו.</span></div>';
    if (c.st === 'gone') return '<div class="notice warn">' + icon('unlink', 'sm') + '<span class="grow">' + esc(c.name) + ' הסיר את החיבור. אי אפשר לשלוח לו יותר.</span></div>';
    return '';
  }

  V.rchat = {
    html: () => {
      const uid = cur(), c = R.find(uid);
      if (!c) return '<div class="bar-top"><button type="button" class="icon-btn" aria-label="חזרה" data-action="back">' + icon('back') + '</button><h1 class="grow">שיחה</h1></div><div class="empty"><h2>החבר הזה כבר לא ברשימה</h2></div>';
      const list = R.chatNow(uid);
      let h = '<div class="bar-top r-bar"><button type="button" class="icon-btn" aria-label="חזרה" data-action="back">' + icon('back') + '</button>' +
        '<span class="r-face">' + esc(CB.rinitial(c.name)) + '</span><h1 class="grow">' + esc(c.name) + '</h1>' +
        '<button type="button" class="icon-btn" aria-label="עוד" data-action="open-sheet" data-sheet="r-contact">' + icon('list') + '</button></div>';
      h += statusLine(c);
      if (!list) return h + '<div class="empty"><span class="spin"></span></div>';
      if (!list.length) return h + '<div class="empty small">' + CB.emptyArt() + '<h2>עוד אין הודעות</h2><p>כותבים למטה, או שולחים תמונה בכפתור ' + icon('image', 'xs') + '.</p></div><div class="thread" id="rthread"></div>';
      return h + '<div class="thread" id="rthread">' + thread(list) + '</div>';
    },
    after: (changed) => {
      const uid = cur();
      R.open = uid;
      R.markRead(uid);
      if (!R.chatNow(uid)) { R.chat(uid).then(() => CB.render('none')); return; }
      loadPics();
      if (changed !== false) setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 0);
      R.poke();
    },
    leave: () => { R.open = ''; },
    sig: () => { const c = R.find(cur()); const l = R.chatNow(cur()); return [cur(), c && c.st, c && c.name, !!l, !(l || []).length].join('|'); },
    // a change in the conversation: only the bubbles are drawn again (the typing bar keeps its text and focus)
    live: () => {
      const el = document.getElementById('rthread'), l = R.chatNow(cur());
      if (!el || !l) return;
      const atEnd = window.innerHeight + window.scrollY >= document.body.scrollHeight - 80;
      const before = el.childElementCount;
      const html = thread(l);
      if (el.innerHTML !== html) { el.innerHTML = html; loadPics(); if (atEnd || el.childElementCount > before) window.scrollTo(0, document.body.scrollHeight); }
      R.markRead(cur());
    }
  };

  // ---------- the typing bar ----------
  const canWrite = () => { const c = R.find(cur()); return !!c && c.st === 'ok'; };
  V.rcomposer = () => '<div class="composer r-composer"><button type="button" class="icon-btn paste" data-action="r-pick-img" aria-label="שליחת תמונה"' + (canWrite() ? '' : ' aria-disabled="true"') + '>' + icon('image') + '</button>' +
    '<textarea id="rcomposer" rows="1" placeholder="' + esc(canWrite() ? CB.pre('הודעה ל', (R.find(cur()) || {}).name) : 'אי אפשר לכתוב כרגע') + '" aria-label="הודעה"' + (canWrite() ? '' : ' disabled') + '></textarea>' +
    '<button type="button" class="icon-btn send" data-action="r-send" aria-label="שליחה"' + (canWrite() ? '' : ' aria-disabled="true"') + '>' + icon('send') + '</button>' +
    '<input type="file" id="rfile" accept="image/*" hidden></div>';
  V.rcomposerBind = () => {
    const t = document.getElementById('rcomposer');
    if (!t || t.dataset.bound) return;
    t.dataset.bound = '1';
    const d = (ui.rdraft || {})[cur()];
    if (d) { t.value = d; CB.growComposer(t); }
    t.addEventListener('input', () => { ui.rdraft = ui.rdraft || {}; ui.rdraft[cur()] = t.value; CB.growComposer(t); });
    const f = document.getElementById('rfile');
    f.addEventListener('change', () => { const file = f.files && f.files[0]; f.value = ''; if (file) CB.A['r-send-img'](file); });
  };
})();
