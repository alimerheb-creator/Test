// Who made a mod. A mod file can do anything to the game once its code runs (endless money, ammo or health), so the game
// only runs the code of its own mods and of mods signed with Sixth Front's key. The key itself is a file only the owner
// has (tools/sign-mod.mjs signs with it, and it must never be put in this repository); here is its public half, which
// can check a signature but not make one. A signed mod can also be locked with a code (see unlock in mods.js).
const N = 'a94c51ad8fbdac4cfcc4225717fcc4123f0a55840cdaedd304426bf9f14777a18caa88d9e98de19542e5b80ed0089d3e3770e862a8be839dd6a6ba53689e2d5e05d8f2e46668c4422c8de015606353dd714e2e5701d60b11bcc23af57bc976606334caf2ec1979410aaf4b2b15888f0062ed91882c5e9c49fb12f1e40701beea8a4a832cd530ed0abdffd1ac5abe48b6463aebf6bad766a47ea7cc91338f03fda301eec0cd77487317f63bc1b97f37fcdcc3509db5e0effecbb98c63634e53802293a09b16a4edb886f23e67ede1136a9cc41d70bb775320b45902098c320904b08d43fe6d20636e86d770f9c5b724559b72022fc36116b415af27a6b1021ed3';

const K = new Uint32Array(64), H0 = new Uint32Array(8);
{
  // (the first 32 bits of the fractional parts of the cube and square roots of the first primes)
  let n = 0;
  for (let p = 2; n < 64; p++) {
    let prime = true;
    for (let i = 2; i * i <= p; i++) if (p % i === 0) { prime = false; break; }
    if (!prime) continue;
    if (n < 8) H0[n] = (Math.sqrt(p) % 1) * 4294967296;
    K[n++] = (Math.cbrt(p) % 1) * 4294967296;
  }
}
const utf8 = (s) => { const t = unescape(encodeURIComponent(s)), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); return b; };

export function sha256(text) {
  const m = utf8(text), len = m.length, size = ((len + 72) >> 6) << 6, b = new Uint8Array(size), H = new Uint32Array(H0), w = new Uint32Array(64);
  b.set(m); b[len] = 0x80;
  const bits = len * 8;
  for (let i = 0; i < 6; i++) b[size - 1 - i] = Math.floor(bits / 2 ** (8 * i)) & 255;
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < size; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      w[i] = w[i - 16] + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + w[i - 7] + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10));
    }
    let [p, q, r, s, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((rot(p, 2) ^ rot(p, 13) ^ rot(p, 22)) + ((p & q) ^ (p & r) ^ (q & r))) | 0;
      h = g; g = f; f = e; e = (s + t1) | 0; s = r; r = q; q = p; p = (t1 + t2) | 0;
    }
    const v = [p, q, r, s, e, f, g, h];
    for (let i = 0; i < 8; i++) H[i] += v[i];
  }
  return Array.from(H, (x) => x.toString(16).padStart(8, '0')).join('');
}

// What is signed: the whole mod but the signature
export function signedText(mod) { const { sign, ...rest } = mod; return JSON.stringify(rest); }

// Is this mod signed with Sixth Front's key? (RSA 2048, PKCS #1 v1.5 with SHA-256)
export function signedByUs(mod) {
  if (!mod || typeof mod.sign !== 'string' || !/^[0-9a-f]{512}$/.test(mod.sign) || typeof BigInt !== 'function') return false;
  try {
    const n = BigInt('0x' + N), s = BigInt('0x' + mod.sign);
    if (s >= n) return false;
    let x = s;
    for (let i = 0; i < 16; i++) x = (x * x) % n;
    x = (x * s) % n;
    return x.toString(16).padStart(512, '0') === '0001' + 'ff'.repeat(202) + '003031300d060960864801650304020105000420' + sha256(signedText(mod));
  } catch (e) { return false; }
}

// The lock of a mod that only opens with a code
export function lockOf(id, code) {
  let h = id + ':' + String(code).toUpperCase().replace(/[^A-Z0-9]/g, '');
  for (let i = 0; i < 500; i++) h = sha256(h);
  return h;
}
