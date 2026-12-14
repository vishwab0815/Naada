/* eslint-disable */
// Draws the Naada app icons and writes them to assets/.
//
// The mark is a nada-bindu: a gold crescent (nada, sound) with a dot (bindu)
// above it. The dot is drawn like the app's finger marker, a gold bead in a
// cream ring, hanging on a violin string.
//
// Usage (needs Playwright's Chromium, used only to turn the SVGs into PNGs):
//   node tools/logo/make-icons.cjs <path to a folder containing playwright-core>
// Set CHROME_EXE to use a particular Chromium build.
const fs = require('fs');
const path = require('path');

const GOLD_HI = '#F6CB84';
const GOLD = '#E3A653';
const GOLD_LOW = '#CF8C42';
const CREAM = '#F5EDE0';
const BG = '#0B0806';

// On a 1024 x 1024 canvas, before placement. The crescent is an outer circle
// minus a larger circle shifted up, so its tips sit on the outer circle's
// diameter: a deep bowl reads as a crescent (a shallow one reads as a smile).
const GEO = {
  crescent: { cyO: 560, rO: 236, cyI: 482, rI: 246 },
  dot: { y: 392, r: 60 },
  ring: { r: 98, w: 18 },
  string: { x: 512, y1: 150, y2: 392, w: 13 },
};
// Full-bleed icon (iOS, older Android, web): the mark spans about 55% of the width.
const FULL = { scale: 1.18, dy: -28 };
// Adaptive layers are 108dp with only the middle 72dp shown, so the mark is
// smaller there: about 62% of the visible circle, inside the 66dp safe zone.
const ADAPTIVE = { scale: 0.9, dy: -28 };
// The mark on its own, filling its square, for use inside the app.
const MARK = { scale: 1.75, dy: -28 };

function defs(mono) {
  const c = GEO.crescent;
  const s = GEO.string;
  const ink = (color) => (mono ? '#FFFFFF' : color);
  return `<defs>
    <radialGradient id="bg" cx="50%" cy="44%" r="64%">
      <stop offset="0" stop-color="#2F1F11"/><stop offset="0.55" stop-color="#170F09"/><stop offset="1" stop-color="${BG}"/>
    </radialGradient>
    <linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="0" y1="${c.cyO - 40}" x2="0" y2="${c.cyO + c.rO}">
      <stop offset="0" stop-color="${GOLD_HI}"/><stop offset="0.55" stop-color="${GOLD}"/><stop offset="1" stop-color="${GOLD_LOW}"/>
    </linearGradient>
    <radialGradient id="dot" cx="40%" cy="34%" r="72%">
      <stop offset="0" stop-color="#FFE4AE"/><stop offset="0.45" stop-color="${GOLD}"/><stop offset="1" stop-color="#B8762E"/>
    </radialGradient>
    <linearGradient id="string" gradientUnits="userSpaceOnUse" x1="0" y1="${s.y1}" x2="0" y2="${s.y2}">
      <stop offset="0" stop-color="${ink(GOLD_HI)}" stop-opacity="0"/>
      <stop offset="0.5" stop-color="${ink(GOLD_HI)}" stop-opacity="1"/>
      <stop offset="1" stop-color="${ink(GOLD)}" stop-opacity="1"/>
    </linearGradient>
    <filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="28"/></filter>
    <mask id="crescent" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <rect width="1024" height="1024" fill="black"/>
      <circle cx="512" cy="${c.cyO}" r="${c.rO}" fill="white"/>
      <circle cx="512" cy="${c.cyI}" r="${c.rI}" fill="black"/>
    </mask>
  </defs>`;
}

function mark({ scale, dy }, mono) {
  const { dot, ring, string: s } = GEO;
  const parts = [
    mono ? '' : `<circle cx="512" cy="${dot.y}" r="130" fill="${GOLD}" opacity="0.38" filter="url(#glow)"/>`,
    `<rect x="${s.x - s.w / 2}" y="${s.y1}" width="${s.w}" height="${s.y2 - s.y1}" rx="${s.w / 2}" fill="url(#string)"/>`,
    `<rect width="1024" height="1024" fill="${mono ? '#FFFFFF' : 'url(#gold)'}" mask="url(#crescent)"/>`,
    `<circle cx="512" cy="${dot.y}" r="${ring.r}" fill="none" stroke="${mono ? '#FFFFFF' : CREAM}" stroke-width="${ring.w}"/>`,
    `<circle cx="512" cy="${dot.y}" r="${dot.r}" fill="${mono ? '#FFFFFF' : 'url(#dot)'}"/>`,
  ];
  return `<g transform="translate(512 ${512 + dy * scale}) scale(${scale}) translate(-512 -512)">${parts.join('')}</g>`;
}

function svg({ background = false, place = null, mono = false }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${defs(mono)}${
    background ? '<rect width="1024" height="1024" fill="url(#bg)"/>' : ''
  }${place ? mark(place, mono) : ''}</svg>`;
}

// name -> [svg, size in px, transparent]
const ICONS = {
  'icon.png': [svg({ background: true, place: FULL }), 1024, false],
  'android-icon-foreground.png': [svg({ place: ADAPTIVE }), 1024, true],
  'android-icon-background.png': [svg({ background: true }), 1024, false],
  'android-icon-monochrome.png': [svg({ place: ADAPTIVE, mono: true }), 1024, true],
  'splash-icon.png': [svg({ place: FULL }), 1024, true],
  'favicon.png': [svg({ background: true, place: FULL }), 48, false],
  'mark.png': [svg({ place: MARK }), 512, true],
};

async function main() {
  const pwDir = process.argv[2];
  if (!pwDir) throw new Error('Usage: node tools/logo/make-icons.cjs <folder containing playwright-core>');
  const { chromium } = require(path.join(pwDir, 'playwright-core'));
  const assets = path.join(__dirname, '..', '..', 'assets');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined });
  for (const [name, [markup, size, transparent]] of Object.entries(ICONS)) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(
      `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${markup}`,
    );
    await page.screenshot({ path: path.join(assets, name), omitBackground: transparent });
    await page.close();
    console.log('wrote assets/' + name);
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
