// Records the demo of the pill ageing and resetting on reload:
//   npm run demo-video
// - store/demo.mp4   1920x1200, 24 fps, for YouTube (the store listing's video)
// - store/demo.gif   800x500, 12 fps, for the README and social posts
// Headless Chrome renders test-page/store/shot.html?scene=demo; this script
// moves the page's clock frame by frame over the DevTools protocol, so every
// frame is exact. Needs Google Chrome (CHROME_PATH) and ffmpeg.
import { execFile, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createServer } from 'vite';

const run = promisify(execFile);
const CHROME =
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 5199;
const DEBUG_PORT = 9333;
const FPS = 24;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- timeline ------------------------------------------------------------------
// Each step is one frame: an optional caption, the page's age, and extras.
const MIN = 60_000;
const frames = [];
const hold = (n, step) => { for (let i = 0; i < n; i++) frames.push({ ...step }); };
// 1. A freshly loaded dashboard.
for (let i = 0; i < 36; i++) frames.push({ caption: 'Your dashboard says “Live”…', age: i * 1000 });
// 2. Time passes: 1 minute to 3h 12m, exponentially, crossing amber (15m) and red (2h).
const SWEEP = 120;
for (let i = 0; i <= SWEEP; i++) {
  frames.push({ caption: '…but how long ago did you load it?', age: MIN * 192 ** (i / SWEEP) });
}
// 3. Stale.
hold(48, { caption: 'Last Refresh flags it before you trust it', age: 192 * MIN });
// 4. Reload.
hold(8, { caption: 'One reload later…', age: 192 * MIN, press: true });
frames.push({ caption: 'One reload later…', reload: true });
for (let i = 0; i < 60; i++) frames.push({ caption: '…fresh again', age: i * 500 });

// --- Chrome over the DevTools protocol ---------------------------------------------
async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error('Chrome did not start');
}

function client(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    }
  };
  const opened = new Promise((r) => (ws.onopen = r));
  const send = async (method, params = {}) => {
    await opened;
    return new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  };
  const evaluate = async (expression) => {
    const { exceptionDetails, result } = await send('Runtime.evaluate', { expression, awaitPromise: true });
    if (exceptionDetails) throw new Error(`${expression}: ${exceptionDetails.text} ${result?.description ?? ''}`);
    return result.value;
  };
  return { send, evaluate, close: () => ws.close() };
}

// --- record ------------------------------------------------------------------------------
const server = await createServer({ root: 'test-page', configFile: false, logLevel: 'error', server: { port: PORT, strictPort: true } });
await server.listen();
const profile = mkdtempSync(join(tmpdir(), 'lr-chrome-'));
const framesDir = mkdtempSync(join(tmpdir(), 'lr-frames-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
  '--window-size=1280,800', 'about:blank',
], { stdio: 'ignore' });

try {
  const cdp = client(await connect());
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1.5, mobile: false });
  await cdp.send('Page.navigate', { url: `http://localhost:${PORT}/store/shot.html?scene=demo` });
  await sleep(500);
  await cdp.evaluate('lrDemo.ready()');

  let caption = null;
  for (const [i, f] of frames.entries()) {
    if (f.caption !== caption) await cdp.evaluate(`lrDemo.caption(${JSON.stringify((caption = f.caption))})`);
    if (f.reload) {
      await cdp.evaluate('lrDemo.press(false)');
      await cdp.evaluate('lrDemo.reload()');
    } else {
      await cdp.evaluate(`lrDemo.press(${Boolean(f.press)}); lrDemo.setAge(${Math.round(f.age)})`);
    }
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(framesDir, `${String(i).padStart(4, '0')}.png`), Buffer.from(data, 'base64'));
  }
  cdp.close();

  mkdirSync('store', { recursive: true });
  const input = ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(framesDir, '%04d.png')];
  await run('ffmpeg', [...input, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', 'store/demo.mp4']);
  console.log('store/demo.mp4');
  await run('ffmpeg', [...input, '-vf',
    'fps=12,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4',
    'store/demo.gif']);
  console.log('store/demo.gif');
} finally {
  // Wait for Chrome to exit before deleting its profile.
  const exited = new Promise((r) => chrome.once('exit', r));
  chrome.kill();
  await exited;
  await server.close();
  // Chrome's helper processes can still be writing to the profile for a moment.
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  rmSync(framesDir, { recursive: true, force: true });
}
