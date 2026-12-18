// Renders the INDOORLABS chip mark to PNG icons with the pre-installed Chromium.
// Usage: node scripts/build-icons.cjs
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const mark = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 26" width="100%" height="100%">
<rect width="26" height="26" fill="#0D0D0D"/>
<g transform="translate(${pad} ${pad}) scale(${(26 - pad * 2) / 26})">
<rect x="3" y="2" width="20" height="22" rx="2" fill="#EAEAE6"/><circle cx="13" cy="5.5" r="2" fill="#0D0D0D"/>
<rect x="0" y="8" width="3" height="2" fill="#EAEAE6"/><rect x="0" y="13" width="3" height="2" fill="#EAEAE6"/><rect x="0" y="18" width="3" height="2" fill="#EAEAE6"/>
<rect x="23" y="8" width="3" height="2" fill="#EAEAE6"/><rect x="23" y="13" width="3" height="2" fill="#EAEAE6"/><rect x="23" y="18" width="3" height="2" fill="#FF5500"/>
</g></svg>`;

const OUT = path.join(__dirname, '..', 'public', 'icons');
const ICONS = [
  ['icon-192.png', 192, 2],
  ['icon-512.png', 512, 2],
  ['icon-maskable-512.png', 512, 5.5], // extra padding: Android crops maskable icons to a circle or squircle
  ['apple-touch-icon.png', 180, 3],
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, size, pad] of ICONS) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<body style="margin:0;width:${size}px;height:${size}px">${mark(pad)}</body>`);
    await page.screenshot({ path: path.join(OUT, name) });
    await page.close();
    console.log('wrote', name);
  }
  await browser.close();
})();
