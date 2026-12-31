// Builds the native program:   node native/build.mjs [linux|windows|android|ios|ios-sim] [--quick] [--es]
// Needs Static Hermes (HERMES: its source, HERMES_BUILD: built for this computer) and, built for the system asked for,
// Hermes and SDL2 (HERMES_WIN and SDL_WIN; for phones PHONE_LIBS, a folder with h-<kind> and s-<kind>, SDL_SRC, SDL's
// source, and for Android NDK and ABI, arm64-v8a if not said). --es: Linux, drawing the way phones do (OpenGL ES).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), on = (k) => process.argv.includes(k), win = on('windows'), droid = on('android'), sim = on('ios-sim'), ios = sim || on('ios'), phone = droid || ios, es = phone || on('--es'), quick = process.argv.includes('--quick');
const H = process.env.HERMES, HB = process.env.HERMES_BUILD, ABI = process.env.ABI || 'arm64-v8a', kind = droid ? ABI : sim ? 'sim' : 'ios', PL = process.env.PHONE_LIBS, SRC = process.env.SDL_SRC, NDK = process.env.NDK;
const HT = win ? process.env.HERMES_WIN : phone ? `${PL}/h-${kind}` : HB, SDL = win ? process.env.SDL_WIN : phone ? `${PL}/s-${kind}` : '';
const gen = join(here, 'build'), out = join(gen, win ? 'windows' : phone ? kind : 'linux');
mkdirSync(out, { recursive: true });
const run = (c, ...a) => execFileSync(c, a, { stdio: ['ignore', 'inherit', 'inherit'], maxBuffer: 1 << 28 });
const same = (f, t) => { if (!existsSync(f) || !readFileSync(f).equals(Buffer.from(t))) writeFileSync(f, t); };
const newer = (f, ...of) => existsSync(f) && of.every((x) => statSync(x).mtimeMs <= statSync(f).mtimeMs);

run('node', join(here, 'bundle.mjs'));
// the game and the page layer, as C
for (const [js, name, n] of [[join(gen, 'game.js'), 'sixth', 48], [join(here, 'js/platform.js'), 'page', 1]]) {
  const c = join(gen, `${name}.c`), dir = join(gen, name);
  if (newer(join(dir, 'done'), js)) continue;
  execFileSync(join(HB, 'bin/shermes'), ['-O', '-w', '-emit-c', `-exported-unit=${name}`, '-o', c, js], { stdio: ['ignore', 'ignore', 'pipe'], maxBuffer: 1 << 28 });
  run('python3', '-I', join(here, 'split.py'), c, dir, name, String(n));
  writeFileSync(join(dir, 'done'), '');
}
// the files that go inside
const files = join(gen, 'files'), list = [];
const walk = (d) => { for (const f of readdirSync(d).sort()) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else list.push([relative(files, p).replace(/\\/g, '/'), readFileSync(p)]); } };
walk(files);
same(join(gen, 'pack.bin'), Buffer.concat([Buffer.from(`${list.length}\n${list.map(([n, b]) => `${b.length} ${n}\n`).join('')}`), ...list.map((x) => x[1])]));
same(join(gen, 'pack.S'), `#ifdef __APPLE__\n#define S(x) _##x\n.const\n#else\n#define S(x) x\n.section .rodata,"a"\n#endif\n.globl S(sf_pack)\n.globl S(sf_pack_end)\n.balign 16\nS(sf_pack):\n.incbin "${gen}/pack.bin"\nS(sf_pack_end):\n.byte 0\n`);

