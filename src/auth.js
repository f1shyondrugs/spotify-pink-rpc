import "dotenv/config";
import http from "node:http";
import { exec } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const REDIRECT_URI = "http://127.0.0.1:3847/callback";
const SCOPES = ["user-read-currently-playing", "user-read-playback-state"].join(" ");
const ENV_PATH = resolve(process.cwd(), ".env");

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing ${name} in .env — copy .env.example and fill Discord + Spotify IDs first.`);
    process.exit(1);
  }
  return value;
}

function upsertEnv(key, value) {
  let text = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, "utf8") : "";
  const line = `${key}=${value}`;
  if (new RegExp(`^${key}=`, "m").test(text)) {
    text = text.replace(new RegExp(`^${key}=.*$`, "m"), line);
  } else {
    text = `${text.trimEnd()}\n${line}\n`;
  }
  writeFileSync(ENV_PATH, text, "utf8");
}

function openBrowser(url) {
  const platform = process.platform;
  if (platform === "darwin") exec(`open "${url}"`);
  else if (platform === "win32") exec(`start "" "${url}"`);
  else exec(`xdg-open "${url}"`);
}

async function exchangeCode(code, clientId, clientSecret) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
  });

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  if (!res.ok) {
    throw new Error(`Token exchange failed: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

async function main() {
  const clientId = requireEnv("SPOTIFY_CLIENT_ID");
  const clientSecret = requireEnv("SPOTIFY_CLIENT_SECRET");

  const authUrl = new URL("https://accounts.spotify.com/authorize");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
  authUrl.searchParams.set("scope", SCOPES);

  const code = await new Promise((resolvePromise, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, REDIRECT_URI);
        if (url.pathname !== "/callback") {
          res.writeHead(404).end("Not found");
          return;
        }
        const err = url.searchParams.get("error");
        if (err) {
          res.writeHead(400).end(`Auth error: ${err}`);
          reject(new Error(err));
          server.close();
          return;
        }
        const authCode = url.searchParams.get("code");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end("<h1>Spotify connected</h1><p>You can close this tab and go back to the terminal.</p>");
        server.close();
        resolvePromise(authCode);
      } catch (e) {
        reject(e);
      }
    });

    server.listen(3847, "127.0.0.1", () => {
      console.log("Open this URL if the browser does not open automatically:\n");
      console.log(authUrl.toString(), "\n");
      openBrowser(authUrl.toString());
    });
  });

  const tokens = await exchangeCode(code, clientId, clientSecret);
  if (!tokens.refresh_token) {
    console.error("No refresh_token returned. Revoke app access at Spotify and run auth again.");
    process.exit(1);
  }

  upsertEnv("SPOTIFY_REFRESH_TOKEN", tokens.refresh_token);
  console.log("Saved SPOTIFY_REFRESH_TOKEN to .env");
  console.log("Next: npm start");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
