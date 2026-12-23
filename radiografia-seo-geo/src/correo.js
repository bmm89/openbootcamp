import { issueId } from './progress.js';

// Cada aviso, contado para alguien que no sabe de webs. Lo que falte aquí no
// sale en el correo con jerga: se resume como «otros ajustes técnicos».
const PLAIN = {
  'La página pide no salir en buscadores (noindex)': 'Permitir que la página aparezca en Google. Ahora mismo pide expresamente no salir en los resultados.',
  robots: 'Dejar entrar a todos los buscadores y asistentes de IA. Hoy la web cierra el paso a alguno, y eso puede dejarla fuera de sus respuestas.',
  js: 'Mostrar el contenido desde el primer momento de carga. Una parte del texto tarda en aparecer y algunos asistentes de IA podrían no verla.',
  'js-meta': 'Hacer que el título y la descripción estén disponibles desde el primer momento de carga.',
  titulo: 'Mejorar el título con el que la página aparece en Google, para que se entienda de un vistazo.',
  descripcion: 'Escribir un buen resumen para Google, que explique qué ofrece la página e invite a entrar.',
  redes: 'Preparar cómo se ve la página al compartirla por WhatsApp o redes, con su imagen y su texto.',
  alt: 'Describir las imágenes, para que las entiendan los buscadores y las personas que no pueden verlas.',
  respaldo: 'Reforzar el contenido con datos y fuentes que den confianza a quien lo lee.',
  firma: 'Indicar quién firma el contenido y cuándo se actualizó.',
  'json-ld': 'Corregir unos datos internos que ayudan a los buscadores a entender la página.',
  'La página no usa HTTPS': 'Activar la conexión segura (el candado del navegador).',
  'Sin configuración para móvil': 'Adaptar la página para que se vea bien en el móvil.',
  'Falta un titular principal (H1)': 'Añadir un titular principal que deje claro de qué trata la página.',
};

export function emailDraft(r, site, { brand = '', client = '' } = {}) {
  const name = r.preview.title || r.preview.host;
  const plain = [...new Set(r.todo.map((c) => PLAIN[issueId(c.title)]).filter(Boolean))];
  const first = plain.slice(0, 3);
  const rest = r.todo.length - first.length;
  const good = r.answers.filter((a) => a.level === 'ok').map((a) => ({
    '¿Puede encontrarla Google?': 'no hay nada que impida que aparezca en Google',
    '¿Pueden leerla ChatGPT, Claude y Perplexity?': 'los asistentes de IA pueden leerla',
    '¿Se ve bien al compartirla?': 'se ve bien al compartirla en redes',
  })[a.q]).filter(Boolean);
  const list = new Intl.ListFormat('es');
  const broken = site?.broken || 0;
  return {
    subject: first.length ? `Revisión de tu web: ${first.length === 1 ? 'una mejora' : `${first.length} mejoras`} para empezar` : 'Revisión de tu web: buenas noticias',
    body: [
      `Hola${client ? ` ${client}` : ' [NOMBRE]'}:`,
      `He revisado la página «${name}» (${r.url}) para ver cómo la encuentran los buscadores y los asistentes de IA.`,
      ...(good.length ? [`Lo que ya funciona: ${list.format(good)}.`] : []),
      ...(first.length ? [`${first.length === 1 ? 'Esto es lo que mejoraría' : 'Esto es lo que mejoraría primero'}:`, first.map((t, i) => `${i + 1}. ${t}`).join('\n')]
        : ['En lo técnico no he encontrado nada urgente. El siguiente paso sería trabajar el contenido: comprobar que responde a las preguntas que hacen tus clientes antes de decidirse.']),
      ...(first.length && rest > 0 ? [`Hay ${rest === 1 ? 'otro ajuste menor que podemos ver' : `otros ${rest} ajustes que podemos ver`} después.`] : []),
      ...(broken ? [`Además, en el resto de la web he encontrado ${broken === 1 ? 'una página que no carga' : `${broken} páginas que no cargan`} y conviene arreglar.`] : []),
      '¿Te viene bien que lo comentemos esta semana y decidimos por dónde empezar?',
      `Un saludo,\n${brand || '[TU NOMBRE]'}`,
    ].join('\n\n'),
  };
}
