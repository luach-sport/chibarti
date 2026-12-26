/* "מרחוק": how often the mailbox is checked. Often while a conversation is open, less on the tab, rarely
   elsewhere, never while the app is in the background (no battery or data use). Slower after errors. */
(function () {
  'use strict';
  const CB = window.CB;
  const R = CB.R;
  let timer = null, fails = 0, hidden = false;

  function every() {
    const n = CB.screenName();
    if (n === 'rchat') return 4000;
    if (n === 'remote') return 8000;
    return 30000;
  }

  async function run() {
    clearTimeout(timer);
    timer = null;
    if (hidden || !R.ready()) return;
    if (!CB.online()) { R.net = 'offline'; R.changed(); schedule(15000); return; }
    try { await R.check(); fails = 0; if (R.net) { R.net = ''; R.changed(); } }
    catch (e) {
      fails++;
      const was = R.net;
      R.net = e && e.code === 'net' ? 'offline' : 'error';
      if (was !== R.net) R.changed();
      console.warn('remote check', e && (e.code || e.message));
    }
    schedule();
  }
  function schedule(ms) {
    clearTimeout(timer);
    if (hidden || !R.ready()) return;
    const wait = ms || Math.min(60000, every() * Math.pow(2, Math.min(fails, 4)));
    timer = setTimeout(run, wait);
  }

  /** Check now (opening the tab or a conversation, coming back to the app, after sending). */
  R.poke = () => { fails = 0; run(); };
  R.reschedule = () => schedule();

  function setHidden(h) { hidden = h; if (h) { clearTimeout(timer); timer = null; CB.rstore.flush(); } else R.poke(); }

  CB.startRemote = async () => {
    await R.load();
    document.addEventListener('visibilitychange', () => setHidden(document.visibilityState === 'hidden'));
    if (CB.isNative()) CB.listen('App', 'appStateChange', (st) => setHidden(!(st && st.isActive)));
    if (CB.onNetwork) CB.onNetwork((on) => { if (on) R.poke(); });
    R.poke();
  };
})();
