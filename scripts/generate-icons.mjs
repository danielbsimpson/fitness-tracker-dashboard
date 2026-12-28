import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', 'public');
mkdirSync(publicDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function renderIcon(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const s = size / 512;

  const pulsePts = [
    [116, 268],
    [176, 268],
    [210, 178],
    [258, 330],
    [298, 214],
    [330, 268],
    [396, 268],
  ].map(([x, y]) => [x * s, y * s]);

  const outerR = 192 * s;
  const arcThickness = 18 * s;
  const lineThickness = 23 * s;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const u = x / size;
      const v = y / size;

      // Obsidian gradient background
      let r = lerp(15, 6, (u + v) * 0.5);
      let g = lerp(23, 9, (u + v) * 0.5);
      let b = lerp(42, 15, (u + v) * 0.5);

      // Subtle radial cyan aura
      const distCenter = Math.hypot(x - cx, y - cy);
      const aura = Math.exp(-Math.pow(distCenter / (205 * s), 2)) * 0.22;
      r = lerp(r, 34, aura);
      g = lerp(g, 211, aura);
      b = lerp(b, 238, aura);

      // Subtle inner ring border
      const borderDist = Math.abs(distCenter - outerR);
      let angle = Math.atan2(y - cy, x - cx); // -PI..PI
      // Gap in bottom-left quadrant (115deg..195deg)
      const deg = (angle * 180) / Math.PI;
      const inGap = deg > 125 && deg < 175;
      if (!inGap && borderDist < arcThickness * 0.55) {
        const t = clamp01(1 - (borderDist - arcThickness * 0.35) / (arcThickness * 0.2));
        const gradT = clamp01((u + v) * 0.5);
        const ar = lerp(34, 163, gradT);
        const ag = lerp(211, 230, gradT);
        const ab = lerp(238, 53, gradT);
        r = lerp(r, ar, t * 0.92);
        g = lerp(g, ag, t * 0.92);
        b = lerp(b, ab, t * 0.92);
      } else if (borderDist < arcThickness * 1.5 && !inGap) {
        const glow = Math.exp(-Math.pow(borderDist / (18 * s), 2)) * 0.22;
        r = lerp(r, 34, glow);
        g = lerp(g, 211, glow);
        b = lerp(b, 238, glow);
      }

      // Pulse polyline
      let minSeg = Infinity;
      for (let i = 0; i < pulsePts.length - 1; i++) {
        const d = distToSegment(
          x,
          y,
          pulsePts[i][0],
          pulsePts[i][1],
          pulsePts[i + 1][0],
          pulsePts[i + 1][1]
        );
        if (d < minSeg) minSeg = d;
      }

      if (minSeg < lineThickness * 0.58) {
        const aa = clamp01(1 - (minSeg - lineThickness * 0.42) / (lineThickness * 0.16));
        const gradT = clamp01((x - 116 * s) / (280 * s));
        const pr = lerp(34, 163, gradT);
        const pg = lerp(211, 230, gradT);
        const pb = lerp(238, 53, gradT);
        r = lerp(r, pr, aa);
        g = lerp(g, pg, aa);
        b = lerp(b, pb, aa);
      } else if (minSeg < lineThickness * 1.8) {
        const glow = Math.exp(-Math.pow(minSeg / (22 * s), 2)) * 0.28;
        r = lerp(r, 34, glow);
        g = lerp(g, 211, glow);
        b = lerp(b, 238, glow);
      }

      // Lime endpoint dot
      const dotDist = Math.hypot(x - 396 * s, y - 268 * s);
      if (dotDist < 17 * s) {
        const aa = clamp01(1 - (dotDist - 14 * s) / (3 * s));
        r = lerp(r, 163, aa);
        g = lerp(g, 230, aa);
        b = lerp(b, 53, aa);
      }

      // Subtle rim border
      const boxDx = Math.max(Math.abs(x - cx) - 222 * s, 0);
      const boxDy = Math.max(Math.abs(y - cy) - 222 * s, 0);
      const roundedDist = Math.hypot(boxDx, boxDy);
      if (Math.abs(roundedDist - 14 * s) < 2.2 * s) {
        r = lerp(r, 34, 0.2);
        g = lerp(g, 211, 0.2);
        b = lerp(b, 238, 0.2);
      }

      raw[idx] = Math.round(clamp01(r / 255) * 255);
      raw[idx + 1] = Math.round(clamp01(g / 255) * 255);
      raw[idx + 2] = Math.round(clamp01(b / 255) * 255);
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

writeFileSync(join(publicDir, 'apple-touch-icon.png'), renderIcon(180));
writeFileSync(join(publicDir, 'pwa-192x192.png'), renderIcon(192));
writeFileSync(join(publicDir, 'pwa-512x512.png'), renderIcon(512));
console.log('Generated PWA icons (180, 192, 512)');
