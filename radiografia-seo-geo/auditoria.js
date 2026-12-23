import { BASES, LEVELS, analyze } from './src/analyze.js';
import { auditInPage, readPagesInPage } from './src/auditoria-lectura.js';
import { AUDIT_PAGES, buildAudit, deckPrompt, dossier, plan, reportPrompt, wrap } from './src/auditoria.js';
import { ENGINES } from './src/citas.js';
import { el, link, shortUrl } from './src/dom.js';
import { allow, sendTo } from './src/enviar.js';
import { FIRMA } from './src/firma.js';
import { buildDeck, inkOn } from './src/presentacion.js';
import { percent, period, readExport, sameSite, summarize } from './src/search-console.js';
import { analyzeSite, discoverInPage, pickPages } from './src/site.js';

const $ = (id) => document.getElementById(id);
const key = `auditoria-${new URLSearchParams(location.search).get('id')}`;
const job = (await chrome.storage.session.get(key))[key];
const stored = await chrome.storage.local.get(['brand', 'ia']);
const settings = stored.brand || {};
const logos = {}; // mine y client: { data, w, h, light }

// Mide el logo, lo pasa a PNG y mira si es casi blanco: no se vería sobre fondo claro.
async function readLogo(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round((img.naturalWidth || 600) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 300) * k));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, c.width, c.height);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  let seen = 0, light = 0;
  for (let i = 0; i < px.length; i += 4 * 7) if (px[i + 3] > 128) { seen++; if ((px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) > 225) light++; }
  if (!seen) throw new Error('logo vacío');
  // Si no tiene transparencia, el blanco es su propio fondo.
  const total = Math.ceil(px.length / 28);
  return { data: c.toDataURL('image/png'), w: c.width, h: c.height, light: seen < total * 0.97 && light / seen > 0.85 };
}

function drawLogo(which, title, hint) {
  const box = $(`logo-${which}`), l = logos[which];
  const see = el('div', `see${l?.light ? ' dark' : ''}`);
  if (l) { const i = el('img'); i.src = l.data; i.alt = title; see.append(i); } else see.textContent = 'Sin logo';
  const file = el('input');
  file.type = 'file';
  file.accept = 'image/png,image/jpeg,image/webp,image/svg+xml';
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    if (f.size > 3_000_000) { $('msg').textContent = 'Ese logo pesa más de 3 MB. Prueba con uno más ligero.'; return; }
    try {
      const src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
      logos[which] = await readLogo(src);
      $('msg').textContent = '';
      if (which === 'mine') { settings.logo = logos.mine.data; await save(); }
    } catch { $('msg').textContent = 'No se pudo leer ese logo. Prueba con un PNG.'; }
    drawLogo(which, title, hint);
  };
  const pick = el('label', 'pick', l ? 'Cambiar' : 'Elegir archivo', file);
  const row = el('div', '', pick);
  if (l) {
    const off = el('button', '', 'Quitar');
    off.type = 'button';
    off.onclick = async () => { delete logos[which]; if (which === 'mine') { delete settings.logo; await save(); } drawLogo(which, title, hint); };
    row.append(off);
  }
  box.replaceChildren(see, el('strong', '', title), el('p', '', hint), row);
}
const save = () => chrome.storage.local.set({ brand: settings }).catch(() => { $('msg').textContent = 'No se pudieron guardar tus datos de marca.'; });
function paint() {
  const color = settings.color || '#ffd64f';
  document.documentElement.style.setProperty('--brand', color);
  document.documentElement.style.setProperty('--on', `#${inkOn(color.slice(1).toUpperCase())}`);
}
const engine = () => ENGINES.find((e) => e.id === $('ia').value);
const options = () => ({ brand: $('brand').value.trim(), client: $('client').value.trim(), context: $('context').value.trim(), note: $('note').value.trim(), color: settings.color || '#ffd64f',
  logos: [logos.client && 'el del cliente', logos.mine && 'el de quien presenta'].filter(Boolean) });
