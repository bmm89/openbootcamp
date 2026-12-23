// Versión sencilla: una sola pantalla. Usa las mismas reglas que la completa.
import { analyze, verdict, LEVELS, BASES } from './src/analyze.js';
import { el, shortUrl } from './src/dom.js';

const $ = (id) => document.getElementById(id);
const main = document.querySelector('main');

function copyButton(label, text) {
  const b = el('button', 'btn', label);
  b.type = 'button';
  b.onclick = async () => {
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copiado'; } catch { b.textContent = 'No se pudo copiar'; }
    setTimeout(() => { b.textContent = label; }, 2000);
  };
  return b;
}

function check(c) {
  const code = () => {
    const pre = el('pre', '', c.fix.code);
    pre.tabIndex = 0;
    return el('div', 'fix', el('p', 'note', c.fix.note), pre, copyButton('Copiar código', c.fix.code));
  };
  return el('details', 'check',
    el('summary', '', el('strong', '', c.title), el('span', `level ${c.level}`, LEVELS[c.level])),
    el('div', 'body', el('p', '', c.detail), el('small', '', `En qué se basa: ${BASES[c.basis].toLowerCase()}`), ...(c.fix ? [code()] : [])));
}

const summary = (r) => [
  `Revisión de ${r.url}`,
  r.answers.map((a) => `${a.q} ${a.chip}. ${a.text}`).join('\n'),
  ...(r.todo.length ? [`Qué mejorar, por orden:\n${r.todo.map((c, i) => `${i + 1}. ${c.title}`).join('\n')}`] : []),
].join('\n\n');

let turn = 0;
async function run(target) {
  const mine = ++turn; // Si llega otra petición, esta se abandona.
  main.hidden = true;
  $('verdict').textContent = 'Mirando la página…';
  $('lead').textContent = 'Suele tardar unos segundos.';
  let data;
  try {
    const tabId = target || (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id;
    [{ result: data }] = await chrome.scripting.executeScript({ target: { tabId }, files: ['src/extract.js'] });
  } catch (e) { console.warn(e); }
  if (mine !== turn) return;
  if (!data || !/^https?:/.test(data.url) || !/html/.test(data.contentType)) {
    $('url').textContent = 'Radiografía rápida';
    $('verdict').textContent = 'Pulsa el icono en la web que quieras mirar';
    $('lead').textContent = 'Solo funciona en páginas web, no en archivos ni en las páginas internas de Chrome.';
    return;
  }
  const r = analyze(data);
  $('url').textContent = shortUrl(r.url);
  $('url').title = r.url;
  [$('verdict').textContent, $('lead').textContent] = verdict(r);
  const first = r.todo.slice(0, 3), rest = r.todo.slice(3);
  const copy = copyButton('Copiar resumen', summary(r));
  copy.classList.add('plain');
  main.replaceChildren(
    el('ul', 'answers', ...r.answers.map((a) => el('li', '', el('h3', '', a.q), el('p', '', a.text), el('span', `chip ${a.level}`, a.chip)))),
    ...(first.length ? [el('h2', '', 'Empieza por aquí'), ...first.map(check)] : []),
    ...(rest.length ? [el('details', 'more', el('summary', '', rest.length === 1 ? 'Ver otro detalle' : `Ver otros ${rest.length} detalles`), ...rest.map(check))] : []),
    copy);
  main.hidden = false;
  main.scrollTop = 0;
}

const here = chrome.windows.getCurrent();
chrome.runtime.onMessage.addListener(async (m) => { if (m.windowId === (await here).id) run(m.tabId); });
run();
