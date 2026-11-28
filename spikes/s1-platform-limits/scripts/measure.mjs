/**
 * S1 量測腳本：對部署好的實驗用 Worker 跑各項量測，結果寫成 JSON。
 * 用法：node scripts/measure.mjs <Worker 網址> [結果檔]
 *
 * 每個 HTTP 請求都帶 t=<標籤>，事後用 summarize.mjs 對照 wrangler tail 記下的實際 CPU 時間。
 * 設定 S1_QUICK=1 會縮短休眠和 Alarm 的等待，只用來在本機 wrangler dev 確認腳本能跑完。
 */
import { writeFile } from 'node:fs/promises';

const base = process.argv[2]?.replace(/\/$/, '');
const out = process.argv[3] ?? 'results.json';
if (!base) {
  console.error('用法：node scripts/measure.mjs <Worker 網址> [結果檔]');
  process.exit(1);
}
const run = Date.now().toString(36);
const quick = process.env.S1_QUICK === '1';
const results = { base, run, startedAt: new Date().toISOString(), node: process.version };

const MiB = 1024 * 1024;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args);

async function http(path, { label, body, raw = false } = {}) {
  const url = new URL(base + path);
  if (label) url.searchParams.set('t', label);
  const started = performance.now();
  try {
    const res = await fetch(url, body === undefined ? {} : { method: 'POST', body });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      // 不是 JSON（例如 Cloudflare 的錯誤頁），留下開頭方便判讀
    }
    if (raw)
      return {
        status: res.status,
        ok: res.ok,
        raw: text,
        ms: Math.round(performance.now() - started),
      };
    return {
      status: res.status,
      ok: res.ok && data?.ok !== false,
      data,
      text: data ? undefined : text.slice(0, 300),
      ms: Math.round(performance.now() - started),
    };
  } catch (error) {
    return {
      status: 0,
      ok: false,
      error: String(error),
      ms: Math.round(performance.now() - started),
    };
  }
}

// ---- 和 src/index.ts 的 burn 一模一樣，用來換算迭代次數和 CPU 毫秒 ----
function burn(n) {
  let x = 1;
  for (let i = 0; i < n; i++) x = (Math.imul(x, 1103515245) + 12345) | 0;
  return x;
}

function calibrate() {
  burn(5e7);
  const samples = [];
  for (let k = 0; k < 7; k++) {
    const n = 2e7;
    const before = process.cpuUsage();
    burn(n);
    const used = process.cpuUsage(before);
    samples.push(n / ((used.user + used.system) / 1000));
  }
  samples.sort((a, b) => a - b);
  return Math.round(samples[3]);
}

async function waitReady() {
  for (let i = 0; i < 60; i++) {
    const res = await http('/health');
    if (res.ok) return i;
    await sleep(2000);
  }
  throw new Error('Worker 一直沒有回應 /health');
}

/**
 * 從小到大加重運算量，每一階打三次。全部失敗就停，記下第一次出現失敗的那一階。
 */
async function ladder(name, steps, request) {
  const rows = [];
  for (const step of steps) {
    const trials = [];
    for (let k = 0; k < 3; k++) trials.push(await request(step, `${name}:${step.label}:${k}`));
    const passed = trials.filter((t) => t.ok).length;
    rows.push({ ...step, passed, trials });
    log(name, step.label, `${passed}/3`, trials.map((t) => t.status).join(','));
    if (passed === 0) break;
  }
  return rows;
}

async function cpuTests(itersPerMs) {
  const workerMs = [1, 2, 5, 8, 10, 12, 15, 20, 30, 50, 75, 100, 200, 500, 1000];
  const doMs = [1, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
  const step = (ms) => ({ label: `${ms}ms`, ms, n: Math.round(ms * itersPerMs) });
  results.cpuWorker = await ladder('cpu-worker', workerMs.map(step), (s, label) =>
    http(`/cpu?n=${s.n}`, { label }),
  );
  results.cpuDurableObject = await ladder('cpu-do', doMs.map(step), (s, label) =>
    http(`/do/cpu-${run}/cpu?n=${s.n}`, { label }),
  );
}

async function opsTests() {
  const snap = await http(`/do/ops-${run}/snapshot`, { label: 'snapshot', raw: true });
  if (!snap.ok) throw new Error(`拿不到快照：${snap.status} ${snap.raw?.slice(0, 300)}`);
  const snapshot = snap.raw;
  results.snapshotBytes = new TextEncoder().encode(snapshot).byteLength;
  log('snapshot', results.snapshotBytes, 'bytes');
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].map((n) => ({ label: `${n}ops`, n }));
  results.opsWorker = await ladder('ops-worker', steps, (s, label) =>
    http(`/ops?n=${s.n}`, { label, body: snapshot }),
  );
  results.opsDurableObject = await ladder('ops-do', steps, (s, label) =>
    http(`/do/ops-${run}/ops?n=${s.n}`, { label, body: snapshot }),
  );
}

