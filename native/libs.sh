#!/usr/bin/env bash
# Builds what the C++ program stands on, Static Hermes and SDL2, for one system:
#   native/libs.sh host|windows|android|ios|ios-sim      (host comes first: it makes the compiler the others use)
# LIBS: where it all goes (its env.sh then sets everything native/build.mjs wants). HERMES, SDL_SRC: their sources,
# fetched if not there. Android: NDK, and ABI (arm64-v8a if not said). Windows: the mingw-w64 compilers.
set -euo pipefail
N="$(cd "$(dirname "$0")" && pwd)"; LIBS="${LIBS:-$N/build/libs}"; mkdir -p "$LIBS"
HERMES_AT=ea24943135010fa831ad40ec988063b00fe56b0d SDL_AT=978a6f7125d5e405b10380542095a5ded5827256
fetch() { [ -e "$1/.git" ] || { git init -q "$1"; git -C "$1" fetch -q --depth 1 "$2" "$3"; git -C "$1" checkout -q FETCH_HEAD; }; }
export HERMES="${HERMES:-$LIBS/hermes}" SDL_SRC="${SDL_SRC:-$LIBS/sdl}"
fetch "$HERMES" https://github.com/facebook/hermes "$HERMES_AT"
fetch "$SDL_SRC" https://github.com/libsdl-org/SDL "$SDL_AT"
H="-S $HERMES -G Ninja -DCMAKE_BUILD_TYPE=Release -DHERMES_ENABLE_TEST_SUITE=OFF -DHERMES_ENABLE_INTL=OFF -DHERMES_ENABLE_NAPI=OFF"
C="$H -DHERMES_UNICODE_LITE=ON -DIMPORT_HOST_COMPILERS=$LIBS/host/ImportHostCompilers.cmake"
S="-S $SDL_SRC -G Ninja -DCMAKE_BUILD_TYPE=Release -DSDL_SHARED=OFF -DSDL_STATIC=ON -DSDL_TEST=OFF"
runtime() { ninja -C "$1" hermesvm_a boost_context jsi; }
case "$1" in
  host)
    cmake $H -DHERMES_UNICODE_LITE=ON -B "$LIBS/host"
    ninja -C "$LIBS/host" hermesc shermes hermesvm_a boost_context jsi ;;
  windows)
    cat > "$LIBS/mingw.cmake" <<'T'
set(CMAKE_SYSTEM_NAME Windows)
set(CMAKE_SYSTEM_PROCESSOR x86_64)
set(CMAKE_C_COMPILER x86_64-w64-mingw32-gcc-posix)
set(CMAKE_CXX_COMPILER x86_64-w64-mingw32-g++-posix)
set(CMAKE_ASM_COMPILER x86_64-w64-mingw32-gcc-posix)
set(CMAKE_RC_COMPILER x86_64-w64-mingw32-windres)
set(CMAKE_FIND_ROOT_PATH /usr/x86_64-w64-mingw32)
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE ONLY)
T
    # (shim: headers Hermes wants that mingw names or fills differently)
    CPATH="$N/shim" cmake $C -DCMAKE_TOOLCHAIN_FILE="$LIBS/mingw.cmake" "-DCMAKE_CXX_FLAGS=-I$HERMES/external/llvh/lib/Support" -B "$LIBS/h-windows"
    CPATH="$N/shim" runtime "$LIBS/h-windows"
    cmake $S -DCMAKE_TOOLCHAIN_FILE="$LIBS/mingw.cmake" -DCMAKE_INSTALL_PREFIX="$LIBS/s-windows" -B "$LIBS/b-windows"
    ninja -C "$LIBS/b-windows" install ;;
  android)
    K="${ABI:-arm64-v8a}"
    T="-DCMAKE_TOOLCHAIN_FILE=$NDK/build/cmake/android.toolchain.cmake -DANDROID_ABI=$K -DANDROID_PLATFORM=android-24 -DANDROID_STL=c++_static"
    cmake $C $T -DHERMES_ENABLE_TOOLS=OFF -B "$LIBS/h-$K"
    runtime "$LIBS/h-$K"
    cmake $S $T -DSDL_RENDER=OFF -DSDL_VULKAN=OFF -DSDL_HIDAPI=OFF -B "$LIBS/s-$K"
    ninja -C "$LIBS/s-$K" SDL2-static ;;
  ios|ios-sim)
    K=ios; A=arm64; R=iphoneos
    if [ "$1" = ios-sim ]; then K=sim; A="$(uname -m)"; R=iphonesimulator; fi
    T="-DCMAKE_SYSTEM_NAME=iOS -DCMAKE_SYSTEM_PROCESSOR=$A -DCMAKE_OSX_ARCHITECTURES=$A -DCMAKE_OSX_SYSROOT=$R -DCMAKE_OSX_DEPLOYMENT_TARGET=15.0"
    cmake $C $T -DHERMES_ENABLE_TOOLS=OFF -B "$LIBS/h-$K"
    runtime "$LIBS/h-$K"
    cmake $S $T -DSDL_RENDER=OFF -DSDL_VULKAN=OFF -DSDL_METAL=OFF -DSDL_HIDAPI=OFF -B "$LIBS/s-$K"
    ninja -C "$LIBS/s-$K" SDL2-static SDL2main ;;
  *) echo "for what? host, windows, android, ios or ios-sim" >&2; exit 1 ;;
esac
cat > "$LIBS/env.sh" <<T
export HERMES='$HERMES' SDL_SRC='$SDL_SRC' HERMES_BUILD='$LIBS/host' HERMES_WIN='$LIBS/h-windows' SDL_WIN='$LIBS/s-windows' PHONE_LIBS='$LIBS'
T
