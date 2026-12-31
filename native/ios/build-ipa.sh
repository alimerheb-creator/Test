#!/usr/bin/env bash
# Packs the C++ program (node native/build.mjs ios, or ios-sim) as an iPhone/iPad app. On a Mac with Xcode.
#   native/ios/build-ipa.sh ios      -> native/build/SixthFrontNative.ipa (unsigned: Sideloadly or AltStore sign it)
#   native/ios/build-ipa.sh ios-sim  -> native/build/sim/SixthFront.app for the simulator
set -euo pipefail
cd "$(dirname "$0")/../.."
N="$PWD/native"; K="${1:-ios}"; D="$N/build/$([ "$K" = ios ] && echo ios || echo sim)"
SDK=$([ "$K" = ios ] && echo iphoneos || echo iphonesimulator)
APP="$D/SixthFront.app"; rm -rf "$APP"; mkdir -p "$APP"
VERSION="$(node -p "require('./package.json').version")"
BUILD="$(sed -n 's/.*android:versionCode="\([0-9]*\)".*/\1/p' android/AndroidManifest.xml)"
xcrun actool ios/SixthFront/Assets.xcassets --compile "$APP" --platform "$SDK" --minimum-deployment-target 15.0 \
  --target-device iphone --target-device ipad --app-icon AppIcon --output-partial-info-plist "$D/icons.plist" > "$D/actool.txt"
cat > "$APP/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleDevelopmentRegion</key><string>en</string>
<key>CFBundleDisplayName</key><string>Sixth Front C++</string>
<key>CFBundleName</key><string>Sixth Front C++</string>
<key>CFBundleExecutable</key><string>SixthFront</string>
<key>CFBundleIdentifier</key><string>com.sixthfront.nativegame</string>
<key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$VERSION</string>
<key>CFBundleVersion</key><string>$BUILD</string>
<key>CFBundleSupportedPlatforms</key><array><string>$([ "$K" = ios ] && echo iPhoneOS || echo iPhoneSimulator)</string></array>
<key>MinimumOSVersion</key><string>15.0</string>
<key>LSRequiresIPhoneOS</key><true/>
<key>UIDeviceFamily</key><array><integer>1</integer><integer>2</integer></array>
<key>UIRequiredDeviceCapabilities</key><array><string>$([ "$K" = ios ] && echo arm64 || uname -m)</string></array>
<key>UIRequiresFullScreen</key><true/>
<key>UIApplicationSupportsIndirectInputEvents</key><true/>
<key>UIStatusBarHidden</key><true/>
<key>UILaunchScreen</key><dict><key>UIColorName</key><string>LaunchBackground</string></dict>
<key>UISupportedInterfaceOrientations</key><array><string>UIInterfaceOrientationLandscapeLeft</string><string>UIInterfaceOrientationLandscapeRight</string></array>
<key>UISupportedInterfaceOrientations~ipad</key><array><string>UIInterfaceOrientationLandscapeLeft</string><string>UIInterfaceOrientationLandscapeRight</string></array>
<key>NSMotionUsageDescription</key><string>Fly the jets by tilting your device.</string>
<key>ITSAppUsesNonExemptEncryption</key><false/>
</dict></plist>
P
/usr/libexec/PlistBuddy -c "Merge $D/icons.plist" "$APP/Info.plist"
plutil -convert binary1 "$APP/Info.plist"
cp "$D/SixthFront" "$APP/SixthFront"
printf 'APPL????' > "$APP/PkgInfo"
if [ "$K" = ios ]; then
  strip -x "$APP/SixthFront"
  rm -rf "$D/Payload" "$N/build/SixthFrontNative.ipa"; mkdir -p "$D/Payload"; cp -R "$APP" "$D/Payload/"
  (cd "$D" && zip -qry9 "$N/build/SixthFrontNative.ipa" Payload)
  ls -lh "$N/build/SixthFrontNative.ipa"
fi