async function blobTests() {
  const sizes = [
    1_000_000,
    2_000_000,
    2 * MiB,
    2 * MiB + 1,
    4_000_000,
    8_000_000,
    8_000_001,
    8 * MiB,
    8 * MiB + 1,
    16 * MiB,
  ];
  results.blobs = {};
  for (const mode of ['sql', 'kv', 'text']) {
    const rows = [];
    for (const bytes of sizes) {
      const res = await http(`/do/blob-${run}/blob?mode=${mode}&bytes=${bytes}`, {
        label: `blob:${mode}:${bytes}`,
      });
      rows.push({
        bytes,
        ok: res.ok,
        status: res.status,
        readBack: res.data?.readBack,
        error: res.data?.error ?? res.text,
      });
      log('blob', mode, bytes, res.ok ? 'ok' : `fail ${res.data?.error ?? res.status}`);
    }
    // 在最後一個成功和第一個失敗之間二分，精確到 1 KiB
    let lo = Math.max(0, ...rows.filter((r) => r.ok).map((r) => r.bytes));
    let hi = Math.min(Infinity, ...rows.filter((r) => !r.ok && r.bytes > lo).map((r) => r.bytes));
    if (Number.isFinite(hi)) {
      while (hi - lo > 1024) {
        const mid = Math.floor((lo + hi) / 2);
        const res = await http(`/do/blob-${run}/blob?mode=${mode}&bytes=${mid}`, {
          label: `blob:${mode}:${mid}`,
        });
        if (res.ok) lo = mid;
        else hi = mid;
      }
    }
    results.blobs[mode] = { rows, maxOkBytes: lo, minFailBytes: Number.isFinite(hi) ? hi : null };
    log('blob', mode, 'max ok', lo, 'min fail', hi);
  }
}

/** 開一條 WebSocket，提供依類型等下一則訊息的函式。 */
function openSocket(path) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace(/^http/, 'ws') + path);
    ws.binaryType = 'arraybuffer';
    const queue = [];
    const waiters = [];
    const state = { closed: null };
    ws.addEventListener('message', (event) => {
      const msg =
        typeof event.data === 'string' && event.data.startsWith('{')
          ? JSON.parse(event.data)
          : { type: 'raw', data: String(event.data) };
      msg.receivedAt = Date.now();
      const i = waiters.findIndex((w) => w.type === msg.type);
      if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
      else queue.push(msg);
    });
    ws.addEventListener('close', (event) => {
      state.closed = { code: event.code, reason: event.reason, at: Date.now() };
      for (const w of waiters.splice(0)) w.resolve({ type: 'closed', ...state.closed });
    });
    ws.addEventListener('error', () => {
      if (ws.readyState !== WebSocket.OPEN) reject(new Error(`WebSocket 連不上：${path}`));
    });
    ws.addEventListener('open', () =>
      resolve({
        ws,
        state,
        next(type, timeoutMs = 30_000) {
          const i = queue.findIndex((m) => m.type === type);
          if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
          if (state.closed) return Promise.resolve({ type: 'closed', ...state.closed });
          return new Promise((res) => {
            const waiter = { type, resolve: res };
            waiters.push(waiter);
            setTimeout(() => {
              const j = waiters.indexOf(waiter);
              if (j >= 0) {
                waiters.splice(j, 1);
                res({ type: 'timeout' });
              }
            }, timeoutMs);
          });
        },
      }),
    );
  });
}

