import { parseRobots, isAllowed } from './robots.js';

// level: fail (corregir) · warn (revisar) · ok (bien) · info (dato) · unknown (sin comprobar)
// basis: oficial (documentado por el buscador o por un estándar) · estudio (medido) · practica (convención)

export const BOTS = [
  { name: 'Googlebot', owner: 'Google y sus respuestas con IA', use: 'busqueda' },
  { name: 'Bingbot', owner: 'Bing', use: 'busqueda' },
  { name: 'OAI-SearchBot', owner: 'Búsqueda de ChatGPT', use: 'busqueda' },
  { name: 'Claude-SearchBot', owner: 'Búsqueda de Claude', use: 'busqueda' },
  { name: 'PerplexityBot', owner: 'Perplexity', use: 'busqueda' },
  { name: 'ChatGPT-User', owner: 'ChatGPT, a petición del usuario', use: 'usuario' },
  { name: 'Claude-User', owner: 'Claude, a petición del usuario', use: 'usuario' },
  { name: 'GPTBot', owner: 'Entrenamiento de OpenAI', use: 'entrenamiento' },
  { name: 'ClaudeBot', owner: 'Entrenamiento de Anthropic', use: 'entrenamiento' },
  { name: 'Google-Extended', owner: 'Uso en Gemini', use: 'entrenamiento' },
];

const wordsOf = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

// Qué parte del texto visible está ya en el HTML inicial (tríos de palabras).
export function coverage(rendered, raw) {
  const shingles = (s) => {
    const w = wordsOf(s);
    const set = new Set();
    for (let i = 0; i + 2 < w.length; i++) set.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
    return set;
  };
  const a = shingles(rendered);
  if (!a.size) return null;
  const b = shingles(raw);
  let hit = 0;
  for (const s of a) if (b.has(s)) hit++;
  return hit / a.size;
}

export function readJsonLd(blocks) {
  const types = new Set();
  let errors = 0, author = false, date = false;
  const visit = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 30) return;
    if (Array.isArray(node)) return node.forEach((n) => visit(n, depth + 1));
    for (const t of [node['@type']].flat()) if (typeof t === 'string') types.add(t);
    if (node.author) author = true;
    if (node.datePublished || node.dateModified) date = true;
    Object.values(node).forEach((v) => visit(v, depth + 1));
  };
  for (const block of blocks) {
    try { visit(JSON.parse(block), 0); } catch { errors++; }
  }
  return { types: [...types], errors, author, date };
}

