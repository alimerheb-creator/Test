// Makes the native program's inputs from the same files as the browser version:
//   build/game.js   the whole game, its add-ons' scripts included, as one script to turn into C
//   build/files/    the page, styles, fonts, sounds and add-on settings that go inside the program
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '..'), out = join(here, 'build'), files = join(out, 'files');
rmSync(files, { recursive: true, force: true });
mkdirSync(join(files, 'mods'), { recursive: true });
mkdirSync(join(files, 'css'), { recursive: true });

// webp pictures become jpeg (png if see-through): the program's picture reader doesn't know webp
const webp = (text) => {
  const all = [...new Set(text.match(/data:image\/webp;base64,[A-Za-z0-9+/=]+/g) || [])];
  if (!all.length) return text;
  const r = spawnSync('python3', ['-I', join(here, 'webp.py')], { input: all.join('\n'), maxBuffer: 1 << 28, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`webp pictures: ${r.stderr}`);
  const to = r.stdout.trim().split('\n');
  all.forEach((a, i) => { text = text.split(a).join(to[i]); });
  return text;
};

// the add-ons: their scripts become functions of the program, and their files name them
const fns = [];
for (const f of readdirSync(join(root, 'mods'))) {
  // (the period planes, mods/planes: a file each)
  if (!f.endsWith('.json')) { mkdirSync(join(files, 'mods', f), { recursive: true }); for (const q of readdirSync(join(root, 'mods', f))) writeFileSync(join(files, 'mods', f, q), webp(readFileSync(join(root, 'mods', f, q), 'utf8'))); continue; }
  const text = webp(readFileSync(join(root, 'mods', f), 'utf8'));
  if (f === 'index.json') { writeFileSync(join(files, 'mods', f), text); continue; }
  const mod = JSON.parse(text);
  if (mod.script === undefined) { writeFileSync(join(files, 'mods', f), text); continue; }
  const code = Array.isArray(mod.script) ? mod.script.join('\n') : mod.script;
  const id = `${f.replace(/\.sfmod\.json$/, '')}-${createHash('sha1').update(code).digest('hex').slice(0, 10)}`;
  fns.push([id, code]);
  mod.script = `/*native:${id}*/`;
  writeFileSync(join(files, 'mods', f), JSON.stringify(mod));
}
const table = `export const NATIVE = {\n${fns.map(([id, code]) => `${JSON.stringify(id)}: function (api, THREE) { "use strict";\n${code}\n}`).join(',\n')}\n};\n`;
const swap = (text, a, b, what) => { if (!text.includes(a)) throw new Error(`the game's code changed: ${what} not found`); return text.replace(a, b); };
const made = await build({
  entryPoints: [join(root, 'js/main.js')],
  bundle: true, format: 'iife', target: ['es2020'], charset: 'utf8', legalComments: 'none', logLevel: 'warning',
  write: false, outfile: join(out, 'game.js'),
  plugins: [{
    name: 'native',
    setup(b) {
      b.onResolve({ filter: /^native:scripts$/ }, () => ({ path: 'scripts', namespace: 'native' }));
      b.onLoad({ filter: /.*/, namespace: 'native' }, () => ({ contents: table, resolveDir: root }));
      b.onLoad({ filter: /[\\/]js[\\/]mods\.js$/ }, (a) => {
        let t = readFileSync(a.path, 'utf8');
        t = swap(t, "const fn = new Function('api', 'THREE', `\"use strict\";\\n${code}`);", "const nat = /^\\/\\*native:([\\w.-]+)\\*\\/$/.exec(code);\n      const fn = nat && NATIVE[nat[1]] ? NATIVE[nat[1]] : new Function('api', 'THREE', `\"use strict\";\\n${code}`);", 'the add-on runner');
        return { contents: `import { NATIVE } from 'native:scripts';\n${t}` };
      });
      // the noise most of the loading goes into, in C++ (src/noise.cpp)
      b.onLoad({ filter: /[\\/]js[\\/](util|textures)\.js$/ }, (a) => {
        let t = readFileSync(a.path, 'utf8');
        for (const f of /util\.js$/.test(a.path) ? ['hash2', 'noise2', 'fbm2'] : ['pnoise', 'pfbm']) {
          const m = new RegExp(`^(export )?function ${f}\\([^]*?^}\\n`, 'm').exec(t);
          if (!m) throw new Error(`the game's code changed: ${f} not found`);
          t = t.replace(m[0], () => `${m[1] || ''}const ${f} = __n.${f};\n`);
        }
        return { contents: t };
      });
      // a framebuffer is a plain number here, and a WeakMap only takes objects
      b.onLoad({ filter: /three[\\/]build[\\/]three\.module\.js$/ }, (a) => ({ contents: swap(readFileSync(a.path, 'utf8'), 'let currentDrawbuffers = new WeakMap();', 'let currentDrawbuffers = new Map();', "three.js's framebuffer list").replace('currentDrawbuffers = new WeakMap();', 'currentDrawbuffers = new Map();') }));
    },
  }],
});

// (only written when it changed, so an unchanged game isn't compiled again)
const game = Buffer.from(webp(made.outputFiles[0].text));
if (!existsSync(join(out, 'game.js')) || !readFileSync(join(out, 'game.js')).equals(game)) writeFileSync(join(out, 'game.js'), game);
cpSync(join(root, 'css/style.css'), join(files, 'css/style.css'));
cpSync(join(here, 'assets/fonts'), join(files, 'fonts'), { recursive: true });
if (existsSync(join(root, 'sounds'))) for (const f of readdirSync(join(root, 'sounds'))) if (!f.endsWith('.md')) cpSync(join(root, 'sounds', f), join(files, 'sounds', f), { recursive: true });
writeFileSync(join(files, 'index.html'), readFileSync(join(root, 'index.html'), 'utf8'));
console.log(`${fns.length} add-on scripts in the program`);