async function wsSizeTests() {
  const sizes = [1 * MiB, 4 * MiB, 16 * MiB, 32 * MiB - 1024, 32 * MiB, 32 * MiB + 1];
  const rows = [];
  let socket = await openSocket(`/do/ws-${run}/ws?label=size`);
  for (const bytes of sizes) {
    if (socket.state.closed) socket = await openSocket(`/do/ws-${run}/ws?label=size`);
    socket.ws.send(new Uint8Array(bytes));
    const reply = await socket.next('bin', 60_000);
    rows.push({
      bytes,
      ok: reply.type === 'bin' && reply.bytes === bytes,
      reply: reply.type === 'bin' ? reply.bytes : reply,
    });
    log('ws-size', bytes, reply.type === 'bin' ? 'ok' : JSON.stringify(reply));
  }
  socket.ws.close();
  results.wsReceiveSize = rows;
}

async function ping(socket, seq) {
  socket.ws.send(JSON.stringify({ type: 'ping', seq }));
  return socket.next('pong');
}

async function hibernationTests() {
  const socket = await openSocket(`/do/hib-${run}/ws?label=hibernation`);
  const first = await ping(socket, 0);
  const rows = [];
  let prev = first.instance;
  for (const idle of quick ? [1, 2] : [2, 5, 10, 20, 40, 70, 130]) {
    await sleep(idle * 1000);
    const pong = await ping(socket, idle);
    const row = {
      idleSeconds: idle,
      evicted: pong.type === 'pong' ? pong.instance !== prev : null,
      wakes: pong.wakes,
      attachmentKept: pong.attachment?.label === 'hibernation',
      socketOpen: !socket.state.closed,
      reply: pong.type,
    };
    rows.push(row);
    log('hibernation', JSON.stringify(row));
    if (pong.type === 'pong') prev = pong.instance;
  }
  // 自動回應：每 3 秒送一次 auto-ping，共 30 秒，看物件會不會因此一直醒著
  let autoPongs = 0;
  const before = (await ping(socket, 1000)).instance;
  const autoCount = quick ? 2 : 10;
  for (let i = 0; i < autoCount; i++) {
    socket.ws.send('auto-ping');
    const reply = await socket.next('raw', 5000);
    if (reply.data === 'auto-pong') autoPongs++;
    await sleep(3000);
  }
  const after = await ping(socket, 1001);
  results.autoResponse = { sent: autoCount, autoPongs, evictedDuring: after.instance !== before };
  log('auto-response', JSON.stringify(results.autoResponse));
  socket.ws.close();
  results.hibernation = { first: { wakes: first.wakes }, rows };
}

async function alarmTests() {
  const socket = await openSocket(`/do/alarm-${run}/ws?label=alarm`);
  const rows = [];
  let seq = 0;
  for (const seconds of quick ? [1, 2] : [1, 1, 1, 5, 5, 15, 30, 60, 90]) {
    const set = await (async () => {
      socket.ws.send(JSON.stringify({ type: 'alarm', ms: seconds * 1000, seq: ++seq }));
      return socket.next('alarm-set');
    })();
    const fired = await socket.next('alarm', seconds * 1000 + 60_000);
    const row = {
      delaySeconds: seconds,
      lateMs: fired.late ?? null,
      retryCount: fired.retryCount ?? null,
      evictedWhileWaiting: fired.instance ? fired.instance !== set.instance : null,
      clientLateMs: fired.receivedAt && set.at ? fired.receivedAt - set.at : null,
      reply: fired.type,
    };
    rows.push(row);
    log('alarm', JSON.stringify(row));
  }
  socket.ws.close();
  results.alarms = rows;
}

async function main() {
  results.readyAfterTries = await waitReady();
  results.itersPerMs = calibrate();
  log('calibration', results.itersPerMs, 'iterations per ms of CPU on this machine');

  await cpuTests(results.itersPerMs);
  await opsTests();
  await blobTests();
  await wsSizeTests();
  await Promise.all([hibernationTests(), alarmTests()]);

  for (const name of ['cpu', 'ops', 'blob', 'ws', 'hib', 'alarm']) {
    await http(`/do/${name}-${run}/reset`, { label: `reset:${name}` });
  }
  results.finishedAt = new Date().toISOString();
}

try {
  await main();
} catch (error) {
  results.error = String(error?.stack ?? error);
  console.error(error);
  process.exitCode = 1;
} finally {
  await writeFile(out, JSON.stringify(results, null, 2));
  log('wrote', out);
}
