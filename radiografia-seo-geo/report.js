import { BASES, LEVELS, compare, toMarkdown, verdict } from './src/analyze.js';
import { el, link, shortUrl } from './src/dom.js';
import { FIRMA } from './src/firma.js';
import { progressText } from './src/progress.js';

const $ = (id) => document.getElementById(id);
const key = `report-${new URLSearchParams(location.search).get('id')}`;
const data = (await chrome.storage.session.get(key))[key];
const settings = (await chrome.storage.local.get('brand')).brand || {};
// Firma por defecto; si se borra el campo, el informe sale sin firma.
settings.name ??= FIRMA;

function item(c, extra = []) {
  return el('li', '', el('span', `level ${c.level}`, LEVELS[c.level]),
    el('div', '', el('h3', '', c.title), el('p', '', c.detail), ...extra, el('small', '', `En qué se basa: ${BASES[c.basis].toLowerCase()}`)));
}
function urls(list) {
  const shown = list.slice(0, 8).map((u) => el('li', '', link(u)));
  if (list.length > 8) shown.push(el('li', '', `y ${list.length - 8} más`));
  return el('ul', 'urls', ...shown);
}

function comparison(r, saved) {
  const head = (t) => { const th = el('th', '', t); th.scope = 'col'; return th; };
  return [
    el('h2', '', 'Frente a otra página'), el('p', 'note', `Comparada con ${shortUrl(saved.url)}. En verde, el mejor valor cuando lo hay.`),
    el('table', '', el('thead', '', el('tr', '', head(''), head('Esta página'), head('La otra'))),
      el('tbody', '', ...compare(r.metrics, saved.metrics).map((x) => {
        const th = el('th', '', x.label);
        th.scope = 'row';
        return el('tr', '', th, el('td', x.win === 'a' ? 'win' : '', x.a), el('td', x.win === 'b' ? 'win' : '', x.b));
      }))),
  ];
}

function citations(c) {
  const rows = (list) => el('table', '', el('tbody', '', ...list.map(([name, value]) => {
    const th = el('th', '', name);
    th.scope = 'row';
    return el('tr', '', th, el('td', '', value));
  })));
  return [
    el('h2', '', '¿La citan las IA?'),
    el('p', '', `Citada en ${c.cited} de ${c.total} ${c.total === 1 ? 'comprobación' : 'comprobaciones'}.${c.namedOf ? ` La marca aparece nombrada en ${c.named} de ${c.namedOf}.` : ''}`),
    rows(c.questions.map((q) => [`${q.name} (${q.engines.join(', ')})`, `${q.cited} de ${q.total}`])),
    ...(c.rivals.length ? [el('h3', 'sub', 'Otras webs citadas en esas respuestas'), rows(c.rivals.map((x) => [x.host, `${x.times} de ${c.total}`]))] : []),
    el('p', 'note', `Comprobaciones hechas a mano sobre respuestas concretas. Las fuentes varían al repetir la misma pregunta, así que es una muestra${c.total < 5 ? ' muy pequeña' : ''}, no una medida exacta.`),
  ];
}

