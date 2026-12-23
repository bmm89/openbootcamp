// La presentación que hace la extensión sola, con texto, tablas y gráficos editables.
import { BASES, LEVELS } from './analyze.js';
import { plan, seconds } from './auditoria.js';
import { percent, period } from './search-console.js';

const INK = '2C1F45', SOFT = '675D7A', LINE = 'E6E0F0', MIST = 'F5F2FB';
const TONE = { fail: ['A92A1C', 'FFE3DC'], warn: ['7A4A00', 'FFEEBF'], ok: ['17603D', 'D7F4E2'], unknown: ['41497F', 'E7E9FB'], info: ['41497F', 'E7E9FB'] };
const FONT = 'Calibri';
const cut = (t, n) => { const s = String(t || '').trim(); return s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export function inkOn(hex) {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? INK : 'FFFFFF';
}

// logos: { mine, client }, cada uno { data, w, h, light }.
export function buildDeck(Pptx, a, { brand, client, color = '#ffd64f', logos = {}, note = '' }) {
  const main = color.replace('#', '').toUpperCase();
  const on = inkOn(main);
  const name = client || a.host;
  const day = new Date(a.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  const p = new Pptx();
  p.layout = 'LAYOUT_WIDE'; // 13,33 × 7,5 pulgadas
  p.title = `Auditoría web de ${name}`;
  p.author = brand || '';
  // PptxGenJS no protege este campo: un «&» en el nombre dejaría el archivo ilegible.
  p.company = (brand || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  p.lang = 'es-ES';
  p.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const rect = p.ShapeType.rect, round = p.ShapeType.roundRect;

  // El logo se encaja sin deformarlo; si es casi blanco, lleva un fondo oscuro.
  const putLogo = (s, logo, x, y, w, h, right, plate) => {
    if (!logo) return;
    const pad = plate ? 0.2 : logo.light ? 0.12 : 0;
    const k = Math.min((w - pad * 2) / logo.w, (h - pad * 2) / logo.h);
    const lw = logo.w * k, lh = logo.h * k;
    const left = right ? x + w - lw - pad : x + pad;
    if (pad) s.addShape(round, { x: left - pad, y: y + (h - lh) / 2 - pad, w: lw + pad * 2, h: lh + pad * 2, rectRadius: 0.08, fill: { color: logo.light ? INK : 'FFFFFF' } });
    s.addImage({ data: logo.data, x: left, y: y + (h - lh) / 2, w: lw, h: lh, altText: 'Logo' });
  };
  let n = 1;
  const slide = (title, notes) => {
    const s = p.addSlide();
    n++;
    s.background = { color: 'FFFFFF' };
    s.addShape(rect, { x: 0, y: 0, w: 0.22, h: 7.5, fill: { color: main } });
    s.addText(title, { x: 0.8, y: 0.45, w: 10.2, h: 1.1, fontFace: FONT, fontSize: 30, bold: true, color: INK, valign: 'top', margin: 0, fit: 'shrink' });
    putLogo(s, logos.client || logos.mine, 11.2, 0.42, 1.5, 0.65, true);
    s.addText([brand, name].filter(Boolean).join('  ·  '), { x: 0.8, y: 6.98, w: 9, h: 0.3, fontFace: FONT, fontSize: 11, color: SOFT, margin: 0 });
    s.addText(String(n), { x: 11.7, y: 6.98, w: 1, h: 0.3, fontFace: FONT, fontSize: 11, color: SOFT, align: 'right', margin: 0 });
    s.addNotes(notes);
    return s;
  };
  const text = (s, t, x, y, w, h, o = {}) => s.addText(t, { x, y, w, h, fontFace: FONT, fontSize: 18, color: INK, margin: 0, valign: 'top', ...o });
  const chip = (s, level, x, y, label = LEVELS[level], w = 1.5) => s.addText(label, { shape: round, rectRadius: 0.17, x, y, w, h: 0.36, fontFace: FONT, fontSize: 14, bold: true, align: 'center', valign: 'middle', margin: 0, color: TONE[level][0], fill: { color: TONE[level][1] } });
  const bullets = (s, items, x, y, w, h, o = {}) => s.addText(items.map((t, i) => ({ text: t, options: { bullet: { indent: 16 }, breakLine: i < items.length - 1, paraSpaceAfter: 10 } })), { x, y, w, h, fontFace: FONT, fontSize: 18, color: INK, margin: 0, valign: 'top', ...o });
  const cell = (t, o = {}) => ({ text: String(t), options: { fontFace: FONT, fontSize: 14, color: INK, valign: 'middle', margin: [0.05, 0.1, 0.05, 0.1], ...o } });
  const head = (t, o = {}) => cell(t, { bold: true, color: on, fill: { color: main }, ...o });
  const table = (s, rows, y, colW, o = {}) => s.addTable(rows, { x: 0.8, y, w: colW.reduce((x, c) => x + c, 0), colW, border: { type: 'solid', pt: 0.75, color: LINE }, ...o });

  const fails = a.priorities.filter((x) => x.level === 'fail').length;
  const [headline, sub] = a.verdict;

  // 1. Portada
  const cover = p.addSlide();
  cover.background = { color: main };
  putLogo(cover, logos.client, 0.9, 0.7, 3.8, 1.5, false, true);
  putLogo(cover, logos.mine, 8.9, 0.7, 3.5, 1.5, true, true);
  cover.addText('Auditoría web', { x: 0.9, y: 2.75, w: 11.4, h: 1.2, fontFace: FONT, fontSize: 60, bold: true, color: on, margin: 0, valign: 'bottom' });
  cover.addText(name, { x: 0.9, y: 4.05, w: 11.4, h: 0.8, fontFace: FONT, fontSize: 34, color: on, margin: 0, valign: 'top', fit: 'shrink' });
  cover.addText([brand && `Presentada por ${brand}`, day].filter(Boolean).join('  ·  '), { x: 0.9, y: 6.5, w: 11.4, h: 0.4, fontFace: FONT, fontSize: 18, color: on, margin: 0 });
  cover.addNotes(`Bienvenida. Hoy vamos a ver cómo está la web de ${name} desde fuera: cómo la ven Google, los asistentes de IA y las personas que llegan. Terminaremos con un orden claro de lo que haría primero.${note ? `\n\nIndicaciones: ${note}` : ''}`);

  // 2. Situación
  let s = slide(headline, `${headline}. ${sub} Estas tres respuestas son sobre la página principal analizada. Las iremos explicando una a una.\n\nPosible pregunta: ¿esto significa que perdemos ventas? Respuesta: con esta revisión no se puede saber; haría falta mirar los contactos y ventas que llegan de la web.`);
  a.answers.forEach((x, i) => {
    const X = 0.8 + i * 4.0;
    s.addShape(round, { x: X, y: 2.0, w: 3.75, h: 3.6, rectRadius: 0.12, fill: { color: MIST } });
    text(s, x.q, X + 0.3, 2.3, 3.15, 1.0, { fontSize: 20, bold: true });
    chip(s, x.level, X + 0.3, 3.45, x.chip, 1.7);
    text(s, cut(x.text, 110), X + 0.3, 4.05, 3.15, 1.35, { fontSize: 17 });
  });
  text(s, sub, 0.8, 5.95, 11.7, 0.6, { color: SOFT });
  text(s, 'Tres respuestas sobre la página principal:', 0.8, 1.45, 11, 0.4, { color: SOFT });

  // 3. Conceptos
  s = slide('Hoy hay dos puertas de entrada a tu web', 'SEO es el trabajo para que te encuentren en los buscadores. GEO es que una IA pueda entrar en la web, entenderla y usarla como fuente cuando alguien le pregunta. No son rivales: una web clara, rápida y con buen contenido ayuda en los dos casos.\n\nPosible pregunta: ¿hay que elegir? Respuesta: no; la mayoría de las mejoras sirven para ambos.');
  [['SEO', 'Que te encuentren cuando alguien busca', 'Páginas accesibles, títulos claros y contenido que responde a la búsqueda.'], ['GEO', 'Que una IA te entienda y te cite', 'Acceso para sus robots, respuestas directas y datos que respalden lo que dices.']].forEach(([t, b, c], i) => {
    const X = 0.8 + i * 6.0;
    s.addShape(round, { x: X, y: 1.95, w: 5.7, h: 4.2, rectRadius: 0.12, fill: { color: i ? INK : main } });
    const tone = i ? 'FFFFFF' : on;
    text(s, t, X + 0.45, 2.3, 4.8, 1.0, { fontSize: 54, bold: true, color: tone });
    text(s, b, X + 0.45, 3.5, 4.8, 0.95, { fontSize: 24, bold: true, color: tone });
    text(s, c, X + 0.45, 4.65, 4.8, 1.2, { fontSize: 18, color: tone });
  });

  // 4. Qué se ha revisado
  s = slide(`Hemos revisado ${plural(a.site.checked, 'página', 'páginas')} como las ve alguien de fuera`, `La revisión se hizo el ${day}. Se encontraron ${a.site.total} direcciones y se revisaron ${a.site.checked}; se pudieron leer ${a.site.read}. Es una muestra, vista sin iniciar sesión. ${a.gsc ? 'Los datos de Search Console vienen aparte.' : 'No incluye tráfico, posiciones ni ventas: para eso hacen falta los accesos a Search Console y Analytics.'}`);
  [[a.site.checked, 'páginas revisadas'], [a.site.words.toLocaleString('es-ES'), 'palabras leídas'], [a.areas.length, 'áreas analizadas'], [a.site.good, 'páginas sin problemas detectados']].forEach(([v, l], i) => {
    const X = 0.8 + i * 3.0;
    s.addShape(rect, { x: X, y: 2.35, w: 0.06, h: 2.0, fill: { color: main } });
    text(s, String(v), X + 0.25, 2.25, 2.6, 1.1, { fontSize: 48, bold: true, fit: 'shrink' });
    text(s, l, X + 0.25, 3.4, 2.5, 0.95, { fontSize: 18, color: SOFT });
  });
  text(s, a.gsc ? 'Además, los datos de Search Console que nos habéis facilitado.' : 'Lo que no se ve desde fuera: visitas, posiciones, contactos y ventas.', 0.8, 5.4, 11.7, 0.5);

  // Datos reales, si se han aportado
  const g = a.gsc, num = (x) => x.toLocaleString('es-ES');
  if (g) {
    const known = g.ai?.share != null;
    s = slide(known ? `El ${percent(g.ai.share)} de los clics de Google ya llega desde su IA` : g.clicks !== undefined ? `Google ha traído ${num(g.clicks)} clics` : `La web aparece ${num(g.ai.impressions)} veces en la IA de Google`,
      `Datos de Search Console ${period(g.from || g.ai?.from, g.to || g.ai?.to)}.${known ? ` El porcentaje compara solo los días que están en los dos informes: ${num(g.ai.shareClicks)} de ${num(g.ai.shareTotal)} clics, ${period(g.ai.from, g.ai.to)}.` : ''} Los clics de la IA ya están incluidos en el total, no se suman. Google no dice qué búsquedas los trajeron ni separa AI Overviews de AI Mode.`);
    const cards = [g.clicks !== undefined && [num(g.clicks), 'clics desde Google'], g.clicks !== undefined && [num(g.impressions), 'veces que ha aparecido'], g.ai && g.ai.clicks !== null && [num(g.ai.clicks), 'clics desde la IA de Google'], g.ai && [num(g.ai.impressions), 'apariciones en la IA de Google']].filter(Boolean);
    cards.forEach(([v, l], i) => { const X = 0.8 + (known ? (i % 2) * 2.9 : i * 3), Y = known ? 1.95 + Math.floor(i / 2) * 2.2 : 2.35; s.addShape(rect, { x: X, y: Y, w: 0.06, h: 1.7, fill: { color: main } }); text(s, v, X + 0.22, Y, 2.5, 0.8, { fontSize: 34, bold: true, fit: 'shrink' }); text(s, l, X + 0.22, Y + 0.85, 2.4, 0.8, { fontSize: 17, color: SOFT }); });
    if (known) s.addChart(p.ChartType.doughnut, [{ name: 'Clics', labels: ['Desde la IA de Google', 'Resto de Google'], values: [g.ai.shareClicks, g.ai.shareTotal - g.ai.shareClicks] }], { x: 6.9, y: 1.7, w: 5.7, h: 4.5, holeSize: 60, chartColors: ['6A4BD0', 'D9D3E6'], showPercent: false, showValue: false, showLabel: false, showLegend: true, legendPos: 'b', legendFontSize: 16, legendColor: INK, legendFontFace: FONT, dataBorder: { pt: 2, color: 'FFFFFF' } });
    text(s, `Fuente: Search Console, ${period(g.from || g.ai?.from, g.to || g.ai?.to)}.`, 0.8, 6.4, 11.7, 0.4, { fontSize: 14, color: SOFT });
    const path = (u) => { try { return decodeURI(new URL(u).pathname); } catch { return u; } };
    if (g.risk.length) {
      s = slide(g.risk.length === 1 ? 'Una página con visitas tiene algo que arreglar' : `${g.risk.length} páginas con visitas tienen algo que arreglar`, 'Son las primeras que tocaría: ya reciben clics de Google, así que cualquier mejora la nota más gente. Los clics son del periodo exportado y no se puede prometer cuánto subirán.');
      table(s, [[head('Página'), head('Clics', { align: 'center' }), head('Qué le pasa')], ...g.risk.slice(0, 7).map((x) => [cell(cut(path(x.url), 50), { fontSize: 15 }), cell(num(x.clicks), { fontSize: 16, bold: true, align: 'center' }), cell(cut(x.notes.join(', '), 62), { fontSize: 15 })])], 1.85, [5.0, 1.3, 5.4], { rowH: 0.58 });
    }
    if (g.chances?.length) {
      s = slide('Estas búsquedas tienen recorrido', 'La web ya aparece en ellas, pero con una posición media entre 4 y 20. Mejorar la página que responde a cada una es una buena pista de por dónde seguir. Es una orientación, no una previsión.');
      table(s, [[head('Búsqueda'), head('Posición media', { align: 'center' }), head('Apariciones', { align: 'center' }), head('Clics', { align: 'center' })], ...g.chances.slice(0, 7).map((q) => [cell(cut(q.key, 70), { fontSize: 16 }), cell(q.position.toLocaleString('es-ES', { maximumFractionDigits: 1 }), { fontSize: 16, align: 'center' }), cell(num(q.impressions), { fontSize: 16, align: 'center' }), cell(num(q.clicks), { fontSize: 16, align: 'center' })])], 1.85, [6.1, 2.0, 2.0, 1.6], { rowH: 0.58 });
    }
  }

  // 5. Fortalezas
  if (a.strengths.length) {
    const top = a.strengths.slice(0, 7);
    s = slide(`Partimos de una buena base: ${plural(a.strengths.length, 'cosa ya está', 'cosas ya están')} bien`, `Empezamos por lo que funciona, porque conviene no tocarlo: ${a.strengths.map((x) => x.title).join('; ')}.`);
    table(s, [[head('Qué está bien'), head('Área')], ...top.map((x) => [cell(cut(x.title, 85), { fontSize: 16 }), cell(x.area, { fontSize: 16, color: SOFT })])], 1.85, [8.4, 3.3], { rowH: 0.55 });
  }

  // 6. Mapa de áreas
  const alright = a.areas.filter((x) => x.level === 'ok').length;
  s = slide(fails ? 'Dónde hay que actuar y dónde no' : 'Estado de cada área, de un vistazo', `«Arreglar» es un problema claro. «Revisar» es una mejora recomendable. «Sin comprobar» significa que desde fuera no se puede saber, no que esté mal. ${alright} de ${a.areas.length} áreas están bien.`);
  const main1 = (x) => (x.level === 'ok' ? x.findings.find((f) => f.level === 'ok')?.title || 'Sin problemas detectados' : x.findings.find((f) => f.level === x.level).title);
  table(s, [[head('Área'), head('Pregunta'), head('Estado', { align: 'center' }), head('Lo más importante')], ...a.areas.map((x) => [cell(x.title, { bold: true }), cell(x.question, { color: SOFT }), cell(LEVELS[x.level], { bold: true, align: 'center', color: TONE[x.level][0], fill: { color: TONE[x.level][1] } }), cell(cut(main1(x), 72))])], 1.75, [2.4, 3.3, 1.5, 4.5], { rowH: 0.56 });

  // 7. Prioridades
  const top = a.priorities.slice(0, 6);
  if (top.length) {
    s = slide(top.length === 1 ? 'Solo hay una cosa que resolver' : `Estas son las ${top.length} cosas que resolvería primero`, `El orden sale de dos criterios: primero lo que impide que la web funcione o se encuentre; después, lo que cuesta menos. El esfuerzo es una estimación y hay que confirmarlo con quien mantiene la web.${a.priorities.length > top.length ? ` Hay ${a.priorities.length - top.length} más en el informe.` : ''}`);
    table(s, [[head('#', { align: 'center' }), head('Problema'), head('Páginas', { align: 'center' }), head('Esfuerzo', { align: 'center' }), head('Quién'), head('Prioridad', { align: 'center' })],
      ...top.map((x, i) => [cell(i + 1, { align: 'center', bold: true }), cell(x.title, { fontSize: 16 }), cell(x.urls.length, { align: 'center' }), cell(x.effort, { align: 'center' }), cell(x.who), cell(LEVELS[x.level], { bold: true, align: 'center', color: TONE[x.level][0], fill: { color: TONE[x.level][1] } })])], 1.8, [0.6, 5.6, 1.2, 1.3, 1.5, 1.5], { rowH: 0.62 });
  }

  // 8. Una por problema
  a.priorities.slice(0, 5).forEach((x) => {
    s = slide(x.title, `${x.title}. ${x.why} Lo que se ha visto: ${x.evidence}. ${x.detail}\n\nQué propongo: ${x.how} Lo haría ${x.who.toLowerCase()}, con un esfuerzo estimado ${x.effort.toLowerCase()}.\n\nEn qué se basa: ${BASES[x.basis].toLowerCase()}.\n\nPáginas afectadas:\n${x.urls.slice(0, 10).join('\n')}`);
    chip(s, x.level, 0.8, 1.75);
    text(s, `Área: ${x.area}`, 2.5, 1.78, 5, 0.35, { fontSize: 16, color: SOFT });
    text(s, 'Por qué importa', 0.8, 2.45, 5.6, 0.4, { bold: true, fontSize: 20 });
    text(s, x.why, 0.8, 2.92, 5.5, 1.35, { fontSize: 20 });
    text(s, 'Lo que hemos visto', 0.8, 4.45, 5.6, 0.4, { bold: true, fontSize: 20 });
    text(s, [{ text: cut(x.evidence, 100), options: { breakLine: true } }, { text: cut(x.urls.slice(0, 2).map((u) => u.replace(/^https?:\/\/(www\.)?/, '')).join('\n'), 130), options: { color: SOFT, fontSize: 14 } }], 0.8, 4.92, 5.5, 1.6, { fontSize: 18 });
    s.addShape(round, { x: 6.9, y: 2.45, w: 5.7, h: 3.9, rectRadius: 0.12, fill: { color: MIST } });
    text(s, 'Qué hacer', 7.3, 2.75, 4.9, 0.4, { bold: true, fontSize: 20 });
    text(s, x.how, 7.3, 3.25, 4.9, 1.6, { fontSize: 22 });
    text(s, [{ text: 'Quién: ', options: { bold: true } }, { text: x.who, options: { breakLine: true } }, { text: 'Esfuerzo estimado: ', options: { bold: true } }, { text: x.effort.toLowerCase() }], 7.3, 5.2, 4.9, 0.8, { fontSize: 18 });
  });

  // 9. Páginas
  const count = (l) => a.site.pages.filter((x) => x.level === l).length;
  const states = [['Bien', 'ok', '3FA873'], ['Revisar', 'warn', 'E9B93A'], ['Arreglar', 'fail', 'D2543F'], ['Sin comprobar', 'unknown', '8A90C0']].map(([l, k, c]) => [l, count(k), c]).filter((x) => x[1]);
  s = slide(`${a.site.good} de ${a.site.checked} páginas están sin problemas detectados`, `Es una muestra de ${a.site.checked} páginas de las ${a.site.total} encontradas. ${a.site.broken ? `${plural(a.site.broken, 'página no carga', 'páginas no cargan')} y conviene resolverlo pronto. ` : ''}Que una página esté bien significa que carga, se puede encontrar y tiene título, descripción y titular propios; no valora si su texto convence.`);
  s.addChart(p.ChartType.bar, [{ name: 'Páginas', labels: states.map((x) => x[0]), values: states.map((x) => x[1]) }], { x: 0.7, y: 1.7, w: 5.6, h: 4.9, barDir: 'col', chartColors: states.map((x) => x[2]), showValue: true, dataLabelFontSize: 18, dataLabelFontBold: true, dataLabelColor: INK, dataLabelPosition: 'outEnd', dataLabelFormatCode: '0', catAxisLabelFontSize: 16, catAxisLabelColor: INK, catAxisLabelFontFace: FONT, valAxisHidden: true, valGridLine: { style: 'none' }, barGapWidthPct: 60, showLegend: false, valAxisMinVal: 0 });
  const worst = a.site.pages.filter((x) => x.level !== 'ok').sort((x, y) => (x.level === 'fail' ? 0 : 1) - (y.level === 'fail' ? 0 : 1) || y.notes.length - x.notes.length).slice(0, 6);
  if (worst.length) s.addTable([[head('Página'), head('Qué le pasa')], ...worst.map((x) => { let u = x.url.replace(/^https?:\/\/[^/]+/, '') || '/'; try { u = decodeURI(u); } catch { /* se deja tal cual */ } return [cell(cut(u, 38), { fontSize: 13 }), cell(cut(x.notes.join(', '), 60), { fontSize: 13 })]; })], { x: 6.7, y: 1.85, w: 5.9, colW: [2.9, 3.0], rowH: 0.56, border: { type: 'solid', pt: 0.75, color: LINE } });
  else text(s, 'No hay páginas con problemas en la muestra.', 6.9, 3.4, 5.5, 0.8, { fontSize: 22 });

  // 10. IA
  const bots = a.bots.filter((b) => b.use !== 'entrenamiento');
  const shut = bots.filter((b) => b.allowed === false).length;
  s = slide(a.bots.every((b) => b.allowed === null) ? 'No se pudo comprobar qué robots tienen permiso' : shut ? `La web cierra el paso a ${plural(shut, 'buscador o asistente', 'buscadores o asistentes')}` : 'Los buscadores y las IA tienen permiso para entrar', 'Esto lo decide un archivo llamado robots.txt. Tener permiso no garantiza que una IA cite la web, pero sin él es mucho más difícil. Un sistema de protección podría bloquearlos aunque aquí aparezcan como permitidos.');
  const half = Math.ceil(bots.length / 2);
  [bots.slice(0, half), bots.slice(half)].filter((l) => l.length).forEach((l, i) => s.addTable([[head('Robot'), head('De quién es'), head('Permiso', { align: 'center' })], ...l.map((b) => { const k = b.allowed === null ? 'unknown' : b.allowed ? 'ok' : 'fail'; return [cell(b.name), cell(b.owner, { color: SOFT }), cell({ ok: 'Permitido', fail: 'Bloqueado', unknown: 'Sin comprobar' }[k], { align: 'center', bold: true, color: TONE[k][0], fill: { color: TONE[k][1] } })]; })], { x: 0.8 + i * 6.0, y: 1.85, w: 5.7, colW: [2.4, 1.7, 1.6], rowH: 0.55, border: { type: 'solid', pt: 0.75, color: LINE } }));

  // 11. Velocidad
  const v = a.speed, sp = a.areas.find((x) => x.id === 'velocidad');
  const grade = (x, g, b) => (x === null ? 'unknown' : x <= g ? 'ok' : x <= b ? 'warn' : 'fail');
  s = slide({ ok: 'La página carga bien en esta prueba', warn: 'La velocidad se puede mejorar', fail: 'La página es lenta en esta prueba', unknown: 'La velocidad está pendiente de medir' }[sp.level], 'Es una sola medición, hecha desde un ordenador y con su conexión. Sirve de orientación. Para decidir conviene mirar los datos de visitas reales en Search Console o PageSpeed Insights, sobre todo en el móvil. Los umbrales son los que publica Google.');
  table(s, [[head('Qué se mide'), head('Resultado', { align: 'center' }), head('Se considera bueno', { align: 'center' }), head('Estado', { align: 'center' })],
    ...[['Cuánto tarda en verse lo principal (LCP)', seconds(v.lcp), 'Hasta 2,5 s', grade(v.lcp, 2500, 4000)], ['Cuánto se mueve al cargar (CLS)', v.cls.toLocaleString('es-ES'), 'Hasta 0,1', grade(v.cls, 0.1, 0.25)], ['Cuánto tarda el servidor (TTFB)', seconds(v.ttfb), 'Hasta 0,8 s', grade(v.ttfb, 800, 1800)]]
      .map(([q, r, g, l]) => [cell(q, { fontSize: 18 }), cell(r, { fontSize: 20, bold: true, align: 'center' }), cell(g, { fontSize: 16, align: 'center', color: SOFT }), cell(LEVELS[l], { fontSize: 16, bold: true, align: 'center', color: TONE[l][0], fill: { color: TONE[l][1] } })])], 1.95, [5.6, 2.1, 2.3, 1.7], { rowH: 0.85 });

  // 12. Confianza
  const t = a.areas.find((x) => x.id === 'confianza');
  s = slide('Qué encuentra quien quiere confiar y contactar', 'Se mira solo la página principal analizada. «No visto» no significa que no exista: puede tener otro nombre o estar en otra página. Las páginas legales debe revisarlas alguien de asesoría legal.');
  table(s, [[head('Qué se busca'), head('Qué hemos visto')], ...t.facts.map(([k, x]) => [cell(k, { bold: true, fontSize: 16 }), cell(cut(x, 95), { fontSize: 16 })])], 1.85, [4.2, 7.5], { rowH: 0.62 });

  // 13. Citas, solo si las hay
  if (a.citas) {
    s = slide(`Las IA la citan en ${a.citas.cited} de ${plural(a.citas.total, 'comprobación', 'comprobaciones')}`, 'Son comprobaciones hechas a mano. Las respuestas de las IA cambian aunque la pregunta sea la misma, así que es una muestra y no una medida exacta.');
    table(s, [[head('Pregunta'), head('Citada', { align: 'center' })], ...a.citas.questions.slice(0, 5).map((q) => [cell(cut(q.name, 90), { fontSize: 16 }), cell(`${q.cited} de ${q.total}`, { fontSize: 16, align: 'center', bold: true })])], 1.85, [9.7, 2.0], { rowH: 0.6 });
    if (a.citas.rivals.length) text(s, `También citan: ${cut(a.citas.rivals.slice(0, 5).map((x) => x.host).join(', '), 120)}`, 0.8, 5.85, 11.7, 0.7);
  }

  // 14. Plan
  s = slide('Un plan de 90 días, de lo urgente a lo que hace crecer', 'El primer mes quita lo que frena. El segundo mejora lo que ya existe. El tercero construye contenido nuevo. Los plazos dependen de quién lo haga y hay que cerrarlos juntos.');
  plan(a).forEach((m, i) => {
    const X = 0.8 + i * 4.0;
    s.addShape(rect, { x: X, y: 1.85, w: 3.75, h: 0.95, fill: { color: i === 0 ? main : INK } });
    text(s, [{ text: m.when, options: { fontSize: 14, breakLine: true } }, { text: m.title, options: { fontSize: 20, bold: true } }], X + 0.2, 1.88, 3.4, 0.9, { color: i === 0 ? on : 'FFFFFF', valign: 'middle' });
    bullets(s, m.items.length ? m.items.slice(0, 4).map((x) => cut(x, 105)) : ['Mantener lo que ya funciona.'], X + 0.05, 3.05, 3.6, 3.7, { fontSize: 16 });
  });

  // 15. Medir
  s = slide('Así sabremos si está funcionando', 'Antes de tocar nada, conviene apuntar los datos de hoy. Sin ese punto de partida no se puede saber si algo mejora. Ninguna de estas cifras se puede prometer de antemano.');
  table(s, [[head('Qué miramos'), head('Dónde'), head('Cada cuánto')], ...[['Páginas que aparecen en Google', 'Search Console', 'Cada mes'], ['Búsquedas y clics que recibe la web', 'Search Console', 'Cada mes'], ['Contactos o ventas que llegan de la web', 'Analytics o vuestro CRM', 'Cada mes'], ['Clics que llegan de la IA de Google', 'Search Console, IA generativa', 'Cada mes'], ['Veces que las IA citan la web', 'Las mismas preguntas, repetidas', 'Cada mes'], ['Problemas pendientes', 'Repetir esta auditoría', 'Cada tres meses']].map((x) => x.map((c) => cell(c, { fontSize: 16 })))], 1.85, [5.4, 4.0, 2.3], { rowH: 0.65 });

  // 16. Próximos pasos
  s = slide('Qué necesitamos decidir hoy', 'Cierra la reunión con decisiones concretas: qué se hace, quién y cuándo. Si falta alguien para decidir, agenda esa conversación antes de terminar.');
  bullets(s, [top[0] ? `Dar el visto bueno a lo primero: ${top[0].title.charAt(0).toLowerCase()}${top[0].title.slice(1)}.` : 'Elegir qué contenido se trabaja primero.', 'Quién hará los cambios técnicos y quién los textos.', a.gsc ? 'Acceso a Analytics, para medir contactos y ventas.' : 'Acceso a Search Console y Analytics, para medir desde hoy.', 'Las preguntas que más os hacen los clientes, para llevarlas a la web.', 'Fecha de la próxima revisión.'], 0.8, 1.95, 11.2, 4.4, { fontSize: 24 });

  // 17. Método
  s = slide('Cómo se ha hecho y hasta dónde llega', 'Esta diapositiva puede quedarse como anexo. Está para que cualquiera pueda comprobar en qué se basa cada punto.');
  bullets(s, [`Revisión automática hecha el ${day}, sin iniciar sesión.`, `Muestra de ${a.site.checked} páginas de ${a.site.total} encontradas.`, 'Cada aviso se apoya en documentación, en un estudio o en una práctica habitual. Se indica en las notas.', a.gsc ? 'Los clics y posiciones son de Search Console. No se miden ventas ni enlaces de otras webs.' : 'No mide tráfico, posiciones, ventas ni enlaces de otras webs.', 'No garantiza posiciones en Google ni citas en las IA.'], 0.8, 1.85, 11.6, 3.4, { fontSize: 20 });
  text(s, 'Fuentes: documentación de Google Search Central y web.dev; RFC 9309; Aggarwal et al., GEO: Generative Engine Optimization, KDD 2024 (arXiv 2311.09735); Vercel y MERJ, The rise of the AI crawler, 2024.', 0.8, 5.7, 11.7, 0.9, { fontSize: 14, color: SOFT });
  return p;
}
