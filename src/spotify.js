export class SpotifyClient {
  constructor({ clientId, clientSecret, refreshToken }) {
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.refreshToken = refreshToken;
    this.accessToken = null;
    this.expiresAt = 0;
  }

  async ensureAccessToken() {
    if (this.accessToken && Date.now() < this.expiresAt - 30_000) {
      return this.accessToken;
    }

    const basic = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64");
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: this.refreshToken,
    });

    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });

    if (!res.ok) {
      throw new Error(`Spotify token refresh failed: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    this.accessToken = data.access_token;
    this.expiresAt = Date.now() + data.expires_in * 1000;
    if (data.refresh_token) {
      this.refreshToken = data.refresh_token;
    }
    return this.accessToken;
  }

  async getCurrentlyPlaying() {
    const token = await this.ensureAccessToken();
    const res = await fetch("https://api.spotify.com/v1/me/player/currently-playing", {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.status === 204) return null;
    if (!res.ok) {
      throw new Error(`Spotify currently-playing failed: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    if (!data?.item || data.currently_playing_type !== "track") return null;

    const track = data.item;
    const images = track.album?.images ?? [];
    const coverUrl = images[0]?.url ?? images[images.length - 1]?.url ?? null;

    return {
      id: track.id,
      name: track.name,
      artists: (track.artists ?? []).map((a) => a.name).join(", "),
      album: track.album?.name ?? "",
      coverUrl,
      isPlaying: Boolean(data.is_playing),
      progressMs: data.progress_ms ?? 0,
      durationMs: track.duration_ms ?? 0,
      url: track.external_urls?.spotify ?? null,
    };
  }
}