const defs = '-DNDEBUG -DHERMESVM_ALLOW_CONCURRENT_GC -DHERMESVM_ALLOW_INLINE_ASM -DHERMESVM_INDIRECT_THREADING -DHERMESVM_LOG_HEAP_SEGMENT_SIZE=22 -DHERMES_CHECK_NATIVE_STACK -DHERMES_ENABLE_DIRECT_BCGEN -DHERMES_ENABLE_UNICODE_REGEXP_PROPERTY_ESCAPES -DHERMES_PLATFORM_UNICODE=HERMES_PLATFORM_UNICODE_LITE -DHERMES_USE_BOOST_CONTEXT=1 -DSTATIC_HERMES';
const inc = [`${H}/external`, `${H}/include`, `${HT}/include`, `${HT}/lib/config`, `${H}/external/llvh/include`, `${H}/external/llvh/gen/include`, `${HT}/external/llvh/include`, `${H}/public`, `${H}/API`, `${H}/API/jsi`, join(here, 'third_party'), join(here, 'src'), ...(win ? [join(SDL, 'include'), join(SDL, 'include/SDL2')] : phone ? [join(SRC, 'include')] : ['/usr/include/SDL2'])].map((d) => `-I${d}`).join(' ');
const base = `-fno-strict-aliasing -fno-strict-overflow -ffunction-sections -fdata-sections -w ${defs} ${win ? '-D_USE_MATH_DEFINES -D_WINDOWS -D__USE_MINGW_SETJMP_NON_SEH=1 ' : ''}${inc}`;
const ndk = droid ? `${NDK}/toolchains/llvm/prebuilt/${process.platform === 'darwin' ? 'darwin' : 'linux'}-x86_64/bin/clang` : '', to = droid ? ` --target=${{ 'arm64-v8a': 'aarch64', x86_64: 'x86_64' }[ABI]}-linux-android24 -fPIC` : '';
const sdk = ios ? execFileSync('xcrun', ['--sdk', sim ? 'iphonesimulator' : 'iphoneos', '--show-sdk-path'], { encoding: 'utf8' }).trim() : '';
const apple = ios ? ` -isysroot ${sdk} -target ${sim ? `${process.arch === 'arm64' ? 'arm64' : 'x86_64'}-apple-ios15.0-simulator` : 'arm64-apple-ios15.0'} -fobjc-arc -DSF_IOS -DGLES_SILENCE_DEPRECATION` : '';
const keep = ios && process.env.CCACHE ? `${process.env.CCACHE} ` : '';
const cc = win ? 'x86_64-w64-mingw32-gcc-posix' : droid ? ndk + to : `${keep}clang${apple}`, ucc = win ? 'clang --target=x86_64-w64-mingw32' : cc, cxx = win ? 'x86_64-w64-mingw32-g++-posix' : droid ? ndk + '++' + to : `${keep}clang++${apple}`;
const boost = `${HT}/external/boost/boost_1_86_0/libs/context/libboost_context.a`, jsi = `${HT}/jsi/libjsi.a`;
const libs = win
  ? `-static -mwindows -Wl,--stack,33554432 -Wl,--gc-sections -s ${join(gen, 'windows/res.o')} ${HT}/lib/libhermesvm_a.a ${boost} ${jsi} ${SDL}/lib/libSDL2.a -lopengl32 -lwinhttp -lcomdlg32 -lgdi32 -limm32 -lole32 -loleaut32 -lsetupapi -lversion -lwinmm -luuid -lcfgmgr32 -lhid -ldbghelp -lpsapi -lbcrypt`
  : droid
    ? `-shared -Wl,-soname,libmain.so -Wl,-z,max-page-size=16384 -static-libstdc++ -Wl,--gc-sections -s -Wl,--version-script=${join(out, 'names.txt')} ${HT}/lib/libhermesvm_a.a ${boost} ${jsi} -Wl,--whole-archive ${SDL}/libSDL2.a -Wl,--no-whole-archive -landroid -llog -lOpenSLES -lGLESv1_CM -lGLESv2 -lEGL -ldl -lm`
    : ios
      ? `-Wl,-dead_strip -Wl,-stack_size,0x2000000 ${HT}/lib/libhermesvm_a.a ${boost} ${jsi} -Wl,-force_load,${SDL}/libSDL2main.a ${SDL}/libSDL2.a -ObjC ${['AVFoundation', 'AudioToolbox', 'CoreAudio', 'CoreBluetooth', 'CoreFoundation', 'CoreGraphics', 'CoreHaptics', 'CoreMotion', 'Foundation', 'GameController', 'Metal', 'OpenGLES', 'QuartzCore', 'UIKit', 'UniformTypeIdentifiers'].map((f) => `-framework ${f}`).join(' ')} -liconv`
      : `-Wl,--gc-sections ${HT}/lib/libhermesvm_a.a ${boost} ${jsi} -lSDL2 -lGL -lpthread -ldl -lz`;
