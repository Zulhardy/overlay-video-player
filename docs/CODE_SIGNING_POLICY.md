# Code signing policy

**Status: planned, not yet in place.** The installers published so far are not code-signed, so Windows SmartScreen or antivirus software may warn before they run.

The plan is free code signing from [SignPath.io](https://signpath.io), with a certificate from [SignPath Foundation](https://signpath.org). This page describes the policy that will apply once signing is set up.

It will apply to the Windows installer published in the
[GitHub releases](https://github.com/Zulhardy/overlay-video-player/releases) of this project.
Only builds made from the source code in this repository will be signed.

## Team roles

| Role | Who | What they do |
|---|---|---|
| Author | [Zulhardy](https://github.com/Zulhardy) | Writes and commits the code |
| Reviewer | [Zulhardy](https://github.com/Zulhardy) | Reviews every change from outside contributors before it is merged |
| Approver | [Zulhardy](https://github.com/Zulhardy) | Approves each signing request, one release at a time |

Everyone with access to the repository or to SignPath uses multi-factor authentication.

## Privacy

- The overlay does not collect or send usage data, and it has no automatic updater.
- It loads the websites and files you ask it to play. Those sites see the requests, as they would in a browser.
- It runs a small control server that listens on `127.0.0.1` only (your own PC). It is used by the **Send to Overlay** browser button and needs a private key kept in your settings file.
- Settings, favourites and logs are stored on your PC (next to the program, or in `%APPDATA%\Video Player Overlay`). Nothing is uploaded.

## Reporting a problem

If you think a published build is unwanted or harmful, open an issue at
<https://github.com/Zulhardy/overlay-video-player/issues>.
