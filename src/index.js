import "dotenv/config";
import { SpotifyClient } from "./spotify.js";
import { tintCoverPink } from "./tint.js";
import { uploadTintedCover } from "./upload.js";
import { createDiscordRpc } from "./discord.js";

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing ${name}. Copy .env.example → .env and run npm run auth if needed.`);
    process.exit(1);
  }
  return value;
}

function envColor(name, fallback) {
  let value = process.env[name]?.trim();
  if (!value) return fallback;
  // dotenv treats unquoted #... as a comment, so users may set ffffff without #
  value = value.replace(/^["']|["']$/g, "").trim();
  if (!value) return fallback;
  return value.startsWith("#") ? value : `#${value}`;
}

const POLL_MS = Number(process.env.POLL_MS || 4000);
const PINK_STRENGTH = Number(process.env.PINK_STRENGTH || 0.42);
const PINK_COLOR = envColor("PINK_COLOR", "#ff69b4");

async function main() {
  const discordClientId = requireEnv("DISCORD_CLIENT_ID");
  const spotify = new SpotifyClient({
    clientId: requireEnv("SPOTIFY_CLIENT_ID"),
    clientSecret: requireEnv("SPOTIFY_CLIENT_SECRET"),
    refreshToken: requireEnv("SPOTIFY_REFRESH_TOKEN"),
  });

  const rpc = createDiscordRpc(discordClientId);
  await rpc.connect();

  let lastKey = null;
  let lastImageUrl = null;

  console.log("Pink Spotify RPC running. Disable Discord → Settings → Activity Privacy → Display current activity as status (Spotify) to avoid double status.");
  console.log(`Tint: ${PINK_COLOR} @ ${PINK_STRENGTH}`);

  const tick = async () => {
    try {
      const track = await spotify.getCurrentlyPlaying();
      if (!track) {
        if (lastKey !== null) {
          await rpc.clear();
          lastKey = null;
          lastImageUrl = null;
          console.log("Cleared (nothing playing)");
        }
        return;
      }

      const key = `${track.id}:${PINK_COLOR}:${PINK_STRENGTH}`;
      if (key === lastKey && lastImageUrl) {
        await rpc.setListening(track, lastImageUrl);
        return;
      }

      if (!track.coverUrl) {
        await rpc.setListening(track, "spotify");
        lastKey = key;
        lastImageUrl = "spotify";
        console.log(`Now: ${track.name} — ${track.artists} (no cover)`);
        return;
      }

      const coverRes = await fetch(track.coverUrl, {
        headers: {
          "User-Agent": "spotify-pink-rpc/1.0",
          Accept: "image/*",
        },
      });
      if (!coverRes.ok) throw new Error(`Cover download failed: ${coverRes.status}`);
      const coverBuf = Buffer.from(await coverRes.arrayBuffer());
      if (!coverBuf.length) throw new Error("Cover download returned empty body");
      const tinted = await tintCoverPink(coverBuf, {
        color: PINK_COLOR,
        strength: PINK_STRENGTH,
      });
      const imageUrl = await uploadTintedCover(tinted, key);

      await rpc.setListening(track, imageUrl);
      lastKey = key;
      lastImageUrl = imageUrl;
      console.log(`Now: ${track.name} — ${track.artists}`);
    } catch (err) {
      console.error("Tick error:", err.message || err);
    }
  };

  await tick();
  const timer = setInterval(tick, POLL_MS);

  const shutdown = async () => {
    clearInterval(timer);
    try {
      await rpc.clear();
    } catch {
      /* ignore */
    }
    rpc.destroy();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
