/* "מרחוק": a picture is made smaller before it's sent (like WhatsApp): at most 1280 px on the long side, JPEG,
   and lower quality until it fits a mailbox note. Done on the phone, in a canvas. */
(function () {
  'use strict';
  const CB = window.CB;
  const MAX_SIDE = 1280;
  const MAX_B64 = 620000; // ≈ 460 KB of JPEG; sealed and wrapped it stays under the 1 MB a note may hold

  const load = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not a picture')); };
    img.src = url;
  });

  CB.rimage = {
    /** file (from a file input) → { b64, w, h } */
    prepare: async (file) => {
      const img = await load(file);
      let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      if (!w || !h) throw new Error('empty picture');
      let side = MAX_SIDE;
      for (let round = 0; round < 4; round++) {
        const k = Math.min(1, side / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
        const c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        const g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch); // a transparent PNG becomes white, not black
        g.drawImage(img, 0, 0, cw, ch);
        for (const q of [0.78, 0.66, 0.54, 0.42]) {
          const b64 = c.toDataURL('image/jpeg', q).replace(/^data:[^,]*,/, '');
          if (b64.length <= MAX_B64) return { b64, w: cw, h: ch };
        }
        side = Math.round(side * 0.72);
      }
      throw new Error('too big');
    },
    src: (b64) => 'data:image/jpeg;base64,' + b64
  };
})();
