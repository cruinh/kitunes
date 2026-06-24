# kitunes

A self-hosted local network media server and client for music, movies, and TV. The server runs on Linux or macOS and streams files from disk; the client runs in a browser or as an Electron desktop app.

## Features

- Browse and stream music by artist and album
- Browse movies, TV shows by season and episode
- Playlist management
- Lyrics and timed lyrics display
- Bulk metadata editing with TMDB import for movies and TV
- Cover art management
- Library tags and people/credits tracking
- Video transcoding and chapter support
- Admin tools: integrity checks and storage management

## Tech Stack

**Server** — Node.js · [Hono](https://hono.dev) · [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) · TypeScript

**Client** — [Expo](https://expo.dev) (React Native) · [Expo Router v6](https://docs.expo.dev/router/introduction/) · [NativeWind v4](https://www.nativewind.dev) · [TanStack Query](https://tanstack.com/query) · [Zustand](https://zustand-demo.pmnd.rs)

**Desktop** — [Electron](https://www.electronjs.org) (wraps the web client)

## Apps

| App | Description |
|-----|-------------|
| `apps/media-server` | Hono API server — manages the SQLite library, streams files, proxies TMDB |
| `apps/kitunes-client` | Expo web/native client — primary UI for browsing and playback |
| `apps/kitunes-electron` | Electron wrapper — packages the client as a desktop app |

## Setup

### Media Server

```bash
cd apps/media-server
cp .env.example .env   # edit as needed
npm install
npm run dev
```

The server runs on port 3000 by default. Set `HTTPS=true` and provide cert/key paths to enable TLS (recommended for LAN use with the Electron client).

### Client (browser)

```bash
cd apps/kitunes-client
npm install
npx expo start --host lan
```

Open the URL shown in the terminal in a browser on the same network. Enter your server's address in the Settings screen.

### Client (Electron)

Build the client first, then launch:

```bash
cd apps/kitunes-electron
npm run build-client   # runs expo export --platform web
npm start
```

## Notes

Files are added to the library manually via the client's file browser — there is no auto-scanning. The server is designed for trusted local networks and does not implement authentication.

This is a personal hobby project under active development. There will be rough edges.