const fileName = (what, ext) => `${what} - ${(options().client || job.audit.host).replace(/[\\/:*?"<>|]/g, ' ').trim()}.${ext}`.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // Con tildes, algunos sistemas pierden el nombre.
function download(blob, name) {
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

async function audit() {
  const inPage = async (func, ...args) => {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: job.tabId }, func, args });
    if (!res.result) throw new Error('la página no respondió');
    return res.result;
  };
  const step = (t, detail = '') => { $('step').textContent = t; $('page').textContent = detail; };
  $('bar').removeAttribute('value');
  step('Mirando la página a fondo…', 'Velocidad, tecnología, accesibilidad, contacto y logo.');
  if (job.audit) { // Al repetir se vuelve a leer también la página principal.
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: job.tabId }, files: ['src/extract.js'] });
    if (result.url !== job.r.url) throw new Error('la pestaña ya no está en esa página');
    job.r = analyze(result);
    job.deep = null;
  }
  const deep = job.deep ||= await inPage(auditInPage);
  step('Buscando las páginas de la web…');
  const found = await inPage(discoverInPage);
  const { pages: urls, total } = pickPages(found, AUDIT_PAGES);
  const pages = [];
  $('bar').max = urls.length;
  for (let i = 0; i < urls.length; i += 4) {
    $('bar').value = i;
    step(`Leyendo ${urls.length} páginas: ${i} listas`, urls.slice(i, i + 4).map(shortUrl).join(' · '));
    pages.push(...await inPage(readPagesInPage, urls.slice(i, i + 4), 9000));
  }
  const slow = pages.filter((p) => !p.status).map((p) => p.url).slice(0, 6);
  if (slow.length) {
    step('Repasando las páginas más lentas…');
    for (const p of await inPage(readPagesInPage, slow, 15000)) pages[pages.findIndex((x) => x.url === p.url)] = p;
  }
  step('Ordenando los resultados…');
  return buildAudit({ r: job.r, deep, site: analyzeSite(pages, found.source), pages, total, citas: job.citas, saved: job.saved, gsc: job.gsc, date: Date.now() });
}

const table = (heads, rows) => el('table', '', el('thead', '', el('tr', '', ...heads.map((h) => { const t = el('th', '', h); t.scope = 'col'; return t; }))),
  el('tbody', '', ...rows.map(([first, ...rest]) => { const t = el('th', '', first); t.scope = 'row'; return el('tr', '', t, ...rest.map((c) => el('td', '', c))); })));
const level = (l) => el('span', `level ${l}`, LEVELS[l]);

const nf = (n) => n.toLocaleString('es-ES');
function gscView(a) {
  const g = a.gsc, facts = [];
  if (g.clicks !== undefined) facts.push(['Clics desde Google', nf(g.clicks)], ['Veces que ha aparecido', nf(g.impressions)], ['De cada 100 que la ven, entran', g.ctr === null ? 'Sin dato' : (g.ctr * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })]);
  if (g.ai) facts.push(['Clics desde la IA de Google', g.ai.clicks === null ? 'Sin dato' : nf(g.ai.clicks)], ['Apariciones en la IA de Google', nf(g.ai.impressions)], ['Parte de los clics que llega de la IA', g.ai.share === null ? 'Faltan días comunes' : percent(g.ai.share)]);
  return [el('h2', '', 'Lo que dice Search Console'), el('p', 'q', `Datos ${period(g.from || g.ai?.from, g.to || g.ai?.to)}.${g.ai ? ' Los clics de la IA ya están incluidos en el total. Google no dice qué búsquedas los trajeron ni separa AI Overviews de AI Mode.' : ''}`),
    el('dl', 'facts', ...facts.map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v)))),
    ...(g.risk.length ? [el('h3', '', 'Páginas con visitas y algo que arreglar'), table(['Página', 'Clics', 'Qué le pasa'], g.risk.map((p) => [link(p.url), nf(p.clicks), p.notes.join(', ')]))] : []),
    ...(g.ai?.pages.length ? [el('h3', '', 'Páginas que más salen en la IA de Google'), table(['Página', 'Clics', 'Apariciones'], g.ai.pages.slice(0, 8).map((p) => [link(p.key), g.ai.clicks === null ? 'Sin dato' : nf(p.clicks), nf(p.impressions)]))] : []),
    ...(g.chances?.length ? [el('h3', '', 'Búsquedas con recorrido'), el('p', 'hint', 'Posición media entre 4 y 20, ordenadas por apariciones. Es una pista de por dónde seguir, no una previsión.'), table(['Búsqueda', 'Posición media', 'Apariciones', 'Clics'], g.chances.map((q) => [q.key, q.position.toLocaleString('es-ES', { maximumFractionDigits: 1 }), nf(q.impressions), nf(q.clicks)]))] : [])];
}

