import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SLOTS_PATH = path.resolve(__dirname, '..', 'slots.json');
const SLOTS_JS_PATH = path.resolve(__dirname, '..', 'slots-data.js');

const DATES = [
  { key: 'd30', date: '2026-12-30' },
  { key: 'd31', date: '2026-12-31' },
];

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

const DEFAULT_SNAPSHOT = {
  '2580': { d30: [], d31: ['09:55'], live: true },
  '2114': { d30: [], d31: ['22:00'], live: true },
  '3634': { d30: ['19:45', '21:00'], d31: ['12:15', '21:00'], live: true },
  '3635': { d30: ['19:55'], d31: ['11:10', '12:25', '13:40', '16:10', '18:40', '19:55', '21:10'], live: true },
  '3636': { d30: ['20:05', '21:20'], d31: ['11:20', '12:35', '13:50', '15:05', '16:20', '17:35', '18:50', '21:20'], live: true },
  '2476': { d30: ['19:50', '21:05'], d31: ['14:50', '16:05', '17:20', '18:35', '19:50', '21:05'], live: true },
  '3847': { d30: ['20:05', '22:35'], d31: ['11:20', '13:50', '15:05', '16:20', '17:35', '18:50', '22:35'], live: true },
  '1918': { d30: ['22:00'], d31: ['18:05', '19:25', '20:45', '22:00'], live: true },
  '1949': { d30: ['20:55'], d31: ['15:35', '16:55', '18:15', '19:35', '22:10'], live: true },
  '2478': { d30: ['19:40', '21:05'], d31: ['15:25', '16:50', '18:15', '19:40', '21:05'], live: true },
};

function formatKstNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')} KST`;
}

async function fetchWithTimeout(url, options = {}, ms = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, {
      ...options,
      headers: { 'User-Agent': UA, ...(options.headers || {}) },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchKeyescape(zizumNum, themeNum, date) {
  const res = await fetchWithTimeout('https://www.keyescape.com/controller/run_proc.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `t=get_theme_time&date=${encodeURIComponent(date)}&zizumNum=${zizumNum}&themeNum=${themeNum}`,
  });
  if (!res.ok) throw new Error(`Keyescape HTTP ${res.status}`);
  const json = await res.json();
  if (!json?.status || !Array.isArray(json.data)) {
    throw new Error(`Keyescape invalid payload for ${zizumNum}/${themeNum}`);
  }
  return json.data
    .filter((slot) => String(slot.enable).toUpperCase() === 'Y')
    .map((slot) => `${String(slot.hh).padStart(2, '0')}:${String(slot.mm).padStart(2, '0')}`)
    .sort();
}

async function fetchMurderparkerBranch(jijem, date, matchers) {
  const url = `http://murderparker.com/sub_02/sub02_1.html?JIJEM=${encodeURIComponent(jijem)}&H_Date=${encodeURIComponent(date)}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`Murderparker HTTP ${res.status}`);
  const html = new TextDecoder('euc-kr').decode(await res.arrayBuffer());
  const blocks = html.split('class="reservTime"').slice(1);
  if (blocks.length === 0) throw new Error(`Murderparker empty blocks for ${jijem}`);

  const out = {};
  for (const [id, keyword] of Object.entries(matchers)) {
    const block = blocks.find((b) => b.includes(keyword));
    if (!block) continue;
    const times = [];
    const re = /<span[^>]*class="time"[^>]*>\s*(\d{2}:\d{2})\s*<\/span>[\s\S]*?<span[^>]*class="possibility"[^>]*>\s*([^<]+?)\s*<\/span>/gi;
    let m;
    while ((m = re.exec(block)) !== null) {
      if (m[2].includes('예약가능')) {
        times.push(m[1]);
      }
    }
    out[id] = [...new Set(times)].sort();
  }
  return out;
}

async function fetchReservCompanyStore(baseUrl, keycode, date, mapping) {
  const url = `${baseUrl}/api/booking/stores/${encodeURIComponent(keycode)}?date=${encodeURIComponent(date)}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`${baseUrl} HTTP ${res.status}`);
  const json = await res.json();
  const themes = json?.data?.themes;
  if (!Array.isArray(themes)) throw new Error(`${baseUrl} invalid payload`);

  const out = {};
  for (const [coloryId, themeId] of Object.entries(mapping)) {
    const theme = themes.find((t) => Number(t.id) === themeId);
    if (!theme || !Array.isArray(theme.slots)) continue;
    const times = theme.slots
      .filter((s) => {
        const dayOk = !s.day_string || s.day_string === date;
        const canBook = s.can_book === true || s.can_book === 1 || s.can_book === '1' || s.can_book === 'true';
        const stockOk = s.left_stock === null || s.left_stock === undefined || Number(s.left_stock) > 0;
        return dayOk && canBook && stockOk;
      })
      .map((s) => String(s.integer_to_time || '').slice(0, 5))
      .filter((t) => /^\d{2}:\d{2}$/.test(t));
    out[coloryId] = [...new Set(times)].sort();
  }
  return out;
}

