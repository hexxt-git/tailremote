#!/bin/bash
# Runs the Tauri CLI with the Android toolchain set up. Example: ./tauri.sh android build --apk --target aarch64
set -euo pipefail
cd "$(dirname "$0")"
export ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
if [ -z "${NDK_HOME:-}" ]; then
  NDK_HOME="$(printf '%s\n' "$ANDROID_HOME"/ndk/* | sort -V | tail -1)"
fi
export NDK_HOME
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home}"
exec node_modules/.bin/tauri "$@"
