#!/usr/bin/env bash
# Packs the C++ program (build it first: ABI=... node native/build.mjs android) into
# native/build/SixthFrontNative.apk. ABIS: the processors to pack, arm64-v8a if not said.
# Needs a JDK, the Android build tools (BUILD_TOOLS; R8 names a newer r8.jar: the one in them fails on a JDK 21), platform 34 (ANDROID_JAR) and SDL2's source (SDL_SRC).
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT="$(pwd)"; N="$ROOT/native"; OUT="$N/build/apk"; ABIS="${ABIS:-arm64-v8a}"
rm -rf "$OUT"; mkdir -p "$OUT/java" "$OUT/classes" "$OUT/lib"
VERSION="$(node -p "require('./package.json').version")"
CODE="$(sed -n 's/.*android:versionCode="\([0-9]*\)".*/\1/p' android/AndroidManifest.xml)"
sed "s/@CODE@/$CODE/; s/@NAME@/$VERSION/" "$N/android/AndroidManifest.xml" > "$OUT/AndroidManifest.xml"
cp -R "$SDL_SRC/android-project/app/src/main/java/org" "$N/android/java/com" "$OUT/java/"
# the converted game calls deeper than a Java thread's megabyte of stack allows
grep -q 'new Thread(new SDLMain(), "SDLThread")' "$OUT/java/org/libsdl/app/SDLActivity.java"
sed -i 's/new Thread(new SDLMain(), "SDLThread")/new Thread(null, new SDLMain(), "SDLThread", 64 << 20)/' "$OUT/java/org/libsdl/app/SDLActivity.java"
# SDL's own USB driver for game controllers isn't in the program (Android brings them in itself)
grep -q 'mHIDDeviceManager = HIDDeviceManager.acquire(this);' "$OUT/java/org/libsdl/app/SDLActivity.java"
sed -i '/mHIDDeviceManager = HIDDeviceManager.acquire(this);/d' "$OUT/java/org/libsdl/app/SDLActivity.java"
javac --release 8 -nowarn -Xlint:-options -classpath "$ANDROID_JAR" -d "$OUT/classes" $(find "$OUT/java" -name '*.java') 2>&1 | grep -v '^Note:' || true
java -cp "${R8:-$BUILD_TOOLS/lib/d8.jar}" com.android.tools.r8.D8 --release --min-api 24 --lib "$ANDROID_JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class')
"$BUILD_TOOLS/aapt" package -f -M "$OUT/AndroidManifest.xml" -S "$ROOT/android/res" -I "$ANDROID_JAR" -F "$OUT/a.apk"
for a in $ABIS; do mkdir -p "$OUT/lib/$a"; cp "$N/build/$a/libmain.so" "$OUT/lib/$a/"; done
(cd "$OUT" && zip -q -9 a.apk classes.dex $(find lib -name '*.so'))
"$BUILD_TOOLS/zipalign" -f -p 4 "$OUT/a.apk" "$OUT/b.apk"
"$BUILD_TOOLS/apksigner" sign --ks "$ROOT/android/debug.keystore" --ks-pass pass:android --key-pass pass:android \
  --ks-key-alias sixthfront --out "$N/build/SixthFrontNative.apk" "$OUT/b.apk"
"$BUILD_TOOLS/apksigner" verify "$N/build/SixthFrontNative.apk"
ls -lh "$N/build/SixthFrontNative.apk"
