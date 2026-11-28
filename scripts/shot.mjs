// Takes a screenshot of a page with the Windows browser, headless, so work
// done inside WSL can be checked on the same GPU a visitor's browser would use.
//
//   node scripts/shot.mjs [url] [--name=home] [--width=1440] [--height=900]
//                         [--wait=3000] [--mobile] [--browser=chrome|edge]
//                         [--full=9000] [--real] [--hold] [--sound] [--calm]
//
// Images land in .shots/<name>.png. Whatever the page logged to its console
// is printed too, so script errors show up here.
//
// --full=<pixels> captures that much of the page from the top in one pass and
// slices it into <height>-tall tiles (.shots/<name>-01.png, -02.png, …),
// dropping tiles past the end of the page. Use it for long pages.
//
// --hold lets the page choose the moment: it is photographed when its load
// event fires, which the page delays with an image request to /__hold/<id>
// and triggers with /__release/<id> (see shutterHold in vite.config.ts). This
// runs in real time, so it is the mode for anything on the GPU: WebGPU start-up
// and frame-rate measurements mean nothing on a fast-forwarded virtual clock.
//
// --real caps the wait in real time but still captures at the load event.
//
// --sound lets the page play audio without being clicked first, as it could
// after a visitor's click. --calm tells the page the visitor prefers reduced
// motion.
//
// Things learned the hard way on this machine:
//  - WebGPU only exists on secure origins. The WSL address is plain HTTP, so
//    the browser is told to treat it as secure; otherwise every run would
//    silently test the WebGL 2 fallback instead.
//  - A headless capture of a page scrolled to an #anchor comes out blank, so
//    long pages are captured whole and sliced instead.
//  - Windows reaches the WSL dev server by `localhost` only over IPv6, and a
//    headless browser gives up before falling back to it. So localhost URLs
//    are rewritten to the WSL network address.
//  - Edge's headless mode never exits here; Chrome's does. Chrome is the default.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BROWSERS = {
  chrome: '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe',
  edge: '/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
};

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : true;
};

const name = String(flag('name', 'page')).replace(/[^\w-]/g, '_');
const mobile = flag('mobile', false) === true;
const width = Number(flag('width', mobile ? 390 : 1440));
const height = Number(flag('height', mobile ? 844 : 900));
const wait = Number(flag('wait', 3000));
const full = Number(flag('full', 0));
const real = flag('real', false) === true;
const hold = flag('hold', false) === true;
const sound = flag('sound', false) === true;
const calm = flag('calm', false) === true;
const browser = BROWSERS[flag('browser', 'chrome')];

if (!browser || !existsSync(browser)) {
  console.error(`Browser not found: ${browser}`);
  process.exit(1);
}

const wslAddress = execFileSync('hostname', ['-I'], { encoding: 'utf8' }).trim().split(/\s+/)[0];
const url = (args.find((a) => !a.startsWith('--')) ?? 'http://localhost:5173/').replace(
  /^(https?:\/\/)(localhost|127\.0\.0\.1)(?=[:/]|$)/,
  `$1${wslAddress}`,
);

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.shots');
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, `${name}.png`);
rmSync(outFile, { force: true });

const toWindows = (path) => execFileSync('wslpath', ['-w', path], { encoding: 'utf8' }).trim();

// A brand-new throwaway profile for every run, on the Windows side. Headless
// runs never touch the everyday browser profile, and a run that had to be
// killed cannot leave a damaged profile behind to hang the next one.
const localAppData = execFileSync('cmd.exe', ['/c', 'echo %LOCALAPPDATA%'], {
  encoding: 'utf8',
  cwd: '/mnt/c',
  stdio: ['ignore', 'pipe', 'ignore'],
}).trim();
const profileTag = `house-modi-shots-${name}-${Date.now()}`;
const profileDir = `${localAppData}\\Temp\\${profileTag}`;

