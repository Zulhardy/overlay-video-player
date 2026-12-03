# Changelog

All notable changes to this project are documented in this file.

## [2.2.0] - 2026-12-03

### Added

- A new **Updates** page in the settings window, between Send to Overlay and About. It shows your version, the update status, a **Check for updates** button, and the release notes from GitHub Releases (version, date and changes).
- **Check for updates on startup** (on by default) tells you when a new version is out and downloads nothing.
- **Automatically install updates** (off by default) downloads the installer, checks its SHA-256 checksum, and asks you to restart. Windows asks for administrator permission only if the overlay was installed for all users.
- Both settings are kept between restarts.

### Changed

- The installer now asks whether to install for all users or only for you, and lets you choose the folder. Updates keep the choice you made.

## [2.1.1] - 2026-12-02

### Fixed

- The Play and Remove buttons in the Favourites list were unreadable in dark mode. They now match the other buttons.

### Changed

- The Load window button "Play & back to game" is now "Play Video".
- Send to Overlay: the clipboard help now reads "Copy the link from your browser's address bar with Ctrl + C, then press Ctrl + Alt + V to send it to the overlay." It now sits above the Button key card.

## [2.1.0] - 2026-12-02

### Changed

- The Move overlay button (four arrows) is replaced by a title bar along the top of the panel. Press, hold and drag it to move the panel, and release to let go.
- Back, the video title, Browser view and Quit now sit on the title bar.
- In Browser view (Ctrl+Alt+F) the page starts below the title bar so nothing is hidden behind it.

## [2.0.1] - 2026-12-02

### Changed

- The program file is now `ovp.exe` and the installer is `ovp-setup-<version>.exe`, to match the project name (overlay-video-player).

### Added

- The installer includes a plain-text copy of the user guide (`README.txt`).

## [2.0.0] - 2026-12-02

### Added

- First release.
