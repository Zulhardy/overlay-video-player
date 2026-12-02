# IMPORTANT!

**New here? Read the [User guide](docs/USER-GUIDE.md).** It covers playing a video, the panel's buttons, the hotkeys, and how to move the window: the top-left Move overlay button is one click to pick the panel up and one click to put it down, not click, hold and drag.

Set your game to borderless or windowed fullscreen in its display settings. In true exclusive fullscreen the overlay cannot show on top.

# Overlay Video Player

An always-on-top video overlay for Windows. It plays YouTube videos, videos on web pages and video files in a small window on top of your game.

## What it does not do

The overlay plays video exactly as the website serves it. It does not block, mute or skip advertisements, does not change a website's data or sign-in, and does not hide what it is from websites. YouTube ads play as normal. It does not sign in to YouTube, so watch progress is not synced to an account; the **Send to Overlay** browser button carries a video and its current time over from your normal browser.

## Code signing policy

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See the [code signing policy](docs/CODE_SIGNING_POLICY.md) for who approves releases and what the app does with your data.

## FOR DEVELOPERS
## Run from source

Requires Windows and Node.js 22.12 or newer. Quit any other running copy of the overlay first (`Ctrl+Alt+Q`).

```powershell
npm ci
```

```powershell
npm start
```

The first start may take longer while Electron is downloaded. For games, use borderless or windowed fullscreen. Press `Ctrl+Alt+L` to load a video.

## Build a copy

```powershell
npm run package
```

This writes an unsigned Windows copy to `dist\Overlay Video Player-win32-x64\` (ignored by Git). Run `ovp.exe` from there. Settings and logs are written next to the program, or to `%APPDATA%\Video Player Overlay` if that folder cannot be written to. Because the copy is not signed, antivirus software or Windows SmartScreen may warn about it.

The copy is a plain folder, so you can make an installer from it with any installer tool you like.

## Make your own version

Fork the repository, change what you like, and run it with `npm start`.

| Path | What it is |
|---|---|
| `src/main.js` | The main program: windows, hotkeys, tray, settings, the local control server |
| `src/panel.html`, `src/panel.js` | The overlay panel and its buttons |
| `src/loader.html`, `src/loader.js` | The settings window |
| `src/preload.js` | The bridge between the windows and the main program |
| `src/inject.js` | Small scripts the panel runs inside the video page to control playback |
| `profiles/default.json` | Where the panel starts on screen |
| `assets/` | The app icon |
| `scripts/package.js` | The build script behind `npm run package` |

To rename it, change `productName` in `package.json` and `name` and `executableName` in `scripts/package.js`, and replace the icon files in `assets/`. Settings, logs and caches are written to the project folder and are ignored by Git.

## Licence

MIT. See [LICENSE](LICENSE).
