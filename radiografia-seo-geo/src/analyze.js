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
export const sameUrl = (a, b) => {
  try {
    const n = (u) => { const x = new URL(u); return x.origin + x.pathname.replace(/\/$/, '') + x.search; };
    return n(a) === n(b);
  } catch { return a === b; }
};

// Órdenes de indexación que afectan a Google, del HTML y de la cabecera.
export function robotsDirectives(meta, header) {
  // Una cabecera «otrobot: noindex» solo afecta a ese robot, y los valores
  // sueltos que le siguen pueden heredar su destinatario.
  let forUs = true;
  const fromHeader = (header || '').toLowerCase().split(',').map((p) => p.trim()).filter((p) => {
    const m = p.match(/^([\w-]+)\s*:\s*(.+)$/);
    if (m && !/^(max-|unavailable_after)/.test(m[1])) forUs = m[1] === 'googlebot';
    return forUs;
  }).map((p) => p.replace(/^googlebot\s*:\s*/, ''));
  return [...(meta || '').toLowerCase().split(','), ...fromHeader].map((x) => x.replace(/\s/g, '')).filter(Boolean);
}

// --- Código listo para pegar ---
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function shorten(text, max = 155) {
  if (text.length <= max) return text;
  const cutAt = text.slice(0, max).lastIndexOf(' ');
  return `${text.slice(0, cutAt > 0 ? cutAt : max).replace(/[\s,;:.]+$/, '')}…`;
}

