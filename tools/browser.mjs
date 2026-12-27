// One headless Chrome for every tool. Uses CHROME_PATH when set, then Playwright's own browser, then the installed Chrome.
import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';

const OS = platform();
function playwrightBrowser() {
  const base =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    (OS === 'darwin'
      ? join(homedir(), 'Library/Caches/ms-playwright')
      : OS === 'win32'
        ? join(process.env.LOCALAPPDATA ?? '', 'ms-playwright')
        : join(homedir(), '.cache/ms-playwright'));
  if (!existsSync(base)) return undefined;
  const dir = readdirSync(base)
    .filter(d => /^chromium-\d+$/.test(d))
    .sort()
    .pop();
  if (!dir) return undefined;
  return [
    'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
    'chrome-linux64/chrome',
    'chrome-linux/chrome',
    'chrome-win64/chrome.exe',
    'chrome-win/chrome.exe',
  ]
    .map(p => join(base, dir, p))
    .find(existsSync);
}
// The games need WebGL. A Mac has a graphics chip to use; test machines elsewhere often do not, so they draw in software.
const gl =
  OS === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

/**
 * Without a graphics chip every frame is drawn by the processor, many times slower. There the tests use a small
 * TV picture and wait longer. Set SOFA_SLOW=1 to try this on any machine.
 */
export const SLOW = process.env.SOFA_SLOW === '1' || (!!process.env.CI && OS !== 'darwin');
export const slow = ms => (SLOW ? ms * 5 : ms);
export const tvView = (width, height) => ({ viewport: SLOW ? { width: 480, height: 270 } : { width, height } });

export function launch() {
  const executablePath = process.env.CHROME_PATH || playwrightBrowser();
  return chromium.launch({
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    headless: true,
    args: [
      ...gl,
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
      '--js-flags=--expose-gc',
    ],
  });
}
export function watch(page, name = '') {
  const errs = [];
  page.on('pageerror', e => errs.push(`${name} ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(`${name} ${m.text()}`);
  });
  return errs;
}
