/**
 * 把 measure.mjs 的結果和 wrangler tail 記下的實際 CPU 時間整理成一份 Markdown。
 * 用法：node scripts/summarize.mjs <結果檔> [tail 紀錄檔]
 */
import { existsSync, readFileSync } from 'node:fs';

const [resultsPath, tailPath] = process.argv.slice(2);
const results = JSON.parse(readFileSync(resultsPath, 'utf8'));

/** wrangler tail --format json 會把多個 JSON 物件直接接在一起，這裡一個一個切開。 */
function parseConcatenated(text) {
  const items = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          items.push(JSON.parse(text.slice(start, i + 1)));
        } catch {
          // 不是完整的事件，略過
        }
        start = -1;
      }
    }
  }
  return items;
}

const events =
  tailPath && existsSync(tailPath) ? parseConcatenated(readFileSync(tailPath, 'utf8')) : [];
/** 標籤對應的 tail 事件。Worker 轉送給 Durable Object 的請求會有兩筆，一筆 Worker、一筆物件。 */
const byLabel = new Map();
const outcomes = {};
for (const e of events) {
  outcomes[e.outcome] = (outcomes[e.outcome] ?? 0) + 1;
  const url = e.event?.request?.url;
  if (!url) continue;
  const label = new URL(url).searchParams.get('t');
  if (!label) continue;
  const list = byLabel.get(label) ?? [];
  list.push({
    outcome: e.outcome,
    cpu: e.cpuTime ?? null,
    wall: e.wallTime ?? null,
    model: e.executionModel,
  });
  byLabel.set(label, list);
}

/**
 * 只取指定執行環境的那一筆。tail 是抽樣記錄，常常漏掉事件，
 * 漏掉時寧可顯示「-」，也不要拿 Worker 轉送那一筆（結果是 canceled、CPU 0）頂替。
 */
function tailFor(label, model) {
  return (byLabel.get(label) ?? []).find((x) => x.model === model) ?? null;
}

const lines = [];
const out = (s = '') => lines.push(s);
const median = (xs) => {
  const s = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};

out('# S1 量測結果');
out();
out(`- Worker：${results.base}`);
if (process.env.RUN_URL) out(`- 工作流程：${process.env.RUN_URL}`);
out(`- 開始：${results.startedAt}，結束：${results.finishedAt ?? '未完成'}`);
out(
  `- 校正：本機每毫秒 CPU 約 ${results.itersPerMs?.toLocaleString()} 次迭代（Node ${results.node}）`,
);
out(`- tail 事件：${events.length} 筆，結果分布 ${JSON.stringify(outcomes)}`);
if (results.error) out(`- 量測中斷：${results.error.split('\n')[0]}`);
out();

function cpuTable(title, prefix, rows, model) {
  if (!rows) return;
  out(`## ${title}`);
  out();
  out('| 運算量（換算毫秒） | 成功 | 實際 CPU 毫秒（tail） | tail 結果 |');
  out('| --- | --- | --- | --- |');
  for (const r of rows) {
    const tails = r.trials.map((_, k) => tailFor(`${prefix}:${r.label}:${k}`, model));
    out(
      `| ${r.ms} | ${r.passed}/3 | ${tails.map((t) => t?.cpu ?? '-').join(', ')} | ${tails.map((t) => t?.outcome ?? '-').join(', ')} |`,
    );
  }
  out();
}
cpuTable('CPU：Worker', 'cpu-worker', results.cpuWorker, 'stateless');
cpuTable('CPU：Durable Object', 'cpu-do', results.cpuDurableObject, 'durableObject');

function opsTable(title, prefix, rows, model) {
  if (!rows) return;
  out(`## ${title}`);
  out();
  out('| 操作數 | 成功 | 實際 CPU 毫秒（tail） | 每個操作毫秒 |');
  out('| --- | --- | --- | --- |');
  for (const r of rows) {
    const tails = r.trials.map((_, k) => tailFor(`${prefix}:${r.label}:${k}`, model));
    const cpus = tails.map((t) => t?.cpu);
    const m = median(cpus);
    out(
      `| ${r.n} | ${r.passed}/3 | ${cpus.map((c) => c ?? '-').join(', ')} | ${m === null ? '-' : (m / r.n).toFixed(3)} |`,
    );
  }
  out();
}
if (results.snapshotBytes) {
  out(`對局中段的快照：${results.snapshotBytes.toLocaleString()} bytes`);
  out();
}
opsTable('牌桌操作：Worker', 'ops-worker', results.opsWorker, 'stateless');
opsTable('牌桌操作：Durable Object', 'ops-do', results.opsDurableObject, 'durableObject');

if (results.blobs) {
  out('## 單筆資料大小');
  out();
  out('| 寫法 | 最大成功 bytes | 最小失敗 bytes | 失敗訊息 |');
  out('| --- | --- | --- | --- |');
  for (const [mode, b] of Object.entries(results.blobs)) {
    const fail = b.rows.find((r) => !r.ok);
    out(
      `| ${mode} | ${b.maxOkBytes.toLocaleString()} | ${b.minFailBytes?.toLocaleString() ?? '-'} | ${String(fail?.error ?? '-').slice(0, 160)} |`,
    );
  }
  out();
  out('| 寫法 | bytes | 實際 CPU 毫秒（tail） |');
  out('| --- | --- | --- |');
  for (const [mode, b] of Object.entries(results.blobs)) {
    for (const r of b.rows.filter((x) => x.ok)) {
      out(
        `| ${mode} | ${r.bytes.toLocaleString()} | ${tailFor(`blob:${mode}:${r.bytes}`, 'durableObject')?.cpu ?? '-'} |`,
      );
    }
  }
  out();
}

if (results.wsReceiveSize) {
  out('## WebSocket 收訊大小');
  out();
  out('| bytes | 成功 | 回應 |');
  out('| --- | --- | --- |');
  for (const r of results.wsReceiveSize)
    out(`| ${r.bytes.toLocaleString()} | ${r.ok ? '是' : '否'} | ${JSON.stringify(r.reply)} |`);
  out();
}

if (results.hibernation) {
  out('## WebSocket 休眠');
  out();
  out('| 閒置秒數 | 期間被移出記憶體 | 累計建構次數 | 附加資料還在 | 連線還在 |');
  out('| --- | --- | --- | --- | --- |');
  for (const r of results.hibernation.rows) {
    out(`| ${r.idleSeconds} | ${r.evicted} | ${r.wakes} | ${r.attachmentKept} | ${r.socketOpen} |`);
  }
  out();
  if (results.autoResponse) out(`自動回應：${JSON.stringify(results.autoResponse)}`);
  out();
}

if (results.alarms) {
  out('## Alarm');
  out();
  out('| 排程秒數 | 伺服器端延遲毫秒 | 用戶端收到延遲毫秒 | 等待期間被移出記憶體 | 重試次數 |');
  out('| --- | --- | --- | --- | --- |');
  for (const r of results.alarms) {
    out(
      `| ${r.delaySeconds} | ${r.lateMs} | ${r.clientLateMs} | ${r.evictedWhileWaiting} | ${r.retryCount} |`,
    );
  }
  out();
}

console.log(lines.join('\n'));
