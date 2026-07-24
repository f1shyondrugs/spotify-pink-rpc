import sharp from "sharp";

function parseHex(hex) {
  const clean = String(hex).replace("#", "").trim();
  const full = clean.length === 3
    ? clean.split("").map((c) => c + c).join("")
    : clean;
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) {
    throw new Error(`Invalid tint color: ${hex}`);
  }
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

function clamp8(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/** Relative luminance (sRGB, approx). */
function luma(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Photoshop-style "Color" blend: keep cover detail/luma, take chroma from tint.
 * Then mix back with the original by `strength`.
 */
export async function tintCoverPink(imageBuffer, {
  color = "#ff69b4",
  strength = 0.42,
} = {}) {
  const amount = Math.min(1, Math.max(0, Number(strength) || 0));
  if (amount <= 0) {
    return sharp(imageBuffer).png().toBuffer();
  }

  const tint = parseHex(color);
  const tintLuma = Math.max(luma(tint.r, tint.g, tint.b), 1);

  const { data, info } = await sharp(imageBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const channels = info.channels;
  const out = Buffer.allocUnsafe(data.length);

  for (let i = 0; i < data.length; i += channels) {
    const r0 = data[i];
    const g0 = data[i + 1];
    const b0 = data[i + 2];
    const a0 = channels > 3 ? data[i + 3] : 255;

    const y = luma(r0, g0, b0);

    // Scale tint so it matches this pixel's brightness (preserves edges / art)
    let tr = (tint.r / tintLuma) * y;
    let tg = (tint.g / tintLuma) * y;
    let tb = (tint.b / tintLuma) * y;

    // Soft highlight roll-off so brights don't clip into flat color
    const peak = Math.max(tr, tg, tb);
    if (peak > 255) {
      const s = 255 / peak;
      tr *= s;
      tg *= s;
      tb *= s;
    }

    // Slight contrast keep: lean midtones toward tint a bit harder than shadows
    const midBoost = 0.85 + 0.15 * (1 - Math.abs(y / 255 - 0.5) * 2);
    const t = Math.min(1, amount * midBoost);

    out[i] = clamp8(r0 * (1 - t) + tr * t);
    out[i + 1] = clamp8(g0 * (1 - t) + tg * t);
    out[i + 2] = clamp8(b0 * (1 - t) + tb * t);
    if (channels > 3) out[i + 3] = a0;
  }

  return sharp(out, {
    raw: {
      width: info.width,
      height: info.height,
      channels,
    },
  })
    .png()
    .toBuffer();
}
