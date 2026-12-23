# Radiografía SEO + GEO

Extensión de Chrome que revisa el SEO de la página abierta y si los buscadores con IA (ChatGPT, Claude, Perplexity, Google) pueden leerla y citarla. Al abrirla responde tres preguntas (si Google puede encontrarla, si las IA pueden leerla y si se ve bien al compartirla) y dice por dónde empezar. No da una nota global: cada aviso indica si se apoya en documentación, en un estudio o en una convención del sector.

## Instalar

1. Descarga esta carpeta.
2. Abre `chrome://extensions` y activa el **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida** (o **Cargar extensión sin empaquetar**) y elige la carpeta `radiografia-seo-geo`.
4. Abre una web y pulsa el icono de la extensión.

## Qué más hace

- **Código para arreglarlo:** muchos avisos incluyen un borrador para copiar, hecho con los datos de la página. Revísalo antes de publicarlo.
- **Sitio:** revisa hasta 25 páginas de la misma web, elegidas del sitemap o de los enlaces, de cuatro en cuatro y respetando `robots.txt`.
- **Crear informe:** abre un informe con tu logo, color y comentario para guardarlo como PDF.

## Comparar dos páginas

En la pestaña **Comparar**, guarda una página, abre la otra y vuelve a pulsar el icono. **Crear informe** incluye la comparación.

## Privacidad

Solo actúa al pulsar el icono. Vuelve a pedir la página sin cookies y lee `robots.txt` y `llms.txt` de esa misma web; la vista previa carga su imagen para redes. No envía datos a terceros. Si guardas una página para compararla, se queda en la memoria de Chrome y se borra al cerrarlo, igual que los informes. Tu nombre, logo y color sí se conservan en tu navegador. Al revisar el sitio se piden más páginas de esa misma web.

## Qué no puede saber

- Si una IA cita de verdad la página: eso exige consultar cada buscador.
- Si un cortafuegos o CDN bloquea a los robots aunque `robots.txt` los permita.
- Si las citas y los datos son buenos. Los cuenta por su formato, así que el número es orientativo.

## Fuentes

- Aggarwal et al., [GEO: Generative Engine Optimization](https://arxiv.org/abs/2311.09735), KDD 2024. Mejoras de hasta un 40 % de visibilidad, variables según el tema.
- Vercel y MERJ, [The rise of the AI crawler](https://vercel.com/blog/the-rise-of-the-ai-crawler), 2024.
- Google: [guía para funciones de IA](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) y [fragmentos](https://developers.google.com/search/docs/appearance/snippet).
- Robots de [OpenAI](https://developers.openai.com/api/docs/bots) y [Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler).
- [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309): cómo se interpreta `robots.txt`.

## Desarrollo

`npm test` prueba las reglas. `npm run test:e2e` abre la extensión en Chromium (necesita Playwright).

Tipografía: [Figtree](https://github.com/erikdkennedy/figtree), licencia SIL OFL 1.1 (`fonts/LICENSE`).
