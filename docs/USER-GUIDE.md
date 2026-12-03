# Overlay Video Player — User guide

Overlay Video Player plays video in a small window that stays on top of your game or other programs. It plays video exactly as the website serves it: it does not block, mute or skip ads, does not change a website's data or sign-in, and does not hide what it is from websites.

## Before you start

- **Windows 10 or 11.**
- **Set your game to borderless or windowed fullscreen** in its display settings. In true exclusive fullscreen the overlay cannot show on top.
- The overlay is a normal program. It does not hook into, read or change your application files.

## Install and start

- **Installer:** run `ovp-setup-<version>.exe` and follow the steps. The first page asks whether to install **for all users** (Windows asks for administrator permission) or **only for you** (no permission needed), and you can choose the folder. It adds a Start menu entry (and an optional desktop shortcut) and can start the app when it finishes. Settings, favourites and logs are kept in `%APPDATA%\Video Player Overlay` whichever you choose. A plain-text copy of this guide, `README.txt`, is installed with the app.
- **A build folder:** run `ovp.exe` (the README shows how to build one). Settings and logs are kept next to the program, or in `%APPDATA%\Video Player Overlay` if that folder cannot be written to.
- The program is not signed, so Windows SmartScreen or antivirus software may warn before it runs.

The program keeps running in the system tray (near the clock). Right-click its icon for the menu. To quit, press **Ctrl+Alt+Q**, use the tray menu, or click the **✕** on the overlay's title bar twice.

## Play something

You can start a video in three ways:

1. **Load window:** press **Ctrl+Alt+L** (or tray menu → Load video…), paste a link or choose a file, then press **Play Video**. Links can be web pages with a video, playlists and live streams, or a video file on your PC.
2. **Clipboard:** copy a link, then press **Ctrl+Alt+V** anywhere. The overlay plays it.
3. **Browser button:** see "Send to Overlay" below. One click in your browser moves the video you are watching, at the same moment, into the overlay.

## The overlay

Move the mouse over the overlay and its controls appear, including the title bar along the top.

| Where | Control | What it does |
|---|---|---|
| Title bar, left | **Back** (arrow) | Goes to the previous page, like a browser's Back. Greyed out when there is nowhere to go back to. |
| Title bar, right | **Browser view** | Fills the overlay with the whole page so you can browse or search. Press again to go back to video only. |
| Title bar, right | **✕** | Quits the program. Click twice. |
| Bottom bar, top row | Opacity slider | Makes the overlay see-through so you can watch your game through it. |
| Bottom bar, top row | **★** Favourites | Pin this video or playlist, or play a pinned one. |
| Bottom bar, top row | **⟳**, **folder**, **eye** | Reload the page, load another video, hide the overlay. |
| Bottom bar | **⏮ ⏪ ▶ ⏩ ⏭** | Previous video in a playlist, back 10 s, play or pause, forward 10 s, next video in a playlist. |
| Bottom bar | Seek bar, time | Jump to a point in the video. |
| Bottom bar | **🔊** and volume | Mute and volume. |
| Bottom bar | **CC** and **⚙** | Subtitles on or off, and choose a language or automatic translation. |
| Bottom bar | Wrench icon | Opens the settings window. |


**Moving the overlay.** The title bar runs along the top of the overlay and shows the video title. Press and hold the left mouse button on it, drag the overlay where you want it, and release to let go.

Good to know:

- Drag the title text or the empty part of the bar. The Back, Browser view and ✕ buttons on the bar click normally.
- The overlay stays inside the screen. If you push the mouse past the edge of the screen, the overlay stops at the edge and the move ends by itself, even if you are still holding the button.
- If the overlay loses focus while you are moving it (for example you switch to another window), the move is cancelled. The overlay then stays where it was last.
- The title bar is for quick repositioning. To set the overlay's position **and size** and have them saved, use **Edit layout** (below).

Two other things move differently from the title bar:

- **Edit layout** (Ctrl+Alt+E) is an ordinary drag: press, hold and drag the overlay, or drag an edge to resize it.
- The small **hidden pill** (when the overlay is hidden) moves with press, hold and drag. A plain click on it shows the overlay or plays and pauses.

## Hide and show

Press **Ctrl+Alt+O** to hide the overlay. It shrinks to a small pill with two buttons: an eye to show the overlay again, and play or pause, so you can keep the sound going. Press **Ctrl+Alt+O** again, or click the eye, to bring the overlay back. The program keeps running while hidden.

## Edit layout (move, resize and save)

1. Press **Ctrl+Alt+E**. The overlay gets a dashed gold outline.
2. Drag the overlay to move it, or drag its edges to resize it.
3. Press **Ctrl+Alt+E** again to save. If you drop the overlay near a corner of the screen, it snaps into that corner.

The overlay can never be dragged off the screen. **Reset to top-left** (Appearance page or the tray menu) puts it back in the top-left corner.

## Click-through

Press **Ctrl+Alt+T** and your mouse clicks go through the overlay to the game underneath, so the video is just a picture on top. Press **Ctrl+Alt+T** again, or use the tray menu, to turn it off. You cannot click the overlay's own buttons while click-through is on, so use the hotkeys or the tray menu.