function render() {
  const a = job.audit, o = options();
  document.title = `Auditoría web - ${o.client || a.host}`;
  $('title').textContent = `Auditoría de ${o.client || a.host}`;
  $('lead').textContent = `${a.verdict.join('. ')}`;
  const sign = [logos.client, logos.mine].filter(Boolean).map((l) => { const i = el('img', l.light ? 'dark' : ''); i.src = l.data; i.alt = ''; return i; });
  $('result').replaceChildren(
    el('div', 'by', ...sign, el('p', '', [o.brand && `Presentada por ${o.brand}`, new Date(a.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join(' · '))),
    el('h2', '', 'Cómo está cada área'),
    el('ul', 'areas', ...a.areas.map((x) => { const l = el('a', '', el('h3', '', x.title), level(x.level), el('p', '', x.question)); l.href = `#a-${x.id}`; return el('li', '', l); })),
    el('h2', '', a.priorities.length ? 'Qué haría primero' : 'No hay problemas técnicos que resolver'),
    ...(a.priorities.length ? [el('ol', 'prio', ...a.priorities.map((p, i) => el('li', '', el('b', 'n', String(i + 1)), el('h3', '', p.title), level(p.level), el('p', '', `${p.why} ${p.how}`),
      el('small', '', `Lo visto: ${p.evidence}. Quién: ${p.who.toLowerCase()}. Esfuerzo estimado: ${p.effort.toLowerCase()}.`))))] : [el('p', '', 'El siguiente paso es el contenido: pide el informe extenso a tu IA para ver qué preguntas de clientes quedan sin responder.')]),
    ...(a.gsc ? gscView(a) : []),
    el('h2', '', 'Plan de 90 días'),
    el('div', 'months', ...plan(a).map((m) => el('div', '', el('h3', '', `${m.when}: ${m.title.charAt(0).toLowerCase()}${m.title.slice(1)}`), el('ul', '', ...(m.items.length ? m.items : ['Mantener lo que ya funciona.']).map((t) => el('li', '', t)))))),
    ...a.areas.flatMap((x) => {
      const h = el('h2', '', x.title);
      h.id = `a-${x.id}`;
      return [h, el('p', 'q', x.question), el('dl', 'facts', ...x.facts.map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v)))),
        el('ul', 'finds', ...x.findings.map((f) => el('li', '', level(f.level), el('div', '', el('h3', '', f.title), el('p', '', f.detail), el('small', '', `En qué se basa: ${BASES[f.basis].toLowerCase()}`)))))];
    }),
    ...(a.citas ? [el('h2', '', 'Citas en respuestas de IA'), el('p', 'q', `Citada en ${a.citas.cited} de ${a.citas.total} comprobaciones hechas a mano.`), table(['Pregunta', 'Citada'], a.citas.questions.map((q) => [q.name, `${q.cited} de ${q.total}`]))] : []),
    el('h2', '', 'Todas las páginas revisadas'), el('p', 'q', `${a.site.checked} de ${a.site.total} encontradas.`),
    table(['Página', 'Estado', 'Qué le pasa', 'Palabras'], a.pages.map((p) => [el('span', '', p.title || 'Sin título', el('br'), link(p.url)), level(p.level || 'unknown'), p.notes.join(', ') || 'Nada detectado', p.words === undefined ? '' : p.words.toLocaleString('es-ES')])),
    el('h2', '', 'Hasta dónde llega'),
    el('p', '', `Es una revisión automática de una muestra de páginas, vista desde fuera y sin iniciar sesión. ${a.gsc ? 'Los clics y posiciones vienen de Search Console. No incluye' : 'No incluye tráfico, posiciones,'} ventas ni enlaces de otras webs, y no garantiza resultados. La velocidad se midió en una sola visita. «Sin comprobar» no significa que esté mal.`));
  labels();
  $('logos').hidden = !logos.client && !logos.mine;
  $('result').hidden = false;
}
function labels() {
  $('ai-report').textContent = `Mandar a ${engine().name} que lo escriba`;
  $('ai-deck').textContent = `Mandar a ${engine().name} que haga la PPT`;
}