export function analyze(d) {
  const seo = [], geo = [];
  const add = (list, level, basis, title, detail, fix) => list.push({ level, basis, title, detail, ...(fix && { fix }) });
  const draftTitle = d.titles[0] || d.headings.find((h) => h.level === 1)?.text || 'ESCRIBE AQUÍ EL TÍTULO';
  const draftDesc = d.description || shorten(d.firstParagraph || '') || 'ESCRIBE AQUÍ LA DESCRIPCIÓN';
  const url = new URL(d.url);
  const directives = robotsDirectives(d.robotsMeta, d.page?.xRobots);
  const has = (...names) => directives.some((x) => names.includes(x));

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
    add(seo, 'fail', 'oficial', 'La página pide no salir en buscadores (noindex)',
      'Google no la mostrará en resultados ni en sus respuestas con IA. Quítalo si quieres que se encuentre.');
  } else if (d.page?.status >= 400) {
    add(seo, 'unknown', 'oficial', 'Indexación sin comprobar', 'No hay noindex, pero la página no se pudo leer como visitante anónimo.');
  } else if (!d.page) {
    add(seo, 'unknown', 'oficial', 'Indexación comprobada a medias',
      'El HTML no lleva noindex, pero no se pudo leer la cabecera X-Robots-Tag.');
  } else {
    add(seo, 'ok', 'oficial', 'Se puede encontrar en buscadores', 'No hay noindex en el HTML ni en la cabecera.');
  }

  // --- SEO ---
  const title = d.titles[0] || '';
  if (!title) add(seo, 'fail', 'oficial', 'Falta el título', 'Añade un <title> único que describa la página.',
    { note: 'Va dentro de <head>. Es un borrador: revísalo.', code: `<title>${attr(draftTitle)}</title>` });
  else if (title.length > 60) add(seo, 'warn', 'practica', `Título largo: ${title.length} caracteres`,
    'Google no fija un máximo, pero lo recorta según el ancho de pantalla. Pon lo importante al principio.');
  else add(seo, 'ok', 'oficial', `Título de ${title.length} caracteres`, title);
  if (d.titles.length > 1) add(seo, 'warn', 'oficial', `Hay ${d.titles.length} títulos en el <head>`, 'Deja solo uno.');

  const desc = d.description;
  if (!desc) add(seo, 'warn', 'oficial', 'Falta la descripción para Google',
    'Se llama metadescripción. Sin ella, Google monta el resumen con texto de la página; si la escribes, tienes más opciones de controlar el mensaje.',
    { note: d.firstParagraph ? 'Va dentro de <head>. El borrador sale del primer párrafo: hazlo tuyo.' : 'Va dentro de <head>.',
      code: `<meta name="description" content="${attr(draftDesc)}">` });
  else if (desc.length > 160) add(seo, 'warn', 'practica', `Descripción larga: ${desc.length} caracteres`,
    'No hay límite oficial, pero suele recortarse. Abre con lo esencial.');
  else add(seo, 'ok', 'oficial', `Descripción de ${desc.length} caracteres`, desc);

  const canon = [...new Set(d.canonicals)];
  if (canon.length > 1) add(seo, 'fail', 'oficial', 'Varias URL canónicas distintas', canon.join(' · '));
  else if (!canon.length) add(seo, 'info', 'oficial', 'Sin URL canónica',
    'No es obligatoria. Ayuda cuando la misma página existe en varias direcciones, por ejemplo con parámetros UTM.',
    { note: 'Va dentro de <head>. Comprueba que sea la dirección principal.', code: `<link rel="canonical" href="${attr(url.origin + url.pathname)}">` });
  else if (!sameUrl(canon[0], d.url)) add(seo, 'warn', 'oficial', 'Le dice a Google que la página principal es otra',
    `La URL canónica es ${canon[0]}. Es correcto si esta página es una variante; si no, revísalo.`);
  else add(seo, 'ok', 'oficial', 'Canónica correcta', canon[0]);

  const h1 = d.headings.filter((h) => h.level === 1);
  if (!h1.length) add(seo, 'warn', 'practica', 'Falta un titular principal (H1)', 'Un H1 claro ayuda a entender de qué trata la página.');
  else if (h1.length > 1) add(seo, 'info', 'practica', `Hay ${h1.length} encabezados H1`,
    'No es un error para Google, aunque uno solo suele dar una estructura más clara.');
  else add(seo, 'ok', 'practica', 'Un único H1', h1[0].text || '(sin texto)');
  const jumps = d.headings.filter((h, i) => i && h.level > d.headings[i - 1].level + 1).length;
  if (jumps) add(seo, 'info', 'practica', `${plural(jumps, 'salto', 'saltos')} de nivel en los encabezados`,
    'Afecta sobre todo a quien navega con lector de pantalla. Míralo en el esqueleto de titulares.');

  const { total, noAlt } = d.images;
  if (noAlt.length) add(seo, 'warn', 'oficial', `${noAlt.length} de ${plural(total, 'imagen', 'imágenes')} sin texto alternativo`,
    'Lo usan Google Imágenes y quien no puede verlas. Describe las informativas en el atributo alt; las decorativas deben llevar alt="".');
  else if (total) add(seo, 'ok', 'oficial', 'Todas las imágenes tienen el atributo alt', `${plural(total, 'imagen', 'imágenes')}.`);
  if (noAlt.length) seo.at(-1).action = 'mark-alt';

  if (url.protocol !== 'https:') add(seo, 'fail', 'oficial', 'La página no usa HTTPS', 'Instala un certificado y redirige desde HTTP.');
  if (!d.viewport) add(seo, 'warn', 'oficial', 'Sin configuración para móvil', 'Falta la etiqueta meta viewport.',
    { note: 'Va dentro de <head>.', code: '<meta name="viewport" content="width=device-width, initial-scale=1">' });
  if (!d.lang) add(seo, 'warn', 'oficial', 'Idioma sin declarar',
    'Añade lang="es" en <html>. Lo necesitan lectores de pantalla y traductores; Google detecta el idioma por el texto.',
    { note: 'Sustituye la etiqueta <html>. Cambia «es» si la página está en otro idioma.', code: '<html lang="es">' });
  const ogMissing = ['title', 'description', 'image'].filter((k) => !d.og[k]);
  if (ogMissing.length) add(seo, 'warn', 'practica', 'Al compartirla no se verá completa', `Falta ${ogMissing.map((k) => `og:${k}`).join(', ')}. Las redes improvisarán lo que falte.`,
    { note: 'Va dentro de <head>. Para la imagen se suele usar 1200 × 630 píxeles.',
      code: ogMissing.map((k) => `<meta property="og:${k}" content="${attr({ title: draftTitle, description: draftDesc, image: `${url.origin}/PON-AQUI-TU-IMAGEN.jpg` }[k])}">`).join('\n') });
  else add(seo, 'ok', 'practica', 'Lista para compartir en redes', 'Tiene título, descripción e imagen Open Graph.');

  // --- GEO: ¿pueden leerla? ---
  if (!robotsKnown) {
    add(geo, 'unknown', 'oficial', 'No se pudo leer robots.txt', 'No sabemos qué robots tienen permiso. Ábrelo a mano para comprobarlo.');
  } else {
    const blocked = bots.filter((b) => b.use !== 'entrenamiento' && !b.allowed);
    if (blocked.length) add(geo, 'fail', 'oficial', `No deja entrar a ${plural(blocked.length, 'buscador o asistente', 'buscadores o asistentes')}`,
      `Tu robots.txt bloquea ${blocked.map((b) => `${b.name} (${b.owner})`).join(', ')}. Puede dejarte fuera de sus respuestas.`,
      { note: 'Va en robots.txt, en lugar de las reglas que hoy bloquean a estos robots. Ojo: con grupo propio dejan de seguir las reglas generales, así que añade aquí también las rutas privadas.',
        code: `${blocked.map((b) => `User-agent: ${b.name}`).join('\n')}\nAllow: /` });
    else add(geo, 'ok', 'oficial', 'Deja entrar a los buscadores con IA',
      'Lo dice robots.txt. Un cortafuegos o CDN podría bloquearlos igualmente; eso no se ve desde el navegador.');
    const training = bots.filter((b) => b.use === 'entrenamiento' && !b.allowed);
    if (training.length) add(geo, 'info', 'oficial', 'Rechaza el uso para entrenar IA',
      `${training.map((b) => b.name).join(', ')}. Es una decisión de negocio: son permisos distintos de los de búsqueda.`);
  }

  if (has('nosnippet', 'max-snippet:0')) add(geo, 'fail', 'oficial', 'Prohíbe mostrar fragmentos del texto',
    'Google exige poder mostrar un fragmento para usar la página en sus respuestas con IA.');

  const words = wordsOf(d.mainText).length;
  const cover = d.rawText === null ? null : coverage(d.mainText, d.rawText);
  const pct = cover === null ? 0 : Math.round(cover * 100);
  const jsNote = 'Un estudio de Vercel y MERJ (2024) no vio a los robots de OpenAI, Anthropic ni Perplexity ejecutar JavaScript. Google sí lo hace.';
  if (cover === null) add(geo, 'unknown', 'estudio', 'No se pudo comparar con el HTML inicial', 'La página no respondió a una petición anónima o apenas tiene texto.');
  else if (pct < 50) add(geo, 'fail', 'estudio', `Sin JavaScript solo se ve el ${pct} % del texto`, `${jsNote} Conviene generar el contenido en el servidor.`);
  else if (pct < 90) add(geo, 'warn', 'estudio', `Sin JavaScript se ve el ${pct} % del texto`, `${jsNote} Comprueba que lo importante no se quede fuera.`);
  else add(geo, 'ok', 'estudio', `Sin JavaScript se ve el ${pct} % del texto`, jsNote);

  if (d.rawMeta) {
    const late = [title && !d.rawMeta.title && 'el título', desc && !d.rawMeta.description && 'la descripción'].filter(Boolean);
    if (late.length) add(geo, 'warn', 'estudio', `Sin JavaScript no aparece ${late.join(' ni ')}`, 'Inclúyelo en el HTML que envía el servidor.');
  }

  // --- GEO: ¿merece ser citada? ---
  const quotes = Math.max(d.quoteElements, countQuotes(d.mainText));
  const figures = countFigures(d.mainText);
  const ld = readJsonLd(d.jsonLd);
  const types = [...new Set([...ld.types, ...d.microdataTypes])];
  const isArticle = d.og.type === 'article' || types.some((t) => /(Article|BlogPosting)$/.test(t));
  const found = [plural(d.externalLinks, 'enlace externo', 'enlaces externos'), plural(figures, 'cifra', 'cifras'),
    plural(quotes, 'cita textual', 'citas textuales')].join(', ');
  const paper = 'En el estudio GEO (KDD 2024), añadir fuentes, cifras y citas fue de lo que más aumentó la visibilidad; el efecto cambia según el tema.';
  // Solo se exige a artículos: en una ficha de producto o en una portada sería ruido.
  if (isArticle && words >= 300) {
    const missing = [!d.externalLinks && 'fuentes enlazadas', !figures && 'cifras', !quotes && 'citas textuales'].filter(Boolean);
    if (missing.length) add(geo, 'warn', 'estudio', `Al artículo le faltan ${new Intl.ListFormat('es').format(missing)}`,
      `Tiene ${found}. Añádelas solo si son reales y vienen a cuento. ${paper}`);
    else add(geo, 'ok', 'estudio', 'El artículo respalda lo que dice', `Tiene ${found}. ${paper}`);
  } else {
    add(geo, 'info', 'estudio', 'Fuentes, cifras y citas', `Tiene ${found}. No se valora porque la página no se identifica como artículo o es muy corta.`);
  }

  if (isArticle) {
    const missing = [!(ld.author || d.authorMark) && 'autoría', !(ld.date || d.dateMark) && 'fecha'].filter(Boolean);
    if (missing.length) add(geo, 'warn', 'practica', `Falta ${missing.join(' y ')} en el artículo`, 'Permite saber quién lo firma y si está al día.',
      { note: 'Va en el HTML. Cambia lo que está en mayúsculas y muestra también esos datos a la vista del lector.',
        code: `<script type="application/ld+json">\n${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Article', headline: draftTitle,
          author: { '@type': 'Person', name: 'NOMBRE Y APELLIDOS' }, datePublished: 'AAAA-MM-DD', dateModified: 'AAAA-MM-DD' }, null, 2).replace(/</g, '\\u003c')}\n</script>` });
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
  const count = (l) => [...seo, ...geo].filter((c) => c.level === l).length;
  const search = bots.filter((b) => b.use !== 'entrenamiento');
  const metrics = {
    fail: count('fail'), warn: count('warn'), words, js: cover === null ? null : pct,
    bots: robotsKnown ? search.filter((b) => b.allowed).length : null,
    noAlt: noAlt.length, sources: d.externalLinks, figures, quotes,
    h2: d.headings.filter((h) => h.level === 2 && h.text).map((h) => h.text).slice(0, 40),
  };

  // Las tres preguntas del resumen. Lo que no se pudo leer nunca cuenta como «sí».
  const google = bots[0].allowed;
  const shut = search.filter((b) => b.allowed === false && !/^(Googlebot|Bingbot)$/.test(b.name));
  const names = [...new Set(shut.map((b) => b.name.match(/OAI|ChatGPT/) ? 'ChatGPT' : b.name.match(/Claude/) ? 'Claude' : 'Perplexity'))];
  const list = new Intl.ListFormat('es');
  const answer = (level, chip, text) => ({ level, chip, text });
  const noindex = has('noindex', 'none');
  const readError = !d.page || d.page.status >= 400;
  const answers = [
    { q: '¿Puede encontrarla Google?',
      ...(noindex ? answer('fail', 'No', 'La propia página pide no salir en los resultados.')
        : google === false ? answer('fail', 'No', 'Tu web no deja entrar a su robot.')
        : readError || google === null ? answer('unknown', 'No se sabe', 'La web no respondió bien a un visitante anónimo.')
        : answer('ok', 'Sí', 'Nada le impide mostrarla en los resultados.')) },
    { q: '¿Pueden leerla ChatGPT, Claude y Perplexity?',
      ...(names.length === 3 ? answer('fail', 'No', 'Tu web no los deja entrar.')
        : names.length ? answer('fail', 'No todos', `Tu web pone límites a ${list.format(names)}.`)
        : !robotsKnown || cover === null ? answer('unknown', 'No se sabe', 'No se pudo comprobar todo lo que verían.')
        : pct < 50 ? answer('fail', 'Casi nada', `Pueden entrar, pero sin JavaScript solo se ve el ${pct} % del texto.`)
        : pct < 90 ? answer('warn', 'En parte', `Pueden entrar, pero sin JavaScript se ve el ${pct} % del texto.`)
        : answer('ok', 'Sí', 'Pueden entrar y el texto está a la vista.')) },
    { q: '¿Se ve bien al compartirla?',
      ...(ogMissing.length ? answer('warn', 'A medias', `Falta ${list.format(ogMissing.map((k) => ({ title: 'el título', description: 'la descripción', image: 'la imagen' })[k]))} para redes.`)
        : answer('ok', 'Sí', 'Tiene título, descripción e imagen.')) },
  ];
  const todo = [...seo, ...geo].filter((c) => c.level === 'fail' || c.level === 'warn')
    .sort((a, b) => order[a.level] - order[b.level]);
  return { url: d.url, links: d.links || [], content: d.content || d.mainText.slice(0, 40_000), answers, todo, seo: sort(seo), geo: sort(geo), bots, metrics, headings: d.headings,
    preview: { title, description: desc, og: d.og, host: url.hostname, path: url.pathname } };
}