## Video fills overlay

By default the overlay shows only the video and hides the rest of the web page around it. **Ctrl+Alt+F** (or the Browser view button) switches to the whole page so you can search, then back again. This only changes how the page is shown on your screen. It does not change the website.

## Send to Overlay (browser button)

This moves what you are watching in your browser into the overlay, at the same video, playlist and time, and pauses the browser tab.

1. Open the settings window (**Ctrl+Alt+L**, then **Send to Overlay**), or tray menu → Set up "Send to Overlay" browser button…
2. Press **Set up browser button…**. A page opens in your browser. Drag the **▶ Send to Overlay** button onto your bookmarks bar (show it with Ctrl+Shift+B). If dragging does not work, use **Copy button code** and paste it as the address of a new bookmark.
3. On a video page, click the **▶ Send to Overlay** bookmark. A small window says "Sent" and closes itself.

No button? Copy the link from your browser's address bar with **Ctrl+C**, then press **Ctrl+Alt+V** to send it to the overlay.

The button carries a private key that lets it talk to the overlay on your PC. If you shared the button by mistake, press **New key for the browser button…** (on the same page or in the tray menu). The old button stops working, and you add the new one.

## Favourites

Press **★** on the overlay, or use the Favourites box on the Play page, to pin the current video or playlist. Pinned items play again with one click.

## Subtitles

**CC** turns subtitles on or off (**Ctrl+Alt+C**). The **⚙** next to it picks the subtitle language or automatic translation, where the video offers them.

## Settings window

Open it with **Ctrl+Alt+L**. It is one fixed-size window with these pages:

- **Play:** load a video or file, favourites.
- **Appearance:** Dark or Light theme, opacity, Video fills overlay, click-through, Edit layout, Reset position.
- **Hotkeys:** click **Change** next to an action, then press the new combination. Esc cancels. Use Ctrl, Alt, Shift or Win with a key; F1 to F12 can also be used alone. **Reset all to defaults** restores the list.
- **Send to Overlay:** the browser button and its key.
- **Updates:** your version, whether a newer one is out, and the release notes from GitHub. See "Updates" below.
- **About:** the version, the licence and the log folder.

## Updates

Open **Settings window → Updates**. It shows the version you have, whether a newer one is out, and the release notes from GitHub Releases. **Check for updates** looks right now.

- **Check for updates on startup** (on by default): shortly after the overlay starts it checks GitHub. If a new version is out you get a notification and a dot on **Updates**. Nothing is downloaded until you press **Download and install**.
- **Automatically install updates** (off by default): the overlay downloads the new installer in the background, checks it against the checksum GitHub publishes, and asks **Restart now** or **Later**. Later installs it the next time you quit. The installer runs without windows and installs the same way as before: Windows asks for administrator permission only if the overlay was installed for all users.

Only a copy installed with `ovp-setup-<version>.exe` can update itself. A copy run from a build folder is told about new versions and gets a button to the release page. A download that does not match its checksum is deleted and never run.

## Hotkeys (defaults)

All hotkeys work while you are in your application.

| Hotkey | Action |
|---|---|
| Ctrl+Alt+O | Hide or show the overlay |
| Ctrl+Alt+L | Open the settings window |
| Ctrl+Alt+V | Play the link on the clipboard |
| Ctrl+Alt+P | Play or pause |
| Ctrl+Alt+← / → | Back or forward 10 seconds |
| Ctrl+Alt+↑ / ↓ | Volume up or down |
| Ctrl+Alt+N | Mute |
| Ctrl+Alt+C | Subtitles on or off |
| Ctrl+Alt+PgDn / PgUp | Next or previous video in a playlist |
| Ctrl+Alt+E | Edit layout (press again to save) |
| Ctrl+Alt+T | Click-through on or off |
| Ctrl+Alt+F | Video fills overlay on or off |
| Ctrl+Alt+- / = | Opacity down or up |
| Ctrl+Alt+S | Save a debug screenshot to the log folder |
| Ctrl+Alt+Q | Quit |

If another application already uses a combination, the Hotkeys page tells you and you can pick a different one.

## If something is wrong

- **The overlay does not show over the application:** use borderless or windowed fullscreen, not exclusive fullscreen.
- **Sound but a black picture:** the overlay checks for this and switches to a safer graphics mode by itself, then restarts. Give it about half a minute.
- **A hotkey does nothing:** another program may be using it. Change it on the Hotkeys page.
- **You cannot click the overlay:** click-through may be on. Press **Ctrl+Alt+T**.
- **The overlay is gone:** it may be hidden. Press **Ctrl+Alt+O**.
- **Logs:** Settings window → About → Open log folder. The file `overlay.log` helps when reporting a problem.

## Remove it

If you installed it with an installer, remove it in Windows Settings → Apps → Installed apps. Otherwise delete the program folder. Your settings and favourites are in `config.json` next to the program, or in `%APPDATA%\Video Player Overlay`. Delete those too for a clean removal.
