// Generates all Fovea brand image assets (favicon, PWA icons, apple-touch
// icon, iOS splash screens) from a single SVG mark: muted reading lines with
// a glowing gold focal dot — the same motif as the AppShell logo tile.
//
// Run:  npm i --no-save sharp && node scripts/generate-icons.mjs
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const ACCENT = '#E8C545';      // hsl(47 78% 59%) — --accent
const BG_TOP = '#1C1C24';      // --surface-2
const BG_BOTTOM = '#0A0A0E';
const BG_FLAT = '#0C0C10';     // --background
const LINE = '#41414C';
const LINE_FOCAL = '#8B8B98';

const dot = (cx, cy, r) => `
  <circle cx="${cx}" cy="${cy}" r="${r * 2.2}" fill="${ACCENT}" opacity="0.10"/>
  <circle cx="${cx}" cy="${cy}" r="${r * 1.55}" fill="${ACCENT}" opacity="0.18"/>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="${ACCENT}"/>`;

// Reading-lines motif in 512×512 space; the focal word on line two is the dot.
const MOTIF = `
  <rect x="96" y="143" width="320" height="14" rx="7" fill="${LINE}"/>
  <rect x="96" y="215" width="116" height="14" rx="7" fill="${LINE_FOCAL}"/>
  <rect x="300" y="215" width="116" height="14" rx="7" fill="${LINE_FOCAL}"/>
  ${dot(256, 222, 24)}
  <rect x="96" y="287" width="284" height="14" rx="7" fill="${LINE}"/>
  <rect x="96" y="359" width="208" height="14" rx="7" fill="${LINE}"/>`;

const DEFS = `
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${BG_TOP}"/>
      <stop offset="100%" stop-color="${BG_BOTTOM}"/>
    </linearGradient>
  </defs>`;

const bg = (rounded) => rounded
  ? `<rect width="512" height="512" rx="116" fill="url(#g)"/>
     <rect x="1.5" y="1.5" width="509" height="509" rx="114.5" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="3"/>`
  : `<rect width="512" height="512" fill="url(#g)"/>`;

// pad: fraction of the canvas to inset the motif (maskable safe zone etc.)
const iconSvg = ({ rounded = true, pad = 0 } = {}) =>
  `<svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
    ${DEFS}
    ${bg(rounded)}
    <g transform="translate(${256 * pad}, ${256 * pad}) scale(${1 - pad})">${MOTIF}</g>
  </svg>`;

// Simplified mark for tiny sizes — detail in the full motif vanishes at 32px.
const faviconSvg =
  `<svg width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <rect width="64" height="64" rx="14" fill="${BG_FLAT}"/>
    <rect x="15" y="15" width="34" height="5" rx="2.5" fill="${LINE_FOCAL}"/>
    ${dot(32, 34, 8)}
    <rect x="15" y="48" width="26" height="5" rx="2.5" fill="${LINE}"/>
  </svg>`;

const splashSvg = (w, h) => {
  const s = (Math.min(w, h) * 0.30) / 512;
  const x = (w - 512 * s) / 2;
  const y = (h - 512 * s) / 2;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
    ${DEFS}
    <rect width="${w}" height="${h}" fill="${BG_FLAT}"/>
    <g transform="translate(${x}, ${y}) scale(${s})">${bg(true)}${MOTIF}</g>
  </svg>`;
};

const png = (svg, size, file) =>
  sharp(Buffer.from(svg)).resize(size.w ?? size, size.h ?? size).png().toFile(file);

mkdirSync('public/icons', { recursive: true });
mkdirSync('public/splash', { recursive: true });

await Promise.all([
  png(faviconSvg, 32, 'public/favicon-32.png'),
  png(iconSvg(), 192, 'public/icons/icon-192.png'),
  png(iconSvg(), 512, 'public/icons/icon-512.png'),
  png(iconSvg({ rounded: false, pad: 0.17 }), 512, 'public/icons/icon-maskable-512.png'),
  png(iconSvg({ rounded: false, pad: 0.04 }), 180, 'public/icons/apple-touch-icon.png'),
  ...[[2048, 2732], [1668, 2388], [1640, 2360], [1488, 2266], [1290, 2796], [1179, 2556]]
    .map(([w, h]) => png(splashSvg(w, h), { w, h }, `public/splash/splash-${w}x${h}.png`)),
]);

console.log('All Fovea brand assets generated.');
