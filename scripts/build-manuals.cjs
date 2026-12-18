// Renders docs/manuals/*.html to public/manuals/*.pdf with the pre-installed Chromium.
// Usage: node scripts/build-manuals.cjs   (needs Playwright; it is not an app dependency)
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const dir = path.join(__dirname, '..', 'docs', 'manuals');
const out = path.join(__dirname, '..', 'public', 'manuals');
const NAMES = {
  'kit-monitor': 'INDOORLABS - Kit monitor and commands',
  'keypad-module': 'INDOORLABS - 20-key keypad module',
  '8255-study-card': 'INDOORLABS - 8255 study card',
  'instruction-reference': 'INDOORLABS - 8086 instruction reference',
};

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const id of Object.keys(NAMES)) {
    await page.goto('file://' + path.join(dir, id + '.html'));
    await page.pdf({ path: path.join(out, id + '.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: '<div style="width:100%;font:8px monospace;color:#777;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
    console.log('wrote', id + '.pdf');
  }
  await browser.close();
})();
