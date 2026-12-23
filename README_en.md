# Mmix

**A desktop-first personal music hub**: pull NetEase Cloud Music, local files and future sources into one playback queue, then cast it to this machine or a Xiaomi AI speaker.

[简体中文](./README.md)

```text
Status: M1 NetEase playback · M2 local scan & playback · M3 Xiaomi speaker · M4 live local/speaker switching — all done
```

<p align="center">
  <a href="https://github.com/dacj4n/Mmix">
    <img src="apps/desktop/assets/icon.png" alt="Mmix" width="420" />
  </a>
</p>

## Table of contents

- [Design principles](#design-principles)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Runtime architecture](#runtime-architecture)
- [Requirements](#requirements)
- [Getting started](#getting-started)
- [Packaging and release](#packaging-and-release)
- [Configuration](#configuration)
- [Usage](#usage)
- [Project layout](#project-layout)
- [API overview](#api-overview)
- [Media gateway and seeking](#media-gateway-and-seeking)
- [Security and privacy](#security-and-privacy)
- [Known limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Troubleshooting](#troubleshooting)

## Design principles

```text
Sources (NetEase / local files / future third parties)
        ↓
One shared queue and playback state
        ↓
Media gateway (signed URL + Range + seek)
        ↓
Playback targets (local player / Xiaomi speaker / future devices)
```

- A source only provides tracks, playlists and stream URLs.
- The queue is bound to neither a source nor a device.
- The Xiaomi speaker is an independent device capability; it never depends on a NetEase login.
- Local playback and the speaker share the same track, the same queue and the same position.

## Features

### Player

- Player mode that works without any login
- NetEase QR login with a Cookie-login fallback
- NetEase personal playlists, liked songs, and track search
- "Play all" from a playlist, full queue, previous / next, auto-advance
- Order, list loop, shuffle, single-track repeat, persisted locally
- Position, volume, speed and mute controls
- Queue panel with jump-to-current-track
- Full-screen now-playing view, LRC plus translated lyrics, highlight and click-to-seek
- Fluid full-width layout, custom window chrome, floating scrollbars

Global shortcuts:

| Key                     | Action                        |
| ----------------------- | ----------------------------- |
| `Space`                 | Play / pause                  |
| `←` / `→`               | Seek back / forward 5 seconds |
| `Ctrl + ←` / `Ctrl + →` | Previous / next track         |
| `↑` / `↓`               | Volume ±5                     |
| `M`                     | Mute                          |
| `L`                     | Open now-playing              |
| `Esc`                   | Close overlays                |

### Local music

- Reads the system music folder by default
- Add / remove local music folders
- Recursive scan of MP3, FLAC, WAV, M4A, AAC, OGG and Opus
- Parses title, artists, album, duration, bitrate, sample rate, channels and embedded cover art
- Incremental scan based on file size and mtime; deleted files are marked missing
- Stable `trackId`: `sha1(rootId + relativePath)`
- Virtual lists ("All" / "Recently added") and keyword search
- Streamed through the signed media gateway with HTTP Range and seeking support
- No NetEase login required

### Xiaomi speaker

- Xiaomi account QR login, `serviceToken` / `ssecurity` stored encrypted
- Mina device discovery, device state and capability probing
- Picks direct-URL playback or the music API based on the device model
- Device page with volume control, play, pause and device probing
- 10-second MP3 test tone with real playback-state readback
- LAN media address selection, persisted across restarts
- Casts the whole Mmix queue to the speaker
- Live switching between local player and speaker while keeping track, queue, position, volume and speed
- Smooth position ticking while casting, freeze on pause, seek on drag
- Local and device volume are kept separate and synced according to the switch direction

### Settings and updates

- Open **Settings** from the header to see the current version
- Click **Check for updates** to read the latest GitHub Release of `dacj4n/Mmix` (falls back to the newest tag when there is no release)
- If a newer version exists, jump straight to the GitHub download page; the check only reads public version metadata and uploads no local data

## Tech stack

| Layer           | Choice                                           |
| --------------- | ------------------------------------------------ |
| Desktop         | Electron + Vue 3 + Pinia + Vue Router + naive-ui |
| Core service    | Node.js + Fastify                                |
| Database        | SQLite + Drizzle ORM                             |
| Package manager | pnpm workspace                                   |
| Build           | electron-vite / tsc / esbuild                    |
| Distribution    | electron-builder (NSIS + portable)               |
| Tests           | Vitest                                           |
| Audio metadata  | `music-metadata`                                 |
| MP3 test tone   | `@breezystack/lamejs`                            |

## Runtime architecture

```text
┌─────────────────────────────┐        HTTP + WS (one-time token)
│ Electron renderer (Vue)     │ ───────────────────────────────┐
└─────────────────────────────┘                                │
│ allow-listed preload IPC                                     ▼
┌─────────────────────────────┐        spawn      ┌────────────────────────────┐
│ Electron main process       │ ────────────────▶ │ Core service (Fastify)     │
│ token + master key          │                   │ queue · devices · gateway  │
└─────────────────────────────┘                   └────────────────────────────┘
                                                           │ SQLite
                                                           ▼
                                            Xiaomi speaker ── GET /media/:token
```

- The renderer never touches the database; everything goes through the Core service `/api/v1/*` API.
- The Core service listens on a random `127.0.0.1` port by default. Once a LAN media address is selected it also listens on `0.0.0.0` so the speaker can reach the media URL.
- Workspace packages under `packages/*` are compiled to `dist` first; both the Core service and the desktop app consume the compiled output.

## Requirements

- Node.js >= 22.14
- pnpm 12.x (`corepack enable` is enough)
- Windows 10/11 (the desktop app is mainly verified on Windows)

## Getting started

```bash
pnpm install
pnpm dev
```

The first run compiles `packages/*`, then the Electron main process starts the Core service and opens the window.

### Common scripts

```bash
pnpm dev              # build shared packages and start Electron
pnpm dev:remote       # start the phone remote PWA dev server (scaffold)
pnpm typecheck        # typecheck the whole workspace
pnpm lint             # ESLint (--max-warnings=0)
pnpm test             # Vitest for the whole workspace
pnpm format           # run Prettier
pnpm smoke:core       # start the Core service and call /api/v1/health
pnpm smoke:m1         # verify anonymous session, QR creation and API auth
pnpm build:packages   # build packages/* only
pnpm build            # build everything
pnpm package:win      # produce the Windows installer and the portable single-file build
```

## Packaging and release

```bash
pnpm package:win
```

Artifacts land in `apps/desktop/release/`:

| File                           | Notes                                                  | Size (x64 / v0.2) |
| ------------------------------ | ------------------------------------------------------ | ----------------- |
| `Mmix-v<version>-setup.exe`    | NSIS installer with a wizard                           | ~101 MB           |
| `Mmix-v<version>-portable.exe` | Single-file portable build, double click to run        | ~92 MB            |
| `win-unpacked/`                | Unpacked directory, useful for troubleshooting startup | ~310 MB           |

There is a single source of truth for the version: `version` in `apps/desktop/package.json` (must be valid semver, e.g. `0.2.0`). The packaging script derives the display tag (`0.2.0` → `v0.2`) and injects it as `MMIX_VERSION_TAG`, so:

- artifact file names carry the version (`Mmix-v0.2-setup.exe`);
- the window title is `Mmix v0.2`, and the header shows the same `v0.2` pill next to the brand;
- the exe reports FileVersion `0.2.0` and ProductVersion `0.2.0.0`.

Bumping a release means editing that one field.

Size is dominated by the Electron runtime; everything Mmix adds is under 25 MB.

### Installer wizard

`oneClick: false`, so the installer is a classic assisted wizard:

1. **Install mode** — current user (default, installs to `%LOCALAPPDATA%\Programs\Mmix`, no admin rights) or all users (UAC elevation);
2. **Install location** — custom path, with an automatic `Mmix` subfolder;
3. **Additional tasks** — optional "Create a desktop shortcut" checkbox (custom page, see `assets/installer.nsh`);
4. **Installing**;
5. **Finish** — optional "Run Mmix" checkbox.

The Start menu shortcut is always created. Uninstalling removes the Start menu entry, the desktop shortcut and the install directory, but keeps your data in `%APPDATA%\Mmix` (`deleteAppDataOnUninstall: false`).

Silent installs work too, and still create the desktop shortcut:

```powershell
.\Mmix-0.2.0-setup.exe /S /D=D:\Apps\Mmix
& "D:\Apps\Mmix\Uninstall Mmix.exe" /S
```

Packaging design decisions:

- **No bundled node.exe**: the packaged Core service runs on Electron's own Node runtime (`ELECTRON_RUN_AS_NODE=1`), so it never conflicts with a Node version installed on the user's machine.
- **One file for the server**: `pnpm build:server` uses esbuild to bundle `packages/server` and all its JavaScript dependencies into `resources/server/index.cjs`. Only `better-sqlite3` (native) and `netease-cloud-music-api-alger` (heavy dynamic requires) ship as real directories, about 13 MB in total.
- **No native rebuild for Electron**: since 13.x `better-sqlite3` uses N-API and ships `prebuilds/`, so the same binary works under Node and Electron — `pnpm dev` and vitest share it.
- **No dependencies inside asar**: `vue` / `pinia` / `naive-ui` live in devDependencies and are fully bundled by Vite, keeping `app.asar` at roughly 0.8 MB.
- The server runtime directory is copied into `resources/server` by `apps/desktop/scripts/after-pack.cjs`, because electron-builder always ignores `**/node_modules/**`.
- Database migrations ship in `resources/server/migrations` and are located through `MMIX_MIGRATIONS_DIR`.

Icons are generated from `apps/desktop/assets/icon-source.png` by `pnpm build:icons` (`pnpm package:win` runs it automatically):

| File                               | Purpose                                                               |
| ---------------------------------- | --------------------------------------------------------------------- |
| `assets/icon.ico`                  | Sizes 16/24/32/48/64/128/256, embedded into the exe and the installer |
| `assets/icon.png`                  | 1024×1024 master icon, rounded with transparent outer corners         |
| `assets/icon-<n>.png`              | 16/24/32/48/64/128/256/512 for window icons and docs                  |
| `src/renderer/src/assets/logo.png` | 128×128 brand mark for the header and the boot screen                 |

The script crops the glyph bounding box into a square (8% breathing room) and applies a 22% rounded mask, so it stays legible at 16px instead of turning into a black square. The source artwork has an opaque black background; everything outside the rounded rect is cut to transparent.

The first packaging run downloads Electron and the NSIS toolchain. Behind a slow network use a mirror:

```bash
$env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder/"
pnpm package:win
```

> No code signing certificate is configured yet, so both `setup.exe` and `portable.exe` show up as an unknown publisher and SmartScreen will warn once. The icon is embedded in the app exe, the installer and the uninstaller; if Explorer still shows an old icon it is the icon cache — run `ie4uinit.exe -show` or restart Explorer.

## Configuration

The desktop app injects these variables for you; you only need them when starting the Core service manually:

| Variable               | Required | Default                                                          | Description                                                                |
| ---------------------- | -------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `MMIX_CORE_TOKEN`      | yes      | —                                                                | Bearer token for the management API, at least 16 chars                     |
| `MMIX_MASTER_KEY`      | yes      | —                                                                | Master key for encrypted cookies and device credentials, at least 16 chars |
| `MMIX_CORE_HOST`       | no       | `127.0.0.1` when the media host is loopback, otherwise `0.0.0.0` | Bind address of the management API                                         |
| `MMIX_CORE_PORT`       | no       | `0` (random)                                                     | Management API port, `0` means random                                      |
| `MMIX_MEDIA_HOST`      | no       | `127.0.0.1`                                                      | Public media gateway address; must be a LAN IP when casting                |
| `MMIX_MEDIA_PORT`      | no       | same as Core                                                     | Media gateway port                                                         |
| `MMIX_MEDIA_SECRET`    | no       | `MMIX_CORE_TOKEN`                                                | Media signing secret, at least 16 chars                                    |
| `MMIX_DATA_DIR`        | no       | `<cwd>/data`                                                     | Data directory (Electron `userData` in the desktop app)                    |
| `MMIX_DB_PATH`         | no       | `<MMIX_DATA_DIR>/mmix.db`                                        | SQLite file path                                                           |
| `MMIX_MUSIC_DIR`       | no       | user `Music` folder                                              | Default local music root                                                   |
| `MMIX_ALLOWED_ORIGINS` | no       | `http://localhost:5173,http://127.0.0.1:5173`                    | CORS allow-list, comma separated                                           |
| `MMIX_LOG_LEVEL`       | no       | `info`                                                           | pino log level                                                             |
| `MMIX_MIGRATIONS_DIR`  | no       | `packages/database/migrations`                                   | Migration folder; injected by the main process when packaged               |
| `MMIX_VERSION`         | no       | `0.1.0`                                                          | Version returned by the health check                                       |

Data files (inside Electron `userData` for the desktop app):

```text
mmix.db            SQLite database (queue, source credentials, local index)
master.key         master key encrypted with safeStorage
media-config.json  chosen LAN media address
```

> Moving to another machine or deleting `master.key` makes previously saved NetEase / Xiaomi sessions undecryptable — log in again.

## Usage

### NetEase Cloud Music

1. Open **NetEase** from the sidebar (or the login page)
2. Sign in with a QR code; fall back to Cookie login if needed
3. Start playing from personal playlists, liked songs or search

### Local music

1. Open **Local music**
2. Click **Add folder** and pick a directory
3. Click **Rescan**
4. Play or search once the scan finishes

Absolute file paths stay on the server side and are never returned by the track API; playback always goes through a signed media URL.

### Xiaomi speaker

1. Open **Devices**
2. Sign in to your Xiaomi account by scanning with the Mi Home app
3. Click **Refresh devices** and confirm the speaker shows up
4. Pick your machine's LAN IP, e.g. `192.168.x.x`, under "LAN interface"
5. Allow that port through the Windows firewall
6. Click **Probe** on the device row to inspect model and capabilities
7. Click **Test playback** to verify sound and state readback
8. Use the **Speaker / Local** toggle in the player bar to switch targets live

Never use `127.0.0.1` as the cast address — the speaker cannot reach your machine's loopback.

### Settings and update checks

1. Open **Settings** from the header to confirm the current version
2. Click **Check for updates** to query the latest GitHub version
3. When an update is available, click **Go to GitHub download** to open the release page

## Project layout

```text
apps/
  desktop/          Electron main process, preload, Vue renderer
  remote/           phone remote PWA (scaffold)
packages/
  core/             domain models, errors, WebSocket events
  database/         Drizzle schema, SQLite, migrations
  media-gateway/    media signing tokens
  provider-sdk/     source provider interface
  provider-netease/ NetEase login, playlists, search, stream URLs
  local-library/    local scan, metadata, index and queries
  device-sdk/       device adapter interface
  device-miot/      Xiaomi account, Mina discovery, speaker control
  server/           Fastify Core service, playback queue, media gateway
scripts/            dev and smoke-test scripts
docs/               planning docs (not committed by default)
```

## API overview

Management endpoints live under `/api/v1`. Everything except `/health` requires `Authorization: Bearer <MMIX_CORE_TOKEN>`.

| Module          | Endpoints                                                                                                                                                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Health          | `GET /health`                                                                                                                                                                                                                                                       |
| Playback        | `POST /player/play`, `POST /player/queue/play`, `POST /player/next`, `POST /player/previous`, `POST /player/ended`                                                                                                                                                  |
| Controls        | `POST /player/pause`, `POST /player/resume`, `POST /player/stop`, `POST /player/seek`, `POST /player/volume`, `POST /player/mode`, `POST /player/speed`, `POST /player/progress`                                                                                    |
| State           | `GET /player/status`, `GET /player/queue`, `POST /player/target`                                                                                                                                                                                                    |
| Library         | `GET /search`, `GET /playlists`, `GET /playlists/:id`, `GET /playlists/:id/tracks`, `GET /tracks/:id`, `GET /tracks/:id/lyrics`                                                                                                                                     |
| Favorites       | `GET /favorites`, `POST /favorites`, `DELETE /favorites/:trackId`                                                                                                                                                                                                   |
| NetEase auth    | `POST /auth/netease/qr`, `GET /auth/netease/qr/:key`, `GET /auth/netease/me`, `POST /auth/netease/cookie`, `POST /auth/netease/logout`                                                                                                                              |
| Local music     | `GET /local/folders`, `POST /local/folders`, `DELETE /local/folders/:id`, `POST /local/scan`, `GET /local/scan/status`, `GET /local/tracks`, `GET /local/playlists`                                                                                                 |
| Xiaomi auth     | `POST /auth/xiaomi/qr`, `GET /auth/xiaomi/qr/:sessionId`, `GET /auth/xiaomi/status`, `POST /auth/xiaomi/logout`                                                                                                                                                     |
| Devices         | `GET /devices`, `POST /devices/refresh`, `GET /devices/:id/info`, `GET /devices/:id/status`, `POST /devices/:id/play`, `POST /devices/:id/pause`, `POST /devices/:id/stop`, `POST /devices/:id/volume`, `POST /devices/:id/test-play`, `GET /devices/last-response` |
| Network & media | `GET /network/interfaces`, `GET /media/config`, `POST /media/config`                                                                                                                                                                                                |
| Live events     | `GET /ws` (WebSocket, `sec-websocket-protocol: mmix, <token>`)                                                                                                                                                                                                      |

Media endpoints live outside `/api/v1` and use their own signature instead of the Bearer token:

```text
GET /media/:token           stream for NetEase and local tracks
GET /media/test-tone/:token speaker test tone
```

## Media gateway and seeking

A media token is `base64url(payload).hmac-sha256`; the payload carries `sessionId`, `trackId`, `sourceType`, an issued-at and an expiry, valid for 10 minutes by default. The token is exchanged for a plain HTTP URL with query parameters.

Seeking works because the gateway translates time into a byte range:

```text
User drags the progress bar
  → POST /api/v1/player/seek
  → replay command to the device: <baseUrl>/media/<token>?seek=<seconds>
  → the speaker re-requests that URL
  → gateway converts seek seconds + track duration + file size / upstream contentLength into a byte offset
  → responds 206 Partial Content and streams from that offset
```

Support matrix:

| Scenario                             | Supported   | Notes                                                                                                                          |
| ------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Local file played on this machine    | Yes         | Browser `<audio>` sends `Range`; gateway returns 206                                                                           |
| NetEase track played on this machine | Yes         | Same path                                                                                                                      |
| Local file after casting             | Yes         | Gateway converts `?seek=` into a byte offset                                                                                   |
| NetEase track after casting          | Conditional | Upstream Range is passed through as 206; when the upstream ignores Range the gateway skips bytes locally and still returns 206 |

Accuracy limits:

- Byte-ratio seeking is only accurate for near-constant bitrates. CBR MP3 is fine, VBR MP3 can be a few seconds off.
- FLAC / AAC / OGG / Opus seeking by byte ratio is imprecise; without a frame index there is no better option for local files.
- If the upstream returns no `content-length` (and HEAD probing fails), no offset can be computed and playback restarts from the beginning.
- `?speed=` is appended to the media URL, but the gateway does not consume it and speakers do not change speed because of it.

## Security and privacy

- The management API binds to `127.0.0.1` by default and only listens on `0.0.0.0` after a LAN media address is chosen.
- The Electron renderer runs with `contextIsolation` and `sandbox`, with `nodeIntegration` disabled.
- The preload script exposes an allow-listed API only.
- NetEase cookies are encrypted with AES-256-GCM; the master key is protected by Electron `safeStorage`.
- Xiaomi `serviceToken`, `ssecurity` and `passToken` are encrypted and redacted from logs.
- No NetEase or Xiaomi passwords are stored.
- Media URLs use signed tokens with an expiry.
- Absolute local paths are only used server-side and never returned by regular APIs.
- Local media streams validate `realpath` and reject paths escaping the scan root.
- No paid content or DRM bypass is implemented.

## Known limitations

- QQ Music and other third-party sources are not integrated yet.
- App-level favorites are not implemented; the current "liked" list belongs to the NetEase source.
- Local music only offers "All" / "Recently added" virtual lists, no user-created local playlists.
- Local and embedded lyrics are not displayed yet (lyrics currently come from NetEase).
- The phone remote PWA is still a scaffold without a full remote UI.
- Playback speed cannot be controlled on the device side; it only really applies to local playback.
- The Xiaomi interface is a private protocol; compatibility depends on model and firmware.
- Casting requires the computer and the speaker to be on the same LAN with the port allowed through the firewall.

## Roadmap

```text
M1  NetEase playback and desktop player        done
M2  Local scan, index and playback             done
M3  Xiaomi account, discovery, media gateway   done
M4  Queue casting, live local/speaker switch   done
Next  app-level favorites, local playlists, more sources, better lyrics, phone remote
```

The `docs/` directory holds detailed planning documents and is not committed by default.

## Troubleshooting

| Symptom                                  | What to check                                                                                       |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `MMIX_CORE_TOKEN is required` on startup | Required env vars are missing when running manually; use `pnpm dev` so the desktop app injects them |
| 401 / 403 responses                      | Bearer token mismatch, or the media token expired — cast again                                      |
| NetEase / Xiaomi session lost            | `master.key` was regenerated; log in again                                                          |
| No sound from the speaker                | Media address is not a LAN IP, firewall blocks the port, or devices are on different subnets        |
| Seeking does not work after casting      | VBR or lossless source, or the upstream returns no `content-length`                                 |
| Local track list is empty                | Folder not added or not scanned yet; check `/local/scan/status`                                     |
| Port already in use                      | Keep the Core port at `0` (random) so the desktop app can negotiate one                             |

## License

This repository does not declare an open-source license yet; all rights reserved by default. Do not use this project to bypass paid content or licensing restrictions of any platform.
