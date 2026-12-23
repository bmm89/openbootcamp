# Radiografía SEO + GEO

Creada por **Berta Mallenco**.

Extensión de Chrome que revisa el SEO de la página abierta y si los buscadores con IA (ChatGPT, Claude, Perplexity, Google) pueden leerla y citarla. Al abrirla responde tres preguntas (si Google puede encontrarla, si las IA pueden leerla y si se ve bien al compartirla) y dice por dónde empezar. No da una nota global: cada aviso indica si se apoya en documentación, en un estudio o en una convención del sector.

## Instalar

1. Descarga esta carpeta.
2. Abre `chrome://extensions` y activa el **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida** (o **Cargar extensión sin empaquetar**) y elige la carpeta `radiografia-seo-geo`.
4. Abre una web y pulsa el icono de la extensión. Se abre un panel a la derecha que sigue ahí aunque cambies de pestaña. Para mirar otra web, vuelve a pulsar el icono en ella.

## Auditoría completa

**Informe y PPT**, siempre visible arriba en el panel, abre una pantalla aparte. Lee la página a fondo (velocidad, accesibilidad, contacto, tecnología, medición y logo) y hasta 40 páginas de la web, y con eso prepara:

- **Informe extenso:** abre tu IA con las instrucciones y todos los datos. También se puede guardar en PDF el que ya hace la extensión.
- **Presentación:** descarga un PowerPoint editable, con logos, gráfico, plan de 90 días y guion en las notas. O pídele a tu IA una versión a medida.

Si añades lo que exporta **Search Console** (ZIP o CSV), incluye clics reales, la parte que llega de la IA de Google, las páginas con visitas que tienen problemas y las búsquedas con recorrido. El porcentaje de la IA solo compara los días que están en los dos informes.

La velocidad se mide en una sola visita desde tu ordenador: es orientativa.

## Qué más hace

- **Mejorar:** prepara encargos para tu propia IA con el texto real de la página: qué le falta, títulos, cómo hacerla más citable, comparación con un competidor, y plan de contenidos. Abre la IA y deja el encargo escrito; tú lo lees y pulsas Enviar. La primera vez, Chrome pide permiso para esa IA. El correo para el cliente sale redactado en el propio panel.
- **Código para arreglarlo:** muchos avisos incluyen un borrador para copiar, hecho con los datos de la página. Revísalo antes de publicarlo.
- **Sitio:** revisa hasta 25 páginas de la misma web, elegidas del sitemap o de los enlaces, de cuatro en cuatro y respetando `robots.txt`. Enseña cada página y si está bien o qué le pasa.
- **Citas:** escribe tu pregunta en ChatGPT, Perplexity, Claude, Gemini o Copilot, con tu propia sesión. Cuando responda, **Leer la respuesta** dice si te enlazan, en qué puesto y a quién más. Cuenta «2 de 5 veces» porque las fuentes cambian entre repeticiones ([Sielinski, 2026](https://arxiv.org/abs/2603.08924)).
- **Seguir esta página:** guarda cómo está hoy y enseña después qué se ha arreglado.
- **Informe breve de esta página**, en Resumen: abre un informe con tu logo, color y comentario para guardarlo como PDF.

## Versión para compartir

Es la misma extensión con `COMPARTIR = true` en `src/edicion.js`: solo **Resumen**, **Mejorar** (correo, qué le falta y títulos) y **Sitio**. No lleva citas, comparación, seguimiento ni informes.

## Comparar dos páginas

En la pestaña **Comparar**, guarda una página, abre la otra y vuelve a pulsar el icono. **Informe breve de esta página**, en Resumen, incluye la comparación.

## Privacidad

Solo actúa al pulsar el icono. Vuelve a pedir la página sin cookies y lee `robots.txt` y `llms.txt` de esa misma web; la vista previa carga su imagen para redes. No envía datos a su autora. Los encargos y las preguntas se escriben en la IA que elijas, solo cuando pulsas el botón. Si guardas una página para compararla, se queda en la memoria de Chrome y se borra al cerrarlo, igual que los informes. En tu navegador sí se conservan tu nombre, logo y color, las páginas que sigues, el contexto que escribas de cada negocio y las comprobaciones de citas que guardes (pregunta, webs citadas y si aparece tu marca, no la conversación). La extensión no ve tus contraseñas. Al revisar el sitio se piden más páginas de esa misma web.

## Qué no puede saber

- Si una IA cita la página en general: solo lo sabe de las respuestas que tú compruebes.
- Si un cortafuegos o CDN bloquea a los robots aunque `robots.txt` los permita.
- Si las citas y los datos son buenos. Los cuenta por su formato, así que el número es orientativo.

## Fuentes

- Aggarwal et al., [GEO: Generative Engine Optimization](https://arxiv.org/abs/2311.09735), KDD 2024. Mejoras de hasta un 40 % de visibilidad, variables según el tema.
- Vercel y MERJ, [The rise of the AI crawler](https://vercel.com/blog/the-rise-of-the-ai-crawler), 2024.
- Google: [guía para funciones de IA](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) y [fragmentos](https://developers.google.com/search/docs/appearance/snippet).
- Robots de [OpenAI](https://developers.openai.com/api/docs/bots) y [Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler).
- [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309): cómo se interpreta `robots.txt`.

El PowerPoint se crea con [PptxGenJS](https://github.com/gitbrent/PptxGenJS) 4.0.1, licencia MIT, incluida en `vendor/`.

## Desarrollo

`npm test` prueba las reglas. `npm run test:e2e` abre la extensión en Chromium (necesita Playwright).

Tipografía: [Figtree](https://github.com/erikdkennedy/figtree), licencia SIL OFL 1.1 (`fonts/LICENSE`).