function say(id, text, good = true) {
  const n = $(id);
  n.textContent = text;
  n.hidden = false;
  n.classList.toggle('no', !good);
}
// Cualquier botón hace antes la auditoría si falta. El permiso se pide primero, mientras dura el clic.
const working = (id, work, usesAi) => { $(id).onclick = async () => {
  $(id).disabled = true;
  try {
    if (usesAi) await allow(engine());
    if (job.audit || await start()) await work();
  } finally { $(id).disabled = false; }
}; };
let chatTab, chatIa; // conversación en la que se pidió el informe
working('ai-report', async () => {
  const o = options();
  chatIa = engine().id;
  chatTab = await sendTo(engine(), reportPrompt(job.audit, o), (t, g) => say('say-report', t, g), { extra: wrap(dossier(job.audit, o)) });
}, true);
working('ai-deck', async () => {
  const o = options();
  const reuse = chatIa === engine().id && await chrome.tabs.get(chatTab).then((t) => !!t.url, () => false) ? chatTab : undefined;
  const files = [logos.client && { name: 'logo-cliente.png', data: logos.client.data }, logos.mine && { name: 'logo-presentacion.png', data: logos.mine.data }].filter(Boolean);
  await sendTo(engine(), deckPrompt(job.audit, o, !!reuse), (t, g) => say('say-deck', t, g), { extra: reuse ? '' : wrap(dossier(job.audit, o)), files, reuse });
}, true);
working('pptx', async () => {
  say('say-deck', 'Preparando la presentación…');
  try {
    const deck = buildDeck(globalThis.PptxGenJS, job.audit, { ...options(), logos });
    download(await deck.write({ outputType: 'blob' }), fileName('Auditoría web', 'pptx'));
    say('say-deck', 'Descargada. Se abre con PowerPoint, Keynote o Google Presentaciones, y lleva el guion en las notas.');
  } catch (e) { console.error(e); say('say-deck', 'No se pudo crear la presentación. Prueba a quitar los logos y repite.', false); }
});
working('pdf', () => window.print());
working('data', () => download(new Blob([dossier(job.audit, { ...options(), full: true })], { type: 'text/markdown' }), fileName('Datos de la auditoría', 'md')));
$('logos').onclick = async () => {
  for (const [l, n] of [[logos.client, 'logo-cliente.png'], [logos.mine, 'logo-presentacion.png']]) if (l) download(await (await fetch(l.data)).blob(), n);
};

const raw = {}; // lo leído de cada informe, solo mientras esta pestaña está abierta
function showGsc(problem) {
  const g = job.gsc, m = $('gsc-msg');
  m.classList.toggle('no', !!problem);
  m.textContent = problem || [g.clicks !== undefined && `${nf(g.clicks)} clics de Google leídos.`, g.ai && (g.ai.clicks === null ? `${nf(g.ai.impressions)} apariciones en la IA leídas; el archivo no trae clics.` : `${nf(g.ai.clicks)} clics desde la IA leídos.`), g.ai?.share != null && `Son el ${percent(g.ai.share)} de los clics en los días comunes.`,
    g.ai && g.clicks !== undefined && g.ai.share === null && g.ai.clicks !== null && 'No puedo calcular la parte que llega de la IA: exporta los dos informes con las mismas fechas.'].filter(Boolean).join(' ');
  if (!problem) $('gsc-state').textContent = 'Añadidos';
}
async function addGsc(which) {
  const files = [...$(`gsc-${which}`).files];
  if (!files.length) return;
  try {
    const next = { ...raw, [which]: await readExport(files) };
    const data = summarize(next);
    if (!sameSite(data, new URL(job.r.url).hostname)) return showGsc('Ese archivo es de otra web. Revisa la propiedad elegida en Search Console.');
    raw[which] = next[which];
    job.gsc = data;
    job.audit = undefined; // hay que rehacerla con los datos nuevos
    $('result').hidden = true;
    await chrome.storage.session.set({ [key]: job });
    showGsc();
  } catch (e) { console.warn(e); showGsc('No reconozco ese archivo. Usa el ZIP o los CSV tal como los descarga Search Console.'); }
}

