/* The "מרחוק" tab: phones that aren't nearby, through the internet. My code to give out, adding a friend by their
   code, requests waiting for my approval, the friends, and a short explanation of how it all works. */
(function () {
  'use strict';
  const CB = window.CB;
  const { esc, icon } = CB;
  const V = CB.views;
  const R = CB.R;

  const step = (n, t, s) => '<div class="r-step"><span class="n">' + n + '</span><span class="grow"><span class="t">' + t + '</span><span class="s">' + s + '</span></span></div>';

  V.remoteHow = () => '<span class="section-label">איך זה עובד</span><div class="card r-how">' +
    step(1, 'כל טלפון מקבל קוד קבוע', 'קוד של 8 ספרות, כמו מספר טלפון. שולחים אותו לחבר בוואטסאפ או מקריאים.') +
    step(2, 'מוסיפים חבר לפי הקוד שלו', 'הוא מקבל בקשה ומאשר. בלי אישור שלו אי אפשר לשלוח לו כלום.') +
    step(3, 'מתכתבים ושולחים תמונות', 'מכל מקום שיש בו אינטרנט, גם מעיר אחרת. הודעה לחבר שכבוי מחכה לו ומגיעה כשהוא נכנס לחיברתי.') +
    '</div><div class="notice gray">' + icon('lock', 'sm') + '<span class="grow">ההודעות והתמונות מוצפנות בטלפון לפני שהן יוצאות, ורק הטלפון של החבר יכול לפתוח אותן. הן עוברות דרך שרת של גוגל (Firebase) ונמחקות ממנו ברגע שהגיעו. ' +
    'צריך אינטרנט בשני הטלפונים. קבצים גדולים ושיתוף מסך עוברים בינתיים רק בחיבור הישיר, בלשונית "בית".</span></div>';

  function rowFor(c) {
    const last = c.last;
    let sub = '', badge = '';
    if (c.st === 'out') badge = '<span class="badge amber">ממתין לאישור שלו</span>';
    else if (c.st === 'gone') badge = '<span class="badge red">הסיר את החיבור</span>';
    else if (last) sub = (last.mine ? 'אני: ' : '') + last.text;
    else sub = 'אפשר לכתוב';
    const when = last && c.st === 'ok' ? '<span class="v num">' + esc(CB.rwhen(last.ts)) + '</span>' : '';
    const dot = c.unread ? '<span class="r-unread num">' + c.unread + '</span>' : '';
    return '<button type="button" class="row r-contact" data-action="r-open" data-uid="' + esc(c.uid) + '">' +
      '<span class="r-face">' + esc(CB.rinitial(c.name)) + '</span>' +
      '<span class="grow"><span class="t">' + esc(c.name) + ' ' + badge + '</span>' + (sub ? '<span class="s" dir="auto">' + esc(sub) + '</span>' : '') + '</span>' + when + dot + '</button>';
  }

  function requests() {
    const ins = R.contacts.filter((c) => c.st === 'in');
    if (!ins.length) return '';
    return '<span class="section-label">רוצים להתחבר אליך</span><div class="card list">' + ins.map((c) =>
      '<div class="row stack r-req"><span class="r-face">' + esc(CB.rinitial(c.name)) + '</span><span class="grow"><span class="t">' + esc(c.name) + '</span><span class="s num" dir="ltr">' + esc(R.fmtCode(c.code)) + '</span></span>' +
      '<span class="acts"><button type="button" class="btn small secondary" data-action="r-decline" data-uid="' + esc(c.uid) + '">לא</button>' +
      '<button type="button" class="btn small" data-action="r-accept" data-uid="' + esc(c.uid) + '">' + icon('check', 'sm') + 'אישור</button></span></div>').join('') + '</div>';
  }

  function netLine() {
    if (!CB.online() || R.net === 'offline') return '<div class="notice warn">' + icon('wifi', 'sm') + '<span class="grow">אין אינטרנט כרגע. מה שנשלח יחכה, וההודעות החדשות יגיעו כשהחיבור יחזור.</span></div>';
    if (R.net === 'error') return '<div class="notice warn">' + icon('alert', 'sm') + '<span class="grow">השרת לא עונה כרגע. מנסים שוב לבד.</span></div>';
    return '';
  }

  V.remote = {
    html: () => {
      let h = '<header class="top"><h1 class="h1">מרחוק</h1></header>';
      h += '<p class="fine r-lead">חיבור דרך האינטרנט לטלפון שלא נמצא לידך, למשל של חבר בעיר אחרת: הודעות ותמונות, כמו בוואטסאפ.</p>';
      if (!R.loaded) return h + '<div class="empty"><span class="spin"></span></div>';
      if (!CB.cloud.configured()) return h + '<div class="notice accent">' + icon('clock', 'sm') + '<span class="grow">החיבור מרחוק יופעל בעדכון הקרוב.</span></div>' + V.remoteHow();
      if (!R.ready()) {
        h += '<div class="card r-start">' + CB.emptyArt() + '<h2>מתחילים בלחיצה אחת</h2><p>הטלפון יקבל קוד קבוע משלו. לא צריך מספר טלפון, מייל או חשבון.</p>' +
          '<button type="button" class="btn" data-action="r-setup"' + (R.busy ? ' aria-disabled="true"' : '') + '>' + (R.busy ? '<span class="spin"></span>יוצר קוד…' : icon('sparkle') + 'קבלת קוד לטלפון הזה') + '</button></div>';
        return h + netLine() + V.remoteHow();
      }
      h += netLine();
      h += '<div class="card r-me"><span class="lbl">הקוד של הטלפון הזה</span><span class="code num" dir="ltr">' + esc(R.fmtCode(R.me.code)) + '</span>' +
        '<button type="button" class="r-name" data-action="open-sheet" data-sheet="r-name">' + icon('edit', 'xs') + 'החברים רואים: <b>' + esc(R.me.name) + '</b></button>' +
        '<div class="btn-row"><button type="button" class="btn secondary small" data-action="r-copy-code">' + icon('copy', 'sm') + 'העתקה</button>' +
        '<button type="button" class="btn small" data-action="r-share-code">' + icon('share', 'sm') + 'שליחה לחבר</button></div></div>';
      h += '<button type="button" class="btn" data-action="open-sheet" data-sheet="r-add">' + icon('plus') + 'הוספת חבר לפי הקוד שלו</button>';
      h += requests();
      const friends = R.contacts.filter((c) => c.st !== 'in').sort((a, b) => ((b.last && b.last.ts) || b.at || 0) - ((a.last && a.last.ts) || a.at || 0));
      if (friends.length) h += '<span class="section-label">החברים שלי</span><div class="card list">' + friends.map(rowFor).join('') + '</div>';
      else h += '<div class="empty small"><h2>עוד אין חברים כאן</h2><p>שולחים לחבר את הקוד שלך, או מוסיפים אותו לפי הקוד שלו.</p></div>';
      return h + V.remoteHow();
    },
    after: () => { if (!R.loaded) R.load(); else R.poke(); },
    sig: () => [R.loaded, R.ready(), R.busy, R.net, CB.online(), R.me && R.me.name, JSON.stringify(R.contacts.map((c) => [c.uid, c.st, c.name, c.unread, c.last && c.last.ts]))].join('|'),
    live: () => {}
  };

  // initial letter for the round face; first letter of a Hebrew or Latin name, else a phone
  CB.rinitial = (name) => { const m = String(name || '').trim().match(/[א-תA-Za-z0-9]/); return m ? m[0].toUpperCase() : '•'; };
  // "14:05" today, "אתמול", or the date
  CB.rwhen = (ts) => {
    const d = new Date(ts), now = new Date();
    if (d.toDateString() === now.toDateString()) return CB.time(ts);
    const y = new Date(now.getTime() - 864e5);
    if (d.toDateString() === y.toDateString()) return 'אתמול';
    return d.getDate() + '.' + (d.getMonth() + 1);
  };
})();
