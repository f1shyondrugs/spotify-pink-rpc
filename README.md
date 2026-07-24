# Spotify Pink RPC

Discord Custom Rich Presence that mirrors your current Spotify track with a **color-graded album cover** (default: pink) so it matches a tinted Discord profile.

Shows as *Listening to Spotify* with track, artist, progress bar, and an optional “Play on Spotify” button — but the cover is recolored while keeping detail (luminosity-preserving tint, not a flat overlay).

> **Runs only on the machine where Discord is open.** Discord RPC uses local IPC — a VPS alone cannot set your personal presence.

## Features

- Live Spotify now-playing → Discord Listening activity
- Hex tint + strength (any color, not only pink)
- Dynamic cover hosting (Discord webhook CDN, or piximg / Imgur / imglink fallbacks)
- Local cache of tinted covers (`.cache/`)

## Setup

### 1. Install

```bash
git clone <repo-url> spotify-pink-rpc
cd spotify-pink-rpc
cp .env.example .env
npm install
```

### 2. Discord Application

1. Open the [Discord Developer Portal](https://discord.com/developers/applications)
2. **New Application** — name it **`Spotify`** (this is the activity name)
3. Copy **Application ID** → `DISCORD_CLIENT_ID` in `.env`

No Rich Presence art assets needed.

**Optional (recommended):** webhook in a private channel → `DISCORD_WEBHOOK_URL`  
Tinted covers upload to Discord’s CDN (most reliable).

### 3. Spotify App

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)
2. **Create app**
3. Settings → Redirect URIs → add exactly:
   ```
   http://127.0.0.1:3847/callback
   ```
4. Put **Client ID** + **Client Secret** into `.env`

### 4. Connect Spotify

```bash
npm run auth
```

Browser login → approve. `SPOTIFY_REFRESH_TOKEN` is written to `.env`.

### 5. Disable native Spotify status

In Discord: **Settings → Connections / Activity Privacy**

Turn **off** displaying Spotify as your status, otherwise you’ll see two activities.

### 6. Run

```bash
npm start
```

Keep Discord open and play something on Spotify.

## Configuration (`.env`)

| Variable | Default | Meaning |
|----------|---------|---------|
| `DISCORD_CLIENT_ID` | — | Discord application ID |
| `DISCORD_WEBHOOK_URL` | — | Optional; private-channel webhook for cover CDN |
| `SPOTIFY_CLIENT_ID` | — | Spotify app client ID |
| `SPOTIFY_CLIENT_SECRET` | — | Spotify app client secret |
| `SPOTIFY_REFRESH_TOKEN` | — | Set by `npm run auth` |
| `PINK_COLOR` | `"#ff69b4"` | Tint color — **must be quoted** (`PINK_COLOR="#ff69b4"`). Unquoted `#` is a `.env` comment. |
| `PINK_STRENGTH` | `0.5` | `0` = original cover, `~0.4–0.6` = natural grade, `1` = full recolor |
| `POLL_MS` | `4000` | Spotify poll interval |

## Run permanently (same PC as Discord)

Discord must stay open on that machine.

**pm2:**

```bash
npm install -g pm2
pm2 start src/index.js --name spotify-pink-rpc
pm2 save
pm2 startup
```

Or a macOS LaunchAgent that runs `npm start` after login.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run auth` | OAuth → save Spotify refresh token |
| `npm start` | Start the pink RPC loop |

## Notes

- Never commit `.env` — it holds secrets (already in `.gitignore`).
- Cover URLs are cached under `.cache/` per track + tint settings.
- Changing tint color/strength requires a restart (`npm start` again).
