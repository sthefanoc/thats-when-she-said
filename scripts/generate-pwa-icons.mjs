import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = resolve(__dirname, '../public/icons');

// CRC32 lookup table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // Filter type None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedRect(px, py, x, y, w, h, r) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const qx = Math.abs(px - cx) - (w / 2 - r);
  const qy = Math.abs(py - cy) - (h / 2 - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const h = denom === 0 ? 0 : Math.min(1, Math.max(0, (pax * bax + pay * bay) / denom));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

// 5x7 crisp bitmap glyphs for "BOSS"
const GLYPHS = {
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
};

function isInBossText(ux, uy) {
  // Centered around (42, 43) inside the mug (30..54, 32..54)
  const letters = ['B', 'O', 'S', 'S'];
  const cell = 0.72;
  const letterWidth = 5 * cell;
  const gap = 0.65;
  const totalWidth = letters.length * letterWidth + (letters.length - 1) * gap;
  const totalHeight = 7 * cell;
  const startX = 42 - totalWidth / 2;
  const startY = 43 - totalHeight / 2;

  if (ux < startX || ux >= startX + totalWidth || uy < startY || uy >= startY + totalHeight) {
    return false;
  }

  for (let i = 0; i < letters.length; i++) {
    const lx = startX + i * (letterWidth + gap);
    if (ux >= lx && ux < lx + letterWidth) {
      const col = Math.floor((ux - lx) / cell);
      const row = Math.floor((uy - startY) / cell);
      return GLYPHS[letters[i]][row]?.[col] === '1';
    }
  }
  return false;
}

const COLORS = {
  navyBg: [22, 38, 66, 255], // #162642
  navyDark: [15, 27, 48, 255], // #0F1B30
  paper: [253, 251, 245, 255], // #FDFBF5
  goldBorder: [200, 138, 24, 255], // #C88A18
  goldBright: [250, 226, 122, 255], // #FAE27A
  white: [255, 255, 255, 255],
  transparent: [0, 0, 0, 0],
};

function sampleArtwork(ux, uy, mode) {
  // Coordinate system matches 64x64 viewBox of public/favicon.svg
  if (mode === 'badge') {
    // Monochrome white silhouette on transparent background for Android status bar badge
    const inPaper = sdRoundedRect(ux, uy, 8, 8, 40, 48, 4) <= 0;
    const inLine1 = sdSegment(ux, uy, 15, 19, 40, 19) <= 2.0;
    const inLine2 = sdSegment(ux, uy, 15, 27, 40, 27) <= 2.0;
    const inLine3 = sdSegment(ux, uy, 15, 35, 31, 35) <= 2.0;
    const inMugCutout = sdRoundedRect(ux, uy, 28, 30, 27, 25, 4) <= 0;
    const inMugBody = sdRoundedRect(ux, uy, 31, 33, 22, 20, 3) <= 0;
    const handleOuter = sdRoundedRect(ux, uy, 51, 36, 10, 13, 3.5) <= 0;
    const handleInner = sdRoundedRect(ux, uy, 53, 38.6, 5.2, 7.8, 1.6) <= 0;
    const inHandle = handleOuter && !handleInner;

    if ((inPaper && !inLine1 && !inLine2 && !inLine3 && !inMugCutout) || inMugBody || inHandle) {
      return COLORS.white;
    }
    return COLORS.transparent;
  }

  let color = COLORS.transparent;

  if (mode === 'maskable' || mode === 'apple') {
    color = COLORS.navyBg;
    // Subtle inner gold accent ring / frame inside safe zone
    const frameDist = Math.abs(sdRoundedRect(ux, uy, 3.5, 3.5, 57, 57, 12));
    if (mode === 'apple' && frameDist <= 1.1) {
      color = COLORS.goldBorder;
    }
  } else {
    // Rounded app tile for 'any' icon so desktop docks and Android launchers look crisp
    if (sdRoundedRect(ux, uy, 2, 2, 60, 60, 13) <= 0) {
      color = COLORS.navyBg;
    }
    const tileBorder = sdRoundedRect(ux, uy, 2, 2, 60, 60, 13);
    if (tileBorder <= 0 && tileBorder >= -2.0) {
      color = COLORS.goldBorder;
    }
  }

  // Transform artwork inward slightly for maskable safe-zone (center 80% circle)
  const scale = mode === 'maskable' ? 0.76 : 0.86;
  const ax = (ux - 32) / scale + 32;
  const ay = (uy - 32) / scale + 32;

  // Paper memo sheet (6, 7, 44, 50)
  const paperDist = sdRoundedRect(ax, ay, 6, 7, 44, 50, 4);
  if (paperDist <= 1.5) {
    color = paperDist > -1.5 ? COLORS.navyDark : COLORS.paper;
  }

  // Top gold memo header bar inside paper
  if (paperDist <= -1.5 && ay >= 8.5 && ay <= 13.5) {
    color = COLORS.goldBright;
  }

  // Typewriter transcript lines on paper
  if (
    sdSegment(ax, ay, 14, 20, 42, 20) <= 1.35 ||
    sdSegment(ax, ay, 14, 28, 42, 28) <= 1.35 ||
    sdSegment(ax, ay, 14, 36, 33, 36) <= 1.35 ||
    sdSegment(ax, ay, 14, 44, 26, 44) <= 1.35
  ) {
    color = COLORS.navyBg;
  }

  // Mug handle
  const handleOuter = sdRoundedRect(ax, ay, 52, 35.5, 10, 13, 4);
  const handleInner = sdRoundedRect(ax, ay, 54, 38.3, 5.2, 7.4, 1.8);
  if (handleOuter <= 0 && handleInner > 0) {
    color = COLORS.goldBright;
  }

  // Mug body with paper-cream halo outline so it pops cleanly over the memo
  const mugDist = sdRoundedRect(ax, ay, 30, 32, 24, 22, 3.2);
  if (mugDist <= 1.6 && mugDist > 0) {
    color = COLORS.paper;
  } else if (mugDist <= 0) {
    color = mugDist > -1.5 ? COLORS.goldBright : COLORS.navyDark;
    if (isInBossText(ax, ay)) {
      color = COLORS.goldBright;
    }
  }

  return color;
}

function renderIcon(size, mode) {
  const samples = 4; // 4x4 supersampling
  const buf = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const ux = ((x + (sx + 0.5) / samples) / size) * 64;
          const uy = ((y + (sy + 0.5) / samples) / size) * 64;
          const [sr, sg, sb, sa] = sampleArtwork(ux, uy, mode);
          // Premultiplied accumulation prevents dark fringes on transparent edges
          const alphaNorm = sa / 255;
          r += sr * alphaNorm;
          g += sg * alphaNorm;
          b += sb * alphaNorm;
          a += sa;
        }
      }

      const totalSamples = samples * samples;
      const outA = Math.round(a / totalSamples);
      const idx = (y * size + x) * 4;
      if (outA === 0) {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
      } else {
        const alphaSum = a / 255;
        buf[idx] = Math.min(255, Math.round(r / alphaSum));
        buf[idx + 1] = Math.min(255, Math.round(g / alphaSum));
        buf[idx + 2] = Math.min(255, Math.round(b / alphaSum));
        buf[idx + 3] = outA;
      }
    }
  }

  return encodeRgbaPng(size, size, buf);
}

mkdirSync(iconsDir, { recursive: true });

const targets = [
  { file: 'icon-192.png', size: 192, mode: 'any' },
  { file: 'icon-512.png', size: 512, mode: 'any' },
  { file: 'icon-maskable-512.png', size: 512, mode: 'maskable' },
  { file: 'apple-touch-icon.png', size: 180, mode: 'apple' },
  { file: 'notification-badge-96.png', size: 96, mode: 'badge' },
];

for (const target of targets) {
  const outPath = resolve(iconsDir, target.file);
  writeFileSync(outPath, renderIcon(target.size, target.mode));
  console.log(`Generated ${target.file} (${target.size}x${target.size})`);
}
