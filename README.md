<div align="center">

<img src="docs/assets/mobile/icon.png" width="112" height="112" alt="" />

# TailRemote Mobile

**Your Mac on your Android phone, made for thumbs.**

A mobile-first fork of [TailRemote](https://github.com/LewisOrton/tailremote)

[**Download for Android**](https://github.com/hexxt-git/tailremote/releases/latest/download/TailRemote-Mobile.apk) &nbsp;·&nbsp; [**Download for Mac**](https://github.com/hexxt-git/tailremote/releases/latest/download/TailRemote-Mac-arm64.dmg) &nbsp;·&nbsp; [Install](#install)

<br />

<img src="docs/assets/mobile/hero.webp" width="100%" alt="Three phones: the list of saved computers, a block game played with on-screen controls, and a Mac desktop with the light keyboard open" />

</div>

<br />

## The idea

Remote desktops are built for a big screen and shrunk onto a phone. This fork starts from the phone: your Mac's display takes the shape of your screen, and the mouse, keyboard and game controls are made for two thumbs.

The streaming is TailRemote's. Your phone and your Mac talk directly over your own [Tailscale](https://tailscale.com) network, with no account and no server in between.

## Controls for what you're doing

Nineteen layouts, sorted by use. Add a Spaces stick, a right-click button, a scroll wheel or hold-to-talk to almost any of them, and set the size, side and opacity.

<table>
  <tr>
    <td width="33%"><img src="docs/assets/mobile/sticks.webp" alt="Two sticks with fire, aim, jump and reload buttons" /><br /><b>Shooter</b><br />Two sticks, or drag the picture to look</td>
    <td width="33%"><img src="docs/assets/mobile/retro.webp" alt="A direction pad and four round buttons" /><br /><b>Platformer</b><br />A pad for retro games and emulators</td>
    <td width="33%"><img src="docs/assets/mobile/racing.webp" alt="A steering stick with gas and brake pedals" /><br /><b>Racing</b><br />A steering stick with pedals</td>
  </tr>
  <tr>
    <td><img src="docs/assets/mobile/strategy.webp" alt="Rows of ability and item keys" /><br /><b>Strategy</b><br />Abilities, items and unit groups</td>
    <td><img src="docs/assets/mobile/player.webp" alt="Rewind, play, skip and volume buttons" /><br /><b>Media</b><br />Play, skip, volume and slides</td>
    <td><img src="docs/assets/mobile/thumbs.webp" alt="Mouse buttons and a wheel in one corner" /><br /><b>Desktop</b><br />Mouse buttons where your thumb already is</td>
  </tr>
</table>

## A real Mac keyboard

<img src="docs/assets/mobile/keyboard.webp" width="100%" alt="The Mac keyboard below the picture in portrait, beside it in landscape, and its settings" />

- `⌘`, `⌥`, `⌃`, `esc`, `tab` and the arrows are always there.
- Letters sit where your phone's keyboard has them. Hold a key for its symbol, or swipe the space bar to move the cursor.
- In landscape it opens beside the picture instead of covering it.
- Three styles, light and dark. Your phone's own keyboard works too.

## Everything else

<img src="docs/assets/mobile/app.webp" width="100%" alt="Five phones: connecting, a Mac desktop, the toolbar, the layout picker and the light settings" />

| | |
| :--- | :--- |
| **Saved computers** | Finds the others on your network, scans the QR code, wakes Macs on the same Wi-Fi and reconnects by itself |
| **Fits your screen** | A virtual display takes your phone's shape and stays clear of the camera. Zoom sets how much fits |
| **Trackpad or touchscreen** | Move a pointer, or tap things directly. Double-tap and hold to drag |
| **Microphone** | Talk to your Mac through your phone, always on or hold-to-talk |
| **Files and clipboard** | Paste text and images from your phone, or send files to the open app |
| **Windows** | One button brings the front window to the screen you're viewing and fills it. Tap again to put it back, hold for full screen |
| **Haptics** | Light ticks on keys and buttons, with adjustable strength |
| **Themes and languages** | Light, dark or automatic, in 9 languages. Some translations are by machine, and corrections are welcome |

The same controls work in a phone's browser, without the app.

## Install

You need an Apple silicon Mac with macOS 13 or later, an Android 10 or later phone, and [Tailscale](https://tailscale.com/download) on both, signed in to the same account. Turn on **HTTPS Certificates** in the [Tailscale admin console](https://login.tailscale.com/admin/dns).

**On your Mac**

1. Open [TailRemote-Mac-arm64.dmg](https://github.com/hexxt-git/tailremote/releases/latest/download/TailRemote-Mac-arm64.dmg) and drag TailRemote to Applications.
2. Open it once. macOS blocks it, because this build is not notarized by Apple. If you trust it, go to **System Settings › Privacy & Security** and choose **Open Anyway**. You can also [build it yourself](docs/DEVELOPMENT.md).
3. Allow **Screen Recording** and **Accessibility** when asked.

**On your phone**

1. Install [TailRemote-Mobile.apk](https://github.com/hexxt-git/tailremote/releases/latest/download/TailRemote-Mobile.apk). Android asks you to allow installs from your browser.
2. Tap **Add computer** and scan the QR code in TailRemote's window on your Mac.

<details>
<summary><b>Set up the microphone</b></summary>

<br />

macOS apps can only hear an audio device, so the Mac needs a virtual one. Install [BlackHole 2ch](https://existential.audio/blackhole/) and choose it as the input in the app you want to talk to. A microphone button then appears in the toolbar. For hold-to-talk, turn on **Settings › Sound › Hold-to-talk button**.

</details>

<details>
<summary><b>Does it work with the original TailRemote?</b></summary>

<br />

Yes. This app connects to the original Mac server, and the original's viewers connect to this one. The extras that need changes on the Mac stay hidden or fall back: the microphone, filling the screen, pasting straight into the open app, camera movement in games and hiding the cursor when a game does.

This fork is only tested with Macs. Automatic updates are off, so new versions come from the [releases page](https://github.com/hexxt-git/tailremote/releases).

</details>

<details>
<summary><b>Build from source</b></summary>

<br />

```sh
# Mac server
./tailrtc/scripts/build_mbedtls_min.sh
./macos/install.sh

# Android app
npm --prefix android ci
bash android/tauri.sh android build --apk --target aarch64 --ci
```

The tools you need are listed in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

</details>

## The original

[TailRemote](https://github.com/LewisOrton/tailremote) is by [Lewis Orton](https://lewiso.com/about). The streaming engine, the Mac, Windows and Linux servers and the web viewer this fork grew from are his work. For Windows, Linux, iPad or official builds, go to the [original project](https://tailremote.com), and [support him](https://buymeacoffee.com/lewisorton) if you like it.

This fork is separate and not endorsed by him. Report problems with it [here](https://github.com/hexxt-git/tailremote/issues), not there.

<br />

<div align="center">
<sub>

[AGPL-3.0](LICENSE) · [Third-party licences](THIRD_PARTY_LICENSES.md) · Not affiliated with Tailscale Inc. or Apple<br />
The pictures show the real app on a drawn desktop and game.

</sub>
</div>