export const LEVELS = { fail: 'Arreglar', warn: 'Revisar', unknown: 'Sin comprobar', ok: 'Bien', info: 'Dato' };
export const BASES = { oficial: 'Documentación', estudio: 'Estudio', practica: 'Convención' };

// better: qué dirección es mejor. Sin ella la fila solo informa: más palabras,
// cifras o citas no significa que la página sea mejor.
const ROWS = [
  ['fail', 'Por arreglar', -1], ['warn', 'Por revisar', -1], ['js', 'Texto sin JavaScript', 1, ' %'],
  ['bots', 'Buscadores y asistentes que pueden entrar', 1, ` de ${BOTS.filter((b) => b.use !== 'entrenamiento').length}`],
  ['noAlt', 'Imágenes sin alt', -1], ['words', 'Palabras', 0], ['sources', 'Enlaces externos', 0],
  ['figures', 'Cifras', 0], ['quotes', 'Citas textuales', 0],
];
export function compare(mine, other) {
  return ROWS.map(([key, label, better, unit = '']) => {
    const a = mine[key], b = other[key];
    const show = (v) => (v === null ? 'Sin comprobar' : v + unit);
    const win = !better || a === null || b === null || a === b ? null : (a - b) * better > 0 ? 'a' : 'b';
    return { label, a: show(a), b: show(b), win };
  });
}

