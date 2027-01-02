/* Sealing remote messages so only the two phones can read them (the server sees only scrambled bytes).
   Each phone has its own key pair (ECDH P-256). Two phones that know each other's public half share one secret,
   turned into an AES-256-GCM key; every message gets a fresh random IV. The private half never leaves the phone.
   Uses the browser's own crypto (crypto.subtle), there from Chrome 37 on, so old WebViews have it too. */
(function () {
  'use strict';
  const CB = window.CB;
  const K = (CB.rcrypto = {});
  const subtle = () => (window.crypto && window.crypto.subtle) || null;
  const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
  const LABEL = 'chibarti-remote-v1';

  // bytes ⇄ base64 (in pieces, so a picture of half a megabyte doesn't blow the call stack)
  K.b64 = (buf) => {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  K.unb64 = (s) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const utf8 = (s) => new TextEncoder().encode(s);
  K.ok = () => !!subtle() && typeof TextEncoder !== 'undefined';

  /** A new key pair: { priv: JWK (kept on the phone), pub: base64 of the public point (shared) }. */
  K.newKeys = async () => {
    const kp = await subtle().generateKey(ECDH, true, ['deriveBits']);
    const priv = await subtle().exportKey('jwk', kp.privateKey);
    const pub = K.b64(await subtle().exportKey('raw', kp.publicKey));
    return { priv, pub };
  };

  const cache = {};
  /** The shared AES key with one other phone (kept in memory). */
  K.shared = async (privJwk, theirPub) => {
    const id = theirPub;
    if (cache[id]) return cache[id];
    const mine = await subtle().importKey('jwk', privJwk, ECDH, false, ['deriveBits']);
    const theirs = await subtle().importKey('raw', K.unb64(theirPub), ECDH, false, []);
    const bits = new Uint8Array(await subtle().deriveBits({ name: 'ECDH', public: theirs }, mine, 256));
    const label = utf8(LABEL);
    const mix = new Uint8Array(bits.length + label.length);
    mix.set(bits); mix.set(label, bits.length);
    const raw = await subtle().digest('SHA-256', mix);
    cache[id] = await subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    return cache[id];
  };

  /** obj → { iv, c } (both base64). */
  K.seal = async (key, obj) => {
    const iv = new Uint8Array(12);
    window.crypto.getRandomValues(iv);
    const c = await subtle().encrypt({ name: 'AES-GCM', iv }, key, utf8(JSON.stringify(obj)));
    return { iv: K.b64(iv), c: K.b64(c) };
  };
  /** { iv, c } → obj. Throws when the message was changed or sealed with another key. */
  K.open = async (key, iv, c) => {
    const p = await subtle().decrypt({ name: 'AES-GCM', iv: K.unb64(iv) }, key, K.unb64(c));
    return JSON.parse(new TextDecoder().decode(p));
  };

  /** A random number with n digits (the phone's code), from the crypto generator. */
  K.digits = (n) => {
    const u = new Uint32Array(n);
    window.crypto.getRandomValues(u);
    let s = String(1 + (u[0] % 9));
    for (let i = 1; i < n; i++) s += String(u[i] % 10);
    return s;
  };
})();
