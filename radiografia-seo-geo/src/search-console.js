// Lee lo que exporta Search Console (ZIP o CSV) sin enviarlo a ningún sitio.
import { sameUrl } from './analyze.js';

export function parseCsv(text) {
  const src = text.replace(/^\uFEFF/, '');
  const head = src.slice(0, src.search(/\r?\n|$/));
  const sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) { if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell);
  return rows.filter((r) => r.some((x) => x.trim()));
}
const whole = (s) => Number(String(s ?? '').replace(/[^\d]/g, '')) || 0;
const decimal = (s) => Number(String(s ?? '').replace(',', '.').replace(/[^\d.]/g, '')) || 0;

// Se reconoce cada tabla por su contenido: los nombres cambian con el idioma.
export function readTable(text) {
  const [head, ...rows] = parseCsv(text);
  if (!head || !rows.length) return null;
  const col = (re) => head.findIndex((h) => re.test(h));
  const clicks = col(/clic/i), impressions = col(/impres/i), position = col(/posici|position/i);
  if (clicks < 1 && impressions < 1) return null;
  const kind = rows.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r[0])) ? 'dates' : rows.every((r) => /^https?:\/\//.test(r[0])) ? 'pages' : /quer|consult/i.test(head[0]) ? 'queries' : null;
  return kind && { kind, hasClicks: clicks > 0, rows: rows.map((r) => ({ key: r[0], clicks: whole(r[clicks]), impressions: whole(r[impressions]), position: position > 0 ? decimal(r[position]) : null })) };
}

async function unzip(buffer) {
  const v = new DataView(buffer), out = [];
  let end = buffer.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('ZIP no válido');
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), names = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, names));
    at += 46 + names + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (!/\.csv$/i.test(name)) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const body = new Blob([buffer.slice(start, start + size)]);
    out.push(await new Response(method === 8 ? body.stream().pipeThrough(new DecompressionStream('deflate-raw')) : body).text());
  }
  return out;
}

export async function readExport(files) {
  const found = {};
  for (const f of files) {
    const buffer = await f.arrayBuffer();
    const isZip = buffer.byteLength > 22 && new DataView(buffer).getUint32(0, true) === 0x04034b50;
    for (const text of isZip ? await unzip(buffer) : [new TextDecoder().decode(buffer)]) {
      const t = readTable(text);
      if (t) { found[t.kind] = t.rows; found.hasClicks = found.hasClicks || t.hasClicks; }
    }
  }
  if (!found.dates && !found.pages && !found.queries) throw new Error('sin tablas reconocibles');
  return found;
}

const sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0);
// web: informe de rendimiento. ai: informe de IA generativa, que ya está incluido en el anterior.
export function summarize({ web, ai }) {
  const out = {};
  if (web) {
    const base = web.dates || web.pages || web.queries;
    const days = (web.dates || []).map((d) => d.key).sort();
    const clicks = sum(base, 'clicks'), impressions = sum(base, 'impressions');
    Object.assign(out, { clicks, impressions, ctr: impressions ? clicks / impressions : null, from: days[0], to: days.at(-1), partial: !web.dates,
      pages: (web.pages || []).toSorted((a, b) => b.clicks - a.clicks).slice(0, 100),
      queries: (web.queries || []).toSorted((a, b) => b.clicks - a.clicks).slice(0, 15),
      // Cerca de la primera página o al final de ella, y con gente buscándolo.
      chances: (web.queries || []).filter((q) => q.position >= 4 && q.position <= 20 && q.impressions >= 20).sort((a, b) => b.impressions - a.impressions).slice(0, 10) });
  }
  if (ai) {
    const base = ai.dates || ai.pages || [];
    out.ai = { clicks: ai.hasClicks ? sum(base, 'clicks') : null, impressions: sum(base, 'impressions'), pages: (ai.pages || []).toSorted((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 15), share: null };
    // Solo los días que están en los dos informes: si no, el porcentaje engaña.
    if (web?.dates && ai.dates && ai.hasClicks) {
      const mine = new Map(ai.dates.map((d) => [d.key, d.clicks]));
      const both = web.dates.filter((d) => mine.has(d.key));
      const total = sum(both, 'clicks');
      if (total) {
        const got = both.reduce((n, d) => n + mine.get(d.key), 0), days = both.map((d) => d.key).sort();
        if (got <= total) Object.assign(out.ai, { share: got / total, shareClicks: got, shareTotal: total, from: days[0], to: days.at(-1) });
      }
    }
  }
  return out;
}

export function sameSite(data, host) {
  const urls = [...(data.pages || []), ...(data.ai?.pages || [])];
  const bare = (h) => h.replace(/^www\./, '');
  return !urls.length || urls.some((p) => { try { return bare(new URL(p.key).hostname) === bare(host); } catch { return false; } });
}
// Páginas que ya traen visitas y tienen algo que arreglar: ahí es donde más duele.
export const atRisk = (data, pages) => (data.pages || []).filter((p) => p.clicks > 0).map((p) => ({ ...p, page: pages.find((x) => sameUrl(x.url, p.key)) }))
  .filter((p) => p.page && p.page.notes.length && p.page.level !== 'unknown').slice(0, 8).map((p) => ({ url: p.key, clicks: p.clicks, notes: p.page.notes }));
export const percent = (x) => `${(x * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`;
export const period = (a, b) => (a && b ? `del ${[a, b].map((d) => new Date(`${d}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })).join(' al ')}` : 'en el periodo exportado');