export function countQuotes(text) {
  return [...text.matchAll(/«([^»]{1,600})»|“([^”]{1,600})”/g)]
    .filter((m) => wordsOf(m[1] || m[2]).length >= 5).length;
}
export function countFigures(text) {
  return (text.match(/\d[\d.,]*\s?(?:%|€|\$|m²|km\b|kg\b|millones\b|euros\b|million\b|billion\b|por ciento\b|percent\b)|[$€£]\s?\d/gi) || []).length;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const sameUrl = (a, b) => {
  try {
    const n = (u) => { const x = new URL(u); return x.origin + x.pathname.replace(/\/$/, '') + x.search; };
    return n(a) === n(b);
  } catch { return a === b; }
};

export function analyze(d) {
  const seo = [], geo = [];
  const add = (list, level, basis, title, detail) => list.push({ level, basis, title, detail });
  const url = new URL(d.url);
  const xRobots = d.page?.xRobots.toLowerCase() || '';
  // Una cabecera «otrobot: noindex» solo afecta a ese robot. Los valores
  // sueltos que le siguen pueden heredar su destinatario; se tratan como tales.
  let forUs = true;
  const headerDirectives = xRobots.split(',').map((p) => p.trim()).filter((p) => {
    const m = p.match(/^([\w-]+)\s*:\s*(.+)$/);
    if (m && !/^(max-|unavailable_after)/.test(m[1])) forUs = m[1] === 'googlebot';
    return forUs;
  }).map((p) => p.replace(/^googlebot\s*:\s*/, ''));
  const directives = [...d.robotsMeta.split(',').map((p) => p.trim()), ...headerDirectives];
  const has = (...names) => directives.some((x) => names.includes(x.replace(/\s/g, '')));

  // --- Acceso ---
  const robotsKnown = d.robots && d.robots.status < 500;
  const groups = robotsKnown && d.robots.status === 200 ? parseRobots(d.robots.text) : [];
  const path = url.pathname + url.search;
  const bots = BOTS.map((b) => ({ ...b, allowed: robotsKnown ? isAllowed(groups, b.name, path) : null }));

  if (d.page && d.page.status >= 400) {
    add(seo, 'warn', 'oficial', `Responde con error ${d.page.status} a un visitante anónimo`,
      'La página se pidió sin tu sesión. Si requiere iniciar sesión es normal; si es pública, los buscadores pueden encontrarse el mismo error.');
  }
  if (has('noindex', 'none')) {
    add(seo, 'fail', 'oficial', 'Pide no aparecer en buscadores (noindex)',
      'Google no la mostrará en resultados ni en sus respuestas con IA. Quítalo si quieres que se encuentre.');
  } else if (!d.page) {
    add(seo, 'unknown', 'oficial', 'Indexación comprobada a medias',
      'El HTML no lleva noindex, pero no se pudo leer la cabecera X-Robots-Tag.');
  } else {
    add(seo, 'ok', 'oficial', 'Permite la indexación', 'No hay noindex en el HTML ni en la cabecera.');
  }

  // --- SEO ---
  const title = d.titles[0] || '';
  if (!title) add(seo, 'fail', 'oficial', 'Falta el título', 'Añade un <title> único que describa la página.');
  else if (title.length > 60) add(seo, 'warn', 'practica', `Título largo: ${title.length} caracteres`,
    'Google no fija un máximo, pero lo recorta según el ancho de pantalla. Pon lo importante al principio.');
  else add(seo, 'ok', 'oficial', `Título de ${title.length} caracteres`, title);
  if (d.titles.length > 1) add(seo, 'warn', 'oficial', `Hay ${d.titles.length} títulos en el <head>`, 'Deja solo uno.');

  const desc = d.description;
  if (!desc) add(seo, 'warn', 'oficial', 'Falta la metadescripción',
    'Google creará el resumen con texto de la página. Escribir una te da opciones de controlar el mensaje.');
  else if (desc.length > 160) add(seo, 'warn', 'practica', `Metadescripción larga: ${desc.length} caracteres`,
    'No hay límite oficial, pero suele recortarse. Abre con lo esencial.');
  else add(seo, 'ok', 'oficial', `Metadescripción de ${desc.length} caracteres`, desc);

  const canon = [...new Set(d.canonicals)];
  if (canon.length > 1) add(seo, 'fail', 'oficial', 'Varias URL canónicas distintas', canon.join(' · '));
  else if (!canon.length) add(seo, 'info', 'oficial', 'Sin URL canónica',
    'No es obligatoria. Ayuda cuando la misma página existe en varias direcciones, por ejemplo con parámetros UTM.');
  else if (!sameUrl(canon[0], d.url)) add(seo, 'warn', 'oficial', 'La canónica apunta a otra dirección',
    `${canon[0]}. Es correcto si esta página es una variante; si no, revísalo.`);
  else add(seo, 'ok', 'oficial', 'Canónica correcta', canon[0]);

  const h1 = d.headings.filter((h) => h.level === 1);
  if (!h1.length) add(seo, 'warn', 'practica', 'No hay encabezado H1', 'Un H1 claro ayuda a entender de qué trata la página.');
  else if (h1.length > 1) add(seo, 'info', 'practica', `Hay ${h1.length} encabezados H1`,
    'No es un error para Google, aunque uno solo suele dar una estructura más clara.');
  else add(seo, 'ok', 'practica', 'Un único H1', h1[0].text || '(sin texto)');
  const jumps = d.headings.filter((h, i) => i && h.level > d.headings[i - 1].level + 1).length;
  if (jumps) add(seo, 'info', 'practica', `${plural(jumps, 'salto', 'saltos')} de nivel en los encabezados`,
    'Afecta sobre todo a quien navega con lector de pantalla. Míralo en Estructura.');

  const { total, noAlt } = d.images;
  if (noAlt.length) add(seo, 'warn', 'oficial', `${noAlt.length} de ${plural(total, 'imagen', 'imágenes')} sin atributo alt`,
    'Describe las informativas. Las decorativas deben llevar alt="".');
  else if (total) add(seo, 'ok', 'oficial', 'Todas las imágenes tienen atributo alt', `${plural(total, 'imagen', 'imágenes')}.`);

  if (url.protocol !== 'https:') add(seo, 'fail', 'oficial', 'La página no usa HTTPS', 'Instala un certificado y redirige desde HTTP.');
  if (!d.viewport) add(seo, 'warn', 'oficial', 'Sin configuración para móvil', 'Falta la etiqueta meta viewport.');
  if (!d.lang) add(seo, 'warn', 'oficial', 'Idioma sin declarar',
    'Añade lang="es" en <html>. Lo necesitan lectores de pantalla y traductores; Google detecta el idioma por el texto.');
  const ogMissing = ['title', 'description', 'image'].filter((k) => !d.og[k]);
  if (ogMissing.length) add(seo, 'warn', 'practica', 'Vista al compartir incompleta', `Falta ${ogMissing.map((k) => `og:${k}`).join(', ')}.`);
  else add(seo, 'ok', 'practica', 'Vista al compartir completa', 'Tiene título, descripción e imagen Open Graph.');

  // --- GEO: ¿pueden leerla? ---
  if (!robotsKnown) {
    add(geo, 'unknown', 'oficial', 'No se pudo leer robots.txt', 'No sabemos qué robots tienen permiso. Ábrelo a mano para comprobarlo.');
  } else {
    const blocked = bots.filter((b) => b.use !== 'entrenamiento' && !b.allowed);
    if (blocked.length) add(geo, 'fail', 'oficial', `robots.txt bloquea ${plural(blocked.length, 'robot', 'robots')} de búsqueda o consulta`,
      `${blocked.map((b) => b.name).join(', ')}. Bloquearlos puede dejarte fuera de sus respuestas.`);
    else add(geo, 'ok', 'oficial', 'robots.txt deja pasar a los buscadores con IA',
      'Un cortafuegos o CDN podría bloquearlos igualmente; eso no se ve desde el navegador.');
    const training = bots.filter((b) => b.use === 'entrenamiento' && !b.allowed);
    if (training.length) add(geo, 'info', 'oficial', 'Rechaza el uso para entrenar IA',
      `${training.map((b) => b.name).join(', ')}. Es una decisión de negocio: son permisos distintos de los de búsqueda.`);
  }

  if (has('nosnippet', 'max-snippet:0')) add(geo, 'fail', 'oficial', 'Prohíbe mostrar fragmentos',
    'Google exige poder mostrar un fragmento para usar la página en sus respuestas con IA.');

  const words = wordsOf(d.mainText).length;
  const cover = d.rawText === null ? null : coverage(d.mainText, d.rawText);
  const pct = cover === null ? 0 : Math.round(cover * 100);
  const jsNote = 'Un estudio de Vercel y MERJ (2024) no vio a los robots de OpenAI, Anthropic ni Perplexity ejecutar JavaScript. Google sí lo hace.';
  if (cover === null) add(geo, 'unknown', 'estudio', 'No se pudo comparar con el HTML inicial', 'La página no respondió a una petición anónima o apenas tiene texto.');
  else if (pct < 50) add(geo, 'fail', 'estudio', `Solo el ${pct} % del texto llega sin JavaScript`, `${jsNote} Conviene generar el contenido en el servidor.`);
  else if (pct < 90) add(geo, 'warn', 'estudio', `El ${pct} % del texto llega sin JavaScript`, `${jsNote} Comprueba que lo importante no se quede fuera.`);
  else add(geo, 'ok', 'estudio', `El ${pct} % del texto llega sin JavaScript`, jsNote);

  // --- GEO: ¿merece ser citada? ---
  const quotes = Math.max(d.quoteElements, countQuotes(d.mainText));
  const figures = countFigures(d.mainText);
  const signals = { words, quotes, figures, sources: d.externalLinks };
  if (words < 300) {
    add(geo, 'info', 'estudio', 'Poco texto para valorar citas y datos', `${plural(words, 'palabra', 'palabras')}. Estas señales tienen sentido en artículos y guías.`);
  } else {
    const paper = 'En el estudio GEO (KDD 2024), añadir citas, datos y fuentes fue de lo que más aumentó la visibilidad; el efecto cambia según el tema.';
    const signal = (n, good, bad, tip) => add(geo, n ? 'ok' : 'warn', 'estudio', n ? good : bad, n ? paper : `${tip} ${paper}`);
    signal(d.externalLinks, `Enlaza ${plural(d.externalLinks, 'página externa', 'páginas externas')}`, 'No enlaza fuentes externas', 'Enlaza el origen de lo que afirmas.');
    signal(figures, `Aporta ${plural(figures, 'dato con unidad', 'datos con unidad')}`, 'No aporta cifras', 'Añade datos reales y comprobables donde vengan a cuento.');
    signal(quotes, `Incluye ${plural(quotes, 'cita textual', 'citas textuales')}`, 'No incluye citas textuales', 'Cita a personas expertas o documentos, siempre de forma literal y atribuida.');
  }

  const ld = readJsonLd(d.jsonLd);
  const types = [...new Set([...ld.types, ...d.microdataTypes])];
  if (/Article|BlogPosting/.test(types.join(' '))) {
    const missing = [!(ld.author || d.authorMark) && 'autoría', !(ld.date || d.dateMark) && 'fecha'].filter(Boolean);
    if (missing.length) add(geo, 'warn', 'practica', `Falta ${missing.join(' y ')} en el artículo`, 'Permite saber quién lo firma y si está al día.');
    else add(geo, 'ok', 'practica', 'Artículo con autoría y fecha', 'Se sabe quién lo firma y de cuándo es.');
  }
  if (ld.errors) add(geo, 'fail', 'oficial', `${plural(ld.errors, 'bloque', 'bloques')} de datos estructurados con errores`, 'El JSON-LD no se puede leer: revisa comas y comillas.');
  if (types.length) add(geo, 'info', 'oficial', 'Tiene datos estructurados',
    `${types.slice(0, 12).join(', ')}. Google dice que no hacen falta para sus respuestas con IA, pero sirven para resultados enriquecidos.${types.includes('FAQPage') ? ' Los de FAQPage dejaron de mostrarse en 2026.' : ''}`);
  else if (!ld.errors) add(geo, 'info', 'oficial', 'Sin datos estructurados',
    'Google no los exige para sus respuestas con IA. Valen la pena en productos, recetas, eventos o artículos.');
  if (d.llms?.found) add(geo, 'info', 'oficial', 'Tiene llms.txt', 'Google lo ignora: ni ayuda ni perjudica. Otros servicios pueden usarlo.');

  const order = { fail: 0, warn: 1, unknown: 2, ok: 3, info: 4 };
  const sort = (l) => l.sort((a, b) => order[a.level] - order[b.level]);
  return { url: d.url, seo: sort(seo), geo: sort(geo), bots, signals, headings: d.headings,
    preview: { title, description: desc, og: d.og, host: url.hostname, path: url.pathname } };
}

export const LEVELS = { fail: 'Corregir', warn: 'Revisar', unknown: 'Sin comprobar', ok: 'Bien', info: 'Dato' };
export const BASES = { oficial: 'Documentación', estudio: 'Estudio', practica: 'Convención' };

export function toMarkdown(r) {
  const section = (name, list) => `## ${name}\n\n${list.map((c) => `- **${LEVELS[c.level]}: ${c.title}.** ${c.detail} _(${BASES[c.basis]})_`).join('\n')}`;
  const bots = r.bots.map((b) => `- ${b.name} (${b.owner}): ${b.allowed === null ? 'sin comprobar' : b.allowed ? 'permitido' : 'bloqueado'}`).join('\n');
  return `# Radiografía SEO + GEO\n\n${r.url}\n\n${section('SEO', r.seo)}\n\n${section('GEO', r.geo)}\n\n## Robots según robots.txt\n\n${bots}\n`;
}
