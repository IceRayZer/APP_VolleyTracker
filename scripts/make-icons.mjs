// Génère les icônes PNG de l'app à partir du dessin SVG du ballon.
// Usage : npm run icons (utilise le Chromium de Playwright).
import { writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const NAVY = '#0E1726';
const YELLOW = '#FFC93C';

function ball(scale) {
  // Ballon dessiné dans un carré de 64 unités, centré, mis à l'échelle.
  const t = (64 - 64 * scale) / 2;
  return `<g transform="translate(${t} ${t}) scale(${scale})">
    <circle cx="32" cy="32" r="26" fill="none" stroke="${YELLOW}" stroke-width="4.5"/>
    <g fill="none" stroke="${YELLOW}" stroke-width="4" stroke-linecap="round">
      <path d="M32 32Q23.4 19.7 48.7 12.1"/>
      <path d="M32 32Q46.9 30.7 40.9 56.4"/>
      <path d="M32 32Q25.7 45.6 6.4 27.5"/>
    </g>
  </g>`;
}

const variants = {
  // Icône standard : carré arrondi.
  any: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${NAVY}"/>${ball(0.78)}</svg>`,
  // Icône « maskable » : fond plein, ballon dans la zone sûre (80 %).
  maskable: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${NAVY}"/>${ball(0.6)}</svg>`,
  // iPhone : fond plein, il arrondit lui-même les coins.
  apple: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${NAVY}"/>${ball(0.74)}</svg>`,
};

const outputs = [
  ['public/icons/icon-192.png', variants.any, 192],
  ['public/icons/icon-512.png', variants.any, 512],
  ['public/icons/icon-maskable-512.png', variants.maskable, 512],
  ['public/icons/apple-touch-icon.png', variants.apple, 180],
];

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/favicon.svg', variants.any);

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [file, svg, size] of outputs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  );
  writeFileSync(file, await page.screenshot({ omitBackground: true, type: 'png' }));
  console.log(`${file} (${size} px)`);
}
await browser.close();