export function verdict(r) {
  const n = (l) => r.todo.filter((c) => c.level === l).length;
  const fail = n('fail'), warn = n('warn');
  const details = warn === 1 ? 'un detalle' : `${warn} detalles`;
  if (fail) return [fail === 1 ? 'Hay una cosa que arreglar' : `Hay ${fail} cosas que arreglar`, warn ? `Y ${details} por revisar cuando puedas.` : 'Lo demás está en orden.'];
  if (warn) return ['Esta página va bien', `Solo queda${warn === 1 ? '' : 'n'} ${details} por revisar.`];
  if ([...r.seo, ...r.geo].some((c) => c.level === 'unknown')) return ['Sin problemas a la vista', 'Aunque hay cosas que no se pudieron comprobar.'];
  return ['Esta página está en orden', 'No hemos encontrado nada que arreglar en ella.'];
}

export function toMarkdown(r, saved, site) {
  const section = (name, list) => `## ${name}\n\n${list.map((c) => `- **${LEVELS[c.level]}: ${c.title}.** ${c.detail} _(${BASES[c.basis]})_`).join('\n')}`;
  const bots = r.bots.map((b) => `- ${b.name} (${b.owner}): ${b.allowed === null ? 'sin comprobar' : b.allowed ? 'permitido' : 'bloqueado'}`).join('\n');
  const whole = site ? `\n## El resto del sitio (${site.checked} páginas revisadas)\n\n${site.issues.map((c) => `- **${LEVELS[c.level]}: ${c.title}.** ${c.detail}\n${c.urls.map((u) => `  - ${u}`).join('\n')}`).join('\n') || 'Sin problemas.'}\n` : '';
  const versus = saved && saved.url !== r.url
    ? `\n## Comparación\n\nGuardada: ${saved.url}\n\n| | Esta página | Guardada |\n|---|---|---|\n${compare(r.metrics, saved.metrics).map((x) => `| ${x.label} | ${x.a} | ${x.b} |`).join('\n')}\n` : '';
  return `# Radiografía SEO + GEO\n\n${r.url}\n\n${section('SEO', r.seo)}\n\n${section('GEO', r.geo)}\n\n## Robots según robots.txt\n\n${bots}\n${whole}${versus}`;
}