function render() {
  const { r, saved, site, date, change, citas } = data;
  const longDay = (d) => new Date(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  const logo = el('img');
  if (settings.logo) { logo.src = settings.logo; logo.alt = ''; }
  const [head] = verdict(r);
  const good = [...r.seo, ...r.geo].filter((c) => c.level === 'ok');
  const day = longDay(date);
  document.documentElement.style.setProperty('--brand', settings.color || '#ffd64f');
  $('nologo').hidden = !settings.logo;
  // El título es el nombre de archivo que propone Chrome al guardar el PDF.
  document.title = `Informe SEO y GEO - ${$('client').value.trim() || new URL(r.url).hostname}`;
  $('report').replaceChildren(
    el('div', 'who', el('div', 'mine', ...(settings.logo ? [logo] : []), el('span', '', settings.name || '')),
      el('span', '', [$('client').value.trim() && `Para ${$('client').value.trim()}`, day].filter(Boolean).join(' · '))),
    el('h1', '', head), el('p', 'page', link(r.url)),
    ...(site?.broken ? [el('p', 'alert fail', site.broken === 1 ? 'En el resto del sitio hay una página que no carga.' : `En el resto del sitio hay ${site.broken} páginas que no cargan.`)] : []),
    ...($('note').value.trim() ? [el('p', 'comment', $('note').value.trim())] : []),
    el('ul', 'answers', ...r.answers.map((a) => el('li', '', el('h3', '', a.q), el('strong', a.level, a.chip), el('p', '', a.text)))),
    ...(change ? [
      el('h2', '', 'Qué ha cambiado'), el('p', '', `Desde el ${longDay(change.since)}: ${progressText(change)}.`),
      el('ul', 'changes', ...change.fixed.map((t) => el('li', 'ok', `Arreglado: ${t}`)), ...change.added.map((t) => el('li', 'warn', `Nuevo: ${t}`))),
    ] : []),
    ...(citas?.total ? citations(citas) : []),
    ...(r.todo.length ? [el('h2', '', 'Qué mejorar, por orden'), el('ol', 'todo', ...r.todo.map((c) => item(c)))] : []),
    ...(site ? [
      el('h2', '', 'El resto del sitio'), el('p', 'note', `Muestra de ${site.checked} páginas; se pudieron leer ${site.read}.`),
      site.issues.length ? el('ul', 'todo', ...site.issues.map((c) => item(c, [urls(c.urls)]))) : el('p', '', 'Sin problemas en las páginas revisadas.'),
    ] : []),
    ...(saved && saved.url !== r.url ? comparison(r, saved) : []),
    ...(good.length ? [el('h2', '', 'Lo que ya está bien'), el('ul', 'good', ...good.map((c) => el('li', '', c.title)))] : []),
    el('h2', '', 'Cómo leer este informe'),
    el('p', 'note', 'Es una revisión técnica automática hecha en la fecha indicada. No mide posiciones ni tráfico y no garantiza resultados. «Documentación» remite a lo que publican los buscadores o a un estándar; «Estudio», a mediciones publicadas; «Convención», a una práctica habitual sin prueba firme.'),
    el('p', 'note', 'Estudios: Aggarwal et al., GEO: Generative Engine Optimization, KDD 2024 (arXiv 2311.09735). Vercel y MERJ, The rise of the AI crawler, 2024.'),
    ...(settings.name ? [el('p', 'sign', 'Informe elaborado por ', el('strong', '', settings.name))] : []),
  );
}

const say = (t) => { $('msg').textContent = t; };
async function save() {
  try { await chrome.storage.local.set({ brand: settings }); } catch { say('No se pudieron guardar tus datos de marca.'); }
}

if (!data) {
  $('report').append(el('h1', '', 'Este informe ya no está'), el('p', 'page', 'Los informes se borran al cerrar Chrome. Abre la página que quieras revisar y vuelve a crearlo.'));
} else {
  $('brand').value = settings.name || '';
  $('color').value = settings.color || '#ffd64f';
  $('brand').oninput = () => { settings.name = $('brand').value.trim(); render(); };
  $('color').oninput = () => { settings.color = $('color').value; render(); };
  $('brand').onchange = $('color').onchange = save;
  $('client').oninput = $('note').oninput = render;
  $('logo').onchange = () => {
    const file = $('logo').files[0];
    if (!file) return;
    if (file.size > 1_000_000) return say('Ese logo pesa más de 1 MB. Prueba con uno más ligero.');
    const reader = new FileReader();
    reader.onload = () => { settings.logo = reader.result; say(''); render(); save(); };
    reader.onerror = () => say('No se pudo leer ese archivo.');
    reader.readAsDataURL(file);
  };
  $('nologo').onclick = () => { delete settings.logo; $('logo').value = ''; render(); save(); };
  $('tools').onsubmit = (e) => { e.preventDefault(); window.print(); };
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(toMarkdown(data.r, data.saved, data.site)); say('Informe copiado'); } catch { say('No se pudo copiar'); }
  };
  render();
  // Visible solo ahora: lo escrito antes de este punto se perdería.
  $('tools').hidden = false;
}
