# Development, Packaging & Testing

This document covers building TailRemote from source, signing/notarizing macOS releases, and running end-to-end tests.

---

## Build from Source

### macOS
Requires Xcode Command Line Tools (Swift 5.10+) and CMake on Apple Silicon (macOS 13.0+):

```sh
./tailrtc/scripts/build_mbedtls_min.sh
./macos/install.sh
open ~/Applications/TailRemote.app
```

This builds `TailRemote.app`, installs it to `~/Applications/TailRemote.app`, and symlinks the CLI to `/opt/homebrew/bin/tailremote` (or `~/.local/bin/tailremote` when `/opt/homebrew/bin` is unavailable or not writable).

Settings are persisted in `~/Library/Application Support/TailRemote/settings.json`.

### Android app
Lives in `android/`: a Tauri 2 launcher in `android/ui/`, with the viewer from `web/` packed into the APK. Requires Node, Rust 1.96+, JDK 21 and the Android command line tools with `platform-tools`, `platforms;android-37.0`, `build-tools;36.0.0` and an NDK:

```sh
rustup target add aarch64-linux-android
npm --prefix android ci
bash android/tauri.sh android build --apk --target aarch64 --ci
```

`tauri.sh` finds Homebrew's Android tools and JDK 21. Set `ANDROID_HOME`, `NDK_HOME` or `JAVA_HOME` to use others.

The APK lands in `android/src-tauri/gen/android/app/build/outputs/apk/universal/release/`. It is signed with the building computer's debug key (`~/.android/debug.keystore`). Android only installs an update signed with the same key, so keep a copy of that file: with another key the app has to be uninstalled first, which deletes its saved computers.

The icon layers are in `android/icon/`. After changing them run `bash android/tauri.sh icon icon/icon.json` and delete the generated `src-tauri/icons/ios` folder.

### Compatibility between app and server
An installed app carries its own copy of the viewer, so it meets older and newer servers. `web/compat.js` explains the rules:

- Give every new ability of the server a name in `features` (`HostControllerRoutes.swift`), and check it with `supports(host, name)` before using it.
- Servers without `features`, such as the original TailRemote, have to keep working.
- Raise `minClient` or `MIN_HOST_PROTOCOL` only when the other side would really break. The viewer then says which side to update.

### Windows
Requires CMake 3.24+ and Visual Studio 2022 Build Tools. See [windows/README.md](../windows/README.md) for full Windows setup and build instructions:

```powershell
.\windows\build.ps1 -Architecture x64
```

### Omarchy / Arch Linux
Requires CMake, Ninja, GCC, `wayland`, `wayland-protocols`, `libpipewire`, `wl-clipboard`, and `curl`:

```sh
./tailrtc/scripts/build_mbedtls_min.sh
cmake -S linux -B linux/build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build linux/build
ctest --test-dir linux/build --output-on-failure
```

### Slim WebRTC Source Build (macOS Benchmark / Receiver Harness Only)
Production macOS, Windows, and Linux builds use the in-tree C `tailrtc/` engine. If you want to run the macOS head-to-head `MediaTransport` benchmark against libwebrtc M158 as a reference receiver:

```sh
# macOS: build slim WebRTC.xcframework for the reference receiver / benchmark harness
./scripts/webrtc/build-macos.sh
TAILREMOTE_WEBRTC_LOCAL_PATH=/path/to/WebRTC.xcframework swift test --package-path macos
```

---

## Packaging & Notarization (macOS Release)

To build a signed `.dmg` and `.zip` for distribution (requires a `Developer ID Application` certificate):

```sh
# One-time setup for Apple notarization credentials
xcrun notarytool store-credentials tailremote \
  --apple-id <your-apple-id> \
  --team-id <YOUR_TEAM_ID> \
  --password <app-specific-password>

# Build, sign with hardened runtime, notarize, and staple
NOTARY_PROFILE=tailremote ./macos/release.sh
```

Output artifacts are written to `macos/dist/`.

---

## End-to-End Tests

With a virtual display active on macOS, run the visual input fixture on the host:

```sh
swift tests/e2e/input-fixture.swift
```

On the viewer machine (Chrome + Node.js 22+):

```sh
HEADED=1 node tests/e2e/viewer.mjs "$HOST_URL/display/virtual" --fixture
```
