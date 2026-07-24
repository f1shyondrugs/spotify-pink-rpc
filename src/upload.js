import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const CACHE_DIR = join(process.cwd(), ".cache");

function cachePaths(cacheKey) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const hash = createHash("sha1").update(cacheKey).digest("hex");
  return {
    hash,
    metaPath: join(CACHE_DIR, `${hash}.url`),
    pngPath: join(CACHE_DIR, `${hash}.png`),
  };
}

function readCachedUrl(metaPath) {
  if (!existsSync(metaPath)) return null;
  const cached = readFileSync(metaPath, "utf8").trim();
  return cached.startsWith("http") ? cached : null;
}

function fileBlob(pngBuffer, filename) {
  return new Blob([new Uint8Array(pngBuffer)], { type: "image/png" });
}

async function uploadViaWebhook(pngBuffer, hash, webhookUrl) {
  const form = new FormData();
  form.append("file", fileBlob(pngBuffer), `${hash}.png`);
  form.append(
    "payload_json",
    JSON.stringify({ content: `cover:${hash}`, allowed_mentions: { parse: [] } }),
  );

  const res = await fetch(`${webhookUrl}?wait=true`, {
    method: "POST",
    body: form,
  });

  if (!res.ok) {
    throw new Error(`Webhook upload failed: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();
  const url = data.attachments?.[0]?.url ?? data.attachments?.[0]?.proxy_url;
  if (!url) throw new Error("Webhook response had no attachment URL");
  return url;
}

async function uploadViaPiximg(pngBuffer, hash) {
  const form = new FormData();
  form.append("file", fileBlob(pngBuffer), `${hash}.png`);
  const res = await fetch("https://pixi.mg/api", { method: "POST", body: form });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Piximg upload failed (${res.status}): ${text.slice(0, 200)}`);
  }
  if (!res.ok || !data?.success || !data.direct_url) {
    throw new Error(`Piximg upload failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return data.direct_url;
}

async function uploadViaImgur(pngBuffer, hash) {
  const form = new FormData();
  form.append("image", fileBlob(pngBuffer), `${hash}.png`);
  form.append("type", "file");
  const res = await fetch("https://api.imgur.com/3/image", {
    method: "POST",
    headers: {
      // Anonymous Imgur client id (same pattern as many open-source RPC tools)
      Authorization: "Client-ID 546c25a59c58ad7",
    },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  const link = data?.data?.link;
  if (!res.ok || !link) {
    throw new Error(`Imgur upload failed (${res.status}): ${JSON.stringify(data).slice(0, 200)}`);
  }
  return link;
}

async function uploadViaImglink(pngBuffer, hash) {
  const form = new FormData();
  form.append("files[]", fileBlob(pngBuffer), `${hash}.png`);
  const res = await fetch("https://imglink.cc/api/upload", { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  const url = data?.images?.[0]?.url;
  if (!res.ok || !url) {
    throw new Error(`Imglink upload failed (${res.status}): ${JSON.stringify(data).slice(0, 200)}`);
  }
  return url;
}

/**
 * Host tinted PNG so Discord RPC can load it.
 * Prefer Discord webhook (CDN). Otherwise try public image hosts.
 */
export async function uploadTintedCover(pngBuffer, cacheKey, webhookUrl = process.env.DISCORD_WEBHOOK_URL) {
  const { hash, metaPath, pngPath } = cachePaths(cacheKey);
  const cached = readCachedUrl(metaPath);
  if (cached) return cached;

  writeFileSync(pngPath, pngBuffer);

  const attempts = [];
  if (webhookUrl?.trim()) {
    attempts.push(["webhook", () => uploadViaWebhook(pngBuffer, hash, webhookUrl.trim())]);
  }
  attempts.push(
    ["piximg", () => uploadViaPiximg(pngBuffer, hash)],
    ["imgur", () => uploadViaImgur(pngBuffer, hash)],
    ["imglink", () => uploadViaImglink(pngBuffer, hash)],
  );

  const errors = [];
  for (const [name, run] of attempts) {
    try {
      const url = await run();
      writeFileSync(metaPath, url, "utf8");
      if (name !== attempts[0][0]) {
        console.log(`Uploaded cover via ${name}`);
      }
      return url;
    } catch (err) {
      errors.push(`${name}: ${err.message}`);
    }
  }

  throw new Error(`All image uploads failed:\n- ${errors.join("\n- ")}`);
}
