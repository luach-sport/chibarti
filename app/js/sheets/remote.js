/* "מרחוק": adding a friend by code, the name friends see, a friend's options, and a received picture. */
(function () {
  'use strict';
  const CB = window.CB;
  const { esc, icon } = CB;
  const ui = CB.ui;
  const R = CB.R;

  CB.SHEETS['r-add'] = {
    title: () => 'הוספת חבר',
    init: () => { ui.form = { code: '', err: '', busy: false }; },
    render: () => '<p class="fine" style="font-size:14px">מקלידים את הקוד שמופיע אצל החבר בלשונית "מרחוק" (8 ספרות). הוא יקבל בקשה ויאשר אותה.</p>' +
      '<div class="field"><label for="rcode">הקוד של החבר</label><input id="rcode" class="input num r-code-in" data-f="code" inputmode="numeric" autocomplete="off" maxlength="9" dir="ltr" placeholder="1234 5678" value="' + esc(ui.form.code) + '" autofocus></div>' +
      (ui.form.err ? '<div class="notice warn">' + icon('alert', 'sm') + '<span class="grow">' + esc(ui.form.err) + '</span></div>' : '') +
      '<div class="btn-row"><button type="button" class="btn secondary" data-action="r-paste-code">' + icon('paste', 'sm') + 'הדבקה</button>' +
      '<button type="button" class="btn" data-action="r-add-go"' + (ui.form.busy ? ' aria-disabled="true"' : '') + '>' + (ui.form.busy ? '<span class="spin"></span>שולח…' : icon('send', 'sm') + 'שליחת בקשה') + '</button></div>'
  };

  CB.SHEETS['r-name'] = {
    title: () => 'השם שהחברים רואים',
    init: () => { ui.form = { name: R.myName() }; },
    render: () => '<p class="fine" style="font-size:14px">כך יופיע הטלפון הזה אצל החברים שלך בלשונית "מרחוק".</p>' +
      '<div class="field"><label for="rnm">שם</label><input id="rnm" class="input" data-f="name" maxlength="40" value="' + esc(ui.form.name) + '" autofocus></div>' +
      '<button type="button" class="btn" data-action="r-name-save">' + icon('check') + 'שמירה</button>'
  };

  CB.SHEETS['r-contact'] = {
    title: () => { const c = R.find(CB.view() && CB.view().uid); return c ? c.name : 'חבר'; },
    render: () => {
      const c = R.find(CB.view() && CB.view().uid);
      if (!c) return '';
      return '<div class="card list"><div class="row"><span class="lead">' + icon('keypad') + '</span><span class="grow"><span class="t">הקוד שלו</span><span class="s num" dir="ltr">' + esc(R.fmtCode(c.code)) + '</span></span></div></div>' +
        '<div class="card list">' + CB.navRow('r-clear', 'trash', 'מחיקת ההודעות', 'רק מהטלפון הזה. החבר לא מושפע') +
        CB.navRow('r-remove', 'unlink', 'הסרת החבר', 'הוא לא יוכל לשלוח לך יותר. אפשר להוסיף שוב לפי הקוד') + '</div>' +
        '<button type="button" class="btn secondary" data-action="close-sheet">סגירה</button>';
    }
  };

  CB.SHEETS['r-img'] = {
    title: () => 'תמונה',
    full: true,
    render: (d) => '<div class="card r-big" id="rbig"><span class="spin"></span></div>' +
      '<div class="btn-row"><button type="button" class="btn secondary" data-action="close-sheet">סגירה</button>' +
      (CB.isNative() ? '<button type="button" class="btn" data-action="r-share-img" data-id="' + esc(d.id) + '">' + icon('share', 'sm') + 'שמירה או שליחה</button>' : '') + '</div>',
    onShow: (d) => {
      CB.rstore.getImg(d.id).then((b64) => CB.part('rbig', b64 ? '<img alt="" src="' + CB.rimage.src(b64) + '">' : '<span class="fine">התמונה כבר לא בטלפון</span>'));
    }
  };
})();