async function loadPrevious() {
  try {
    const raw = await readFile(SLOTS_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.themes) return parsed.themes;
  } catch {
    // Use default snapshot when slots.json does not exist yet
  }
  return structuredClone(DEFAULT_SNAPSHOT);
}

async function main() {
  const previous = await loadPrevious();
  const nextThemes = structuredClone(DEFAULT_SNAPSHOT);
  for (const [id, prevVal] of Object.entries(previous)) {
    if (nextThemes[id]) {
      nextThemes[id] = { ...nextThemes[id], ...prevVal };
    }
  }

  const errors = [];

  // 1. Keyescape (US=2580, 네드=2114)
  const keyTargets = [
    { id: '2580', zizum: 16, theme: 55 },
    { id: '2114', zizum: 14, theme: 48 },
  ];
  for (const target of keyTargets) {
    try {
      const result = { live: true };
      for (const { key, date } of DATES) {
        result[key] = await fetchKeyescape(target.zizum, target.theme, date);
      }
      nextThemes[target.id] = result;
    } catch (err) {
      errors.push(`Keyescape ${target.id}: ${err.message}`);
    }
  }

  // 2. Murderparker WOW 홍대점 (S13) & 홍대 1호점 (S9)
  const mdpkConfigs = [
    { jijem: 'S13', matchers: { '3634': '홈그라운드', '3635': '선택받은 자', '3636': '하(HA)' } },
    { jijem: 'S9',  matchers: { '2476': '주마등', '2478': '엠M' } },
  ];
  for (const cfg of mdpkConfigs) {
    try {
      const byDate = {};
      for (const { key, date } of DATES) {
        byDate[key] = await fetchMurderparkerBranch(cfg.jijem, date, cfg.matchers);
      }
      for (const id of Object.keys(cfg.matchers)) {
        if (byDate.d30[id] !== undefined && byDate.d31[id] !== undefined) {
          nextThemes[id] = { d30: byDate.d30[id], d31: byDate.d31[id], live: true };
        }
      }
    } catch (err) {
      errors.push(`Murderparker ${cfg.jijem}: ${err.message}`);
    }
  }

  // 3. Playtheworld 건대점 (개수작=3847) & Doorescape 이수역점 (검은조직=1918, S.O.S 정글=1949)
  const reservConfigs = [
    { name: 'Playtheworld', baseUrl: 'https://reservation.playthe.world', keycode: 'mtNDxcCKEJKFB1p7', mapping: { '3847': 35 } },
    { name: 'Doorescape',   baseUrl: 'https://doorescape.co.kr',          keycode: 'h1i4d4YyEfBctnpQ', mapping: { '1918': 142, '1949': 143 } },
  ];
  for (const cfg of reservConfigs) {
    try {
      const byDate = {};
      for (const { key, date } of DATES) {
        byDate[key] = await fetchReservCompanyStore(cfg.baseUrl, cfg.keycode, date, cfg.mapping);
      }
      for (const id of Object.keys(cfg.mapping)) {
        if (byDate.d30[id] !== undefined && byDate.d31[id] !== undefined) {
          nextThemes[id] = { d30: byDate.d30[id], d31: byDate.d31[id], live: true };
        }
      }
    } catch (err) {
      errors.push(`${cfg.name}: ${err.message}`);
    }
  }

  const now = new Date();
  const payload = {
    updatedAtKst: formatKstNow(now),
    updatedAtIso: now.toISOString(),
    themes: nextThemes,
  };

  const serialized = JSON.stringify(payload, null, 2);
  await writeFile(SLOTS_PATH, serialized + '\n', 'utf8');
  await writeFile(SLOTS_JS_PATH, `window.__SLOTS_DATA__ = ${serialized};\n`, 'utf8');
  console.log(`Updated slots.json & slots-data.js at ${payload.updatedAtKst}`);
  for (const [id, data] of Object.entries(nextThemes)) {
    console.log(`  [${id}] (${data.live ? 'LIVE' : 'SNAP'}) 12/30=[${data.d30.join(', ')}] | 12/31=[${data.d31.join(', ')}]`);
  }
  if (errors.length > 0) {
    console.warn('Warnings (preserved previous slots for failed sources):');
    for (const e of errors) console.warn('  -', e);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
