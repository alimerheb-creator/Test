# Sixth Front in C++

The same game as everywhere else, as a program without a browser. Static Hermes turns the game's JavaScript
(`js/`, the add-ons in `mods/`) into C, and the hand-written C++ in `src/` is everything a browser would be: the
window, OpenGL, the page and its styles, 2D canvases, sound, saves, input and the network.

| | |
|---|---|
| `bundle.mjs` | the game and its add-ons as one script, and the files that go inside the program |
| `split.py` | cuts the converted C into pieces that compile side by side |
| `js/platform.js` | what a browser offers a page, on top of the C++ functions (`__n`) |
| `src/` | the program. `phone*.` is what only phones have: touch, tilt, screen edges, their network |
| `libs.sh` | builds Hermes and SDL2 for a system |
| `build.mjs` | builds the program |
| `android/`, `ios/` | the apps around it |

## Building

```
native/libs.sh host                     # once; then for each system wanted:
native/libs.sh windows                  # or android (NDK set), ios, ios-sim (on a Mac)
. native/build/libs/env.sh
node native/build.mjs windows           # native/build/windows/SixthFrontNative.exe
ABI=arm64-v8a node native/build.mjs android && native/android/build-apk.sh   # NDK, BUILD_TOOLS and ANDROID_JAR set
node native/build.mjs ios && native/ios/build-ipa.sh ios
```

GitHub builds the iPhone/iPad app whenever something in `native/` changes (`.github/workflows/ios-native.yml`) and
commits it to `ipa/SixthFrontNative.ipa`; what it reported on the simulator goes to `native/ios/test/`.

The apps have their own names (`com.sixthfront.nativegame`), so they install next to the regular ones. Android needs
a 64-bit phone with Android 7 or newer, iPhones and iPads iOS 15.

## Trying it out

`node native/build.mjs linux` makes `native/build/linux/sixthfront`. These variables help:

- `SF_TEST=file.js` runs a script once the page is there; `SF_STATS=1` says how long frames take
- `SF_SIZE=1280x720`, `SF_SCALE=1.5`, `SF_DATA=folder` (saves), `SF_QUERY=?...`, `SF_NOVSYNC=1`
- `--es` when building makes `sixthfront-es`, which draws as phones do (OpenGL ES); with `SF_TOUCH=1` the mouse is a
  finger, and `SF_INSET=top,right,bottom,left` stands in for the notch