const result = spawnSync(
  browser,
  [
    '--headless=new',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--ignore-gpu-blocklist',
    '--enable-unsafe-webgpu',
    // Must be "=stderr": the bare flag makes headless Chrome hang on Windows.
    '--enable-logging=stderr',
    '--log-level=0',
    ...(mobile
      ? [
          '--user-agent=Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
        ]
      : []),
    ...(url.startsWith('http://') ? [`--unsafely-treat-insecure-origin-as-secure=${new URL(url).origin}`] : []),
    ...(sound ? ['--autoplay-policy=no-user-gesture-required'] : []),
    ...(calm ? ['--force-prefers-reduced-motion'] : []),
    `--window-size=${width},${full || height}`,
    ...(hold ? [] : [real ? `--timeout=${wait}` : `--virtual-time-budget=${wait}`]),
    `--screenshot=${toWindows(outFile)}`,
    url,
  ],
  { encoding: 'utf8', cwd: '/mnt/c', timeout: 90_000 },
);

// Killing the WSL-side stub on timeout does not stop the Windows processes
// behind it, so sweep up anything still running on this shot's profile.
spawnSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-Command',
    `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${profileTag}*' -and ($_.Name -eq 'chrome.exe' -or $_.Name -eq 'msedge.exe') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
  ],
  { cwd: '/mnt/c', stdio: 'ignore', timeout: 30_000 },
);
try {
  const profileDirWsl = execFileSync('wslpath', ['-u', profileDir], { encoding: 'utf8' }).trim();
  rmSync(profileDirWsl, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
} catch {
  // A file the browser has not let go of yet; the folder is in Temp and harmless.
}

// Keep only what the page itself logged; the browser's own chatter is noise.
const consoleLines = (result.stderr ?? '')
  .split(/\r?\n/)
  .filter((line) => /:CONSOLE[:(]/.test(line))
  .map((line) => line.replace(/^\[[^\]]*\]\s*/, ''));
if (consoleLines.length) console.log(`[${name}] console:\n  ${consoleLines.join('\n  ')}`);

if (!existsSync(outFile)) {
  const why = result.error?.code === 'ETIMEDOUT' ? 'the browser did not finish in time' : `browser exit code ${result.status}`;
  console.error(`[${name}] no screenshot was written: ${why}.`);
  process.exit(1);
}

if (!full) {
  console.log(`[${name}] ${outFile} (${width}x${height}, ${(statSync(outFile).size / 1024).toFixed(0)} kB)`);
  process.exit(0);
}

// Slice the tall capture into viewport-sized tiles.
const { default: sharp } = await import('sharp');
for (const stale of readdirSync(outDir)) {
  if (new RegExp(`^${name}-\\d+\\.png$`).test(stale)) rmSync(join(outDir, stale));
}

// The page ends where the rows stop changing: below it there is only the
// page background, which never varies from one row to the next.
const { data, info } = await sharp(outFile).greyscale().raw().toBuffer({ resolveWithObject: true });
const rowDiffers = (y) => {
  const a = y * info.width;
  const b = (y - 1) * info.width;
  for (let x = 0; x < info.width; x += 4) if (Math.abs(data[a + x] - data[b + x]) > 10) return true;
  return false;
};
let pageBottom = info.height;
while (pageBottom > height && !rowDiffers(pageBottom - 1)) pageBottom--;
pageBottom = Math.min(info.height, pageBottom + 60);

const tiles = Math.ceil(pageBottom / height);
for (let i = 0; i < tiles; i++) {
  const top = i * height;
  const tileHeight = Math.min(height, info.height - top);
  const tileFile = join(outDir, `${name}-${String(i + 1).padStart(2, '0')}.png`);
  await sharp(outFile).extract({ left: 0, top, width: info.width, height: tileHeight }).toFile(tileFile);
}
rmSync(outFile);
console.log(
  `[${name}] page is about ${pageBottom}px tall${pageBottom >= info.height ? ' or more (raise --full)' : ''}; ` +
    `wrote ${tiles} tiles to ${outDir}/${name}-NN.png`,
);