async function start() {
  $('msg').textContent = '';
  $('go').disabled = true;
  $('working').hidden = false;
  $('result').hidden = true;
  $('working').scrollIntoView({ block: 'center' });
  try {
    job.audit = await audit();
    await chrome.storage.session.set({ [key]: job }).catch(console.warn);
    render();
    $('go').textContent = 'Repetir la auditoría';
    return true;
  } catch (err) {
    console.error(err);
    $('msg').textContent = 'La auditoría se ha cortado. Puede que hayas cerrado la pestaña de la web o cambiado de página. Vuelve a ella y pulsa el icono de la extensión.';
    $('msg').scrollIntoView({ block: 'center' });
    return false;
  } finally {
    $('working').hidden = true;
    $('go').disabled = false;
  }
}

if (!job) {
  $('title').textContent = 'Esta auditoría ya no está';
  $('lead').textContent = 'Se borran al cerrar Chrome. Abre la web, pulsa el icono de la extensión y empieza otra.';
} else {
  $('url').textContent = shortUrl(job.r.url);
  settings.name ??= FIRMA;
  $('brand').value = settings.name;
  $('color').value = settings.color || '#ffd64f';
  $('context').value = (await chrome.storage.local.get(job.contextKey))[job.contextKey] || '';
  $('ia').append(...ENGINES.map((e) => { const x = el('option', '', e.name); x.value = e.id; return x; }));
  $('ia').value = ENGINES.some((e) => e.id === stored.ia) ? stored.ia : ENGINES[0].id;
  paint();
  if (settings.logo) logos.mine = await readLogo(settings.logo).catch(() => undefined);
  // El logo se busca ya, para poder cambiarlo antes de empezar.
  try {
    if (!job.deep) {
      [{ result: job.deep }] = await chrome.scripting.executeScript({ target: { tabId: job.tabId }, func: auditInPage });
      await chrome.storage.session.set({ [key]: job });
    }
    if (job.deep?.logo) logos.client = await readLogo(job.deep.logo);
  } catch (e) { console.warn(e); }
  drawLogo('client', 'Logo del cliente', logos.client ? 'Encontrado en su web. Comprueba que sea el correcto.' : 'No lo he encontrado en la web. Puedes añadirlo.');
  drawLogo('mine', 'Tu logo', 'Se guarda para la próxima vez.');
  $('brand').onchange = () => { settings.name = $('brand').value.trim(); save(); };
  $('color').oninput = () => { settings.color = $('color').value; paint(); };
  $('color').onchange = save;
  $('ia').onchange = () => { chrome.storage.local.set({ ia: $('ia').value }); labels(); if (job.audit) render(); };
  $('context').onchange = () => chrome.storage.local.set({ [job.contextKey]: $('context').value.trim() });
  $('client').oninput = $('brand').oninput = () => { if (job.audit) render(); };
  $('setup').onsubmit = async (e) => { e.preventDefault(); if (await start()) $('result').scrollIntoView({ block: 'start' }); };
  for (const which of ['web', 'ai']) $(`gsc-${which}`).onchange = () => addGsc(which);
  if (job.gsc) showGsc();
  labels();
  $('deliver').hidden = false;
  $('setup').hidden = false;
  if (job.audit) { render(); $('go').textContent = 'Repetir la auditoría'; }
}