if (droid) same(join(out, 'names.txt'), '{ global: JNI_OnLoad; Java_*; SDL_main; local: *; };\n');
if (win) {
  const v = JSON.parse(readFileSync(join(here, '../package.json'), 'utf8')).version, q = `${v.split('.').join(',')},0`;
  same(join(out, 'app.manifest'), '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0"><compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/></application></compatibility><application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings><activeCodePage xmlns="http://schemas.microsoft.com/SMI/2019/WindowsSettings">UTF-8</activeCodePage></windowsSettings></application><trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo></assembly>\n');
  same(join(out, 'res.rc'), `1 ICON "${join(here, 'assets/icon.ico')}"\n1 24 "${join(out, 'app.manifest')}"\n1 VERSIONINFO\nFILEVERSION ${q}\nPRODUCTVERSION ${q}\nBEGIN\nBLOCK "StringFileInfo"\nBEGIN\nBLOCK "040904b0"\nBEGIN\nVALUE "FileDescription", "Sixth Front"\nVALUE "ProductName", "Sixth Front"\nVALUE "FileVersion", "${v}"\nVALUE "ProductVersion", "${v}"\nEND\nEND\nBLOCK "VarFileInfo"\nBEGIN\nVALUE "Translation", 0x409, 1200\nEND\nEND\n`);
  run('x86_64-w64-mingw32-windres', join(out, 'res.rc'), '-O', 'coff', '-o', join(out, 'res.o'));
}
const objs = [], lines = [];
const add = (src, rule) => { const o = join(out, relative(here, src).replace(/[\\/]/g, '_') + (es && !phone && rule === 'cxx' ? '.es' : '') + '.o'); objs.push(o); lines.push(`build ${o}: ${rule} ${src}`); if (/\.S$/.test(src)) lines[lines.length - 1] += ` | ${src.includes('pack.S') ? join(gen, 'pack.bin') : join(dirname(src), 'strings.bin')}`; };
for (const f of readdirSync(join(here, 'src'))) if (f.endsWith('.cpp') || (ios && f.endsWith('.mm'))) add(join(here, 'src', f), 'cxx');
add(join(here, 'third_party/nanovg.c'), 'c');
add(join(gen, 'pack.S'), 'c');
for (const u of ['sixth', 'page']) for (const f of readdirSync(join(gen, u))) if (/\.(c|S)$/.test(f)) add(join(gen, u, f), 'unit');
const exe = join(out, win ? 'SixthFrontNative.exe' : droid ? 'libmain.so' : ios ? 'SixthFront' : es ? 'sixthfront-es' : 'sixthfront');
same(join(out, `build${es && !phone ? '-es' : ''}.ninja`), `rule cxx
  command = ${cxx} -std=c++17 -O2 ${es ? '-DSF_GLES ' : ''}${base} -MMD -MF $out.d -c $in -o $out
  depfile = $out.d
  description = $in
rule c
  command = ${cc} -O2 ${base} -MMD -MF $out.d -c $in -o $out
  depfile = $out.d
  description = $in
rule unit
  command = ${ucc} ${quick ? '-O1' : '-O2'} ${base} -MMD -MF $out.d -c $in -o $out
  depfile = $out.d
  description = $in
rule link
  command = ${cxx.replace(keep, '')} @$out.rsp -o $out
  rspfile = $out.rsp
  rspfile_content = $in ${libs}
  description = $out
${lines.join('\n')}
build ${exe}: link ${objs.join(' ')}
default ${exe}
`);
if (!process.argv.includes('--no-link')) run('ninja', '-C', out, '-f', `build${es && !phone ? '-es' : ''}.ninja`);
