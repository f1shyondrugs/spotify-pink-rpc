import { Client } from "@xhayper/discord-rpc";

export function createDiscordRpc(clientId) {
  const client = new Client({ clientId });

  return {
    client,
    async connect() {
      await client.login();
      console.log(`Discord RPC connected as ${client.user?.username ?? "unknown"}`);
    },
    async setListening(track, imageUrl) {
      const start = Date.now() - (track.progressMs || 0);
      const end = start + (track.durationMs || 0);

      await client.user?.setActivity({
        name: "Spotify",
        type: 2, // LISTENING
        details: truncate(track.name, 128),
        state: truncate(track.artists || "Unknown artist", 128),
        largeImageKey: imageUrl,
        largeImageText: truncate(track.album || "Spotify", 128),
        startTimestamp: track.isPlaying ? start : undefined,
        endTimestamp: track.isPlaying ? end : undefined,
        buttons: track.url
          ? [{ label: "Play on Spotify", url: track.url }]
          : undefined,
      });
    },
    async clear() {
      await client.user?.clearActivity();
    },
    destroy() {
      client.destroy();
    },
  };
}

function truncate(text, max) {
  if (!text) return "";
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
