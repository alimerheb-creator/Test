// Signs a mod so that the game runs its code (see js/modsign.js):
//   node tools/sign-mod.mjs <key.pem> <mod.sfmod.json> <signed.sfmod.json> [code]
// With a code the mod stays locked until that code is typed on the MODS screen. Keep the key file and the codes to
// yourself: whoever has the key can sign anything. Never commit either.
import { createSign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { signedText, signedByUs, lockOf } from '../js/modsign.js';

const [key, from, to, code] = process.argv.slice(2);
if (!key || !from || !to) { console.error('node tools/sign-mod.mjs <key.pem> <mod> <signed mod> [code]'); process.exit(1); }
const mod = JSON.parse(readFileSync(from, 'utf8'));
delete mod.sign; delete mod.lock;
if (!mod.id) throw new Error('The mod needs an "id".');
if (code) mod.lock = lockOf(mod.id, code);
mod.sign = createSign('sha256').update(signedText(mod)).sign(readFileSync(key)).toString('hex');
if (!signedByUs(mod)) throw new Error("This key doesn't belong to the game.");
writeFileSync(to, JSON.stringify(mod, null, 2) + '\n');
console.log(`Signed ${mod.name} ${mod.version || ''}${code ? ' (locked with a code)' : ''}`);
