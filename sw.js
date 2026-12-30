/* Guarda la app en el aparato para que abra sin internet. herramientas/web.py pone aquí la lista de archivos.
   Los libros no pasan por aquí: están en IndexedDB (web.js). */
const GUARDADO = 'mi-biblioteca-096aeeaa2d0f';
const DICCIONARIO = 'mi-biblioteca-dic-1d7dfd84bbb1'; // aparte: pesa, y solo se vuelve a bajar si cambia
const ARCHIVOS = ["amigos.js", "app.js", "audiolibro.js", "borrar-datos.html", "cifrado.js", "correo.js", "diccionario.js", "envios.js", "estilos.css", "formatos.js", "galeria.js", "idiomas.js", "./", "libreras.js", "manifest.webmanifest", "page-flip.browser.js", "perfiles.js", "permiso.js", "privacidad.html", "privacidad.js", "registro.js", "terminos.html", "terminos.js", "web.css", "web.js", "formatos/LICENCIAS.txt", "formatos/archivos-obrero.js", "formatos/archivos.js", "formatos/conversor.js", "formatos/fflate.js", "formatos/lectores.js", "formatos/libarchive.wasm", "formatos/libro-c.ttf", "formatos/libro-n.ttf", "formatos/libro-nc.ttf", "formatos/libro.ttf", "formatos/maquina.ttf", "formatos/mobi.js", "formatos/papel.js", "formatos/pdf.js", "iconos/icono-180.png", "iconos/icono-192.png", "iconos/icono-512.png", "img/estante.jpg", "img/estante_claro.jpg", "img/grano.png", "img/guarda.jpg", "img/marmol.jpg", "img/marmol_estante.jpg", "img/mesa.jpg", "img/mesa_neutra.jpg", "img/mueble.jpg", "img/mueble_claro.jpg", "img/papel.png", "img/tela.jpg", "img/vetas.png", "pdfjs/pdf.min.mjs", "pdfjs/pdf.worker.min.mjs", "pdfjs/iccs/CGATS001Compat-v2-micro.icc", "pdfjs/standard_fonts/FoxitDingbats.pfb", "pdfjs/standard_fonts/FoxitFixed.pfb", "pdfjs/standard_fonts/FoxitFixedBold.pfb", "pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb", "pdfjs/standard_fonts/FoxitFixedItalic.pfb", "pdfjs/standard_fonts/FoxitSerif.pfb", "pdfjs/standard_fonts/FoxitSerifBold.pfb", "pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb", "pdfjs/standard_fonts/FoxitSerifItalic.pfb", "pdfjs/standard_fonts/FoxitSymbol.pfb", "pdfjs/standard_fonts/LiberationSans-Bold.ttf", "pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf", "pdfjs/standard_fonts/LiberationSans-Italic.ttf", "pdfjs/standard_fonts/LiberationSans-Regular.ttf", "pdfjs/wasm/jbig2.wasm", "pdfjs/wasm/jbig2_nowasm_fallback.js", "pdfjs/wasm/openjpeg.wasm", "pdfjs/wasm/openjpeg_nowasm_fallback.js", "pdfjs/wasm/qcms_bg.wasm", "sonidos/abrir.mp3", "sonidos/cerrar.mp3", "sonidos/hoja1.mp3", "sonidos/hoja2.mp3", "sonidos/hoja3.mp3", "sonidos/pegar.mp3", "sonidos/rafaga.mp3", "sonidos/tic.mp3"];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(GUARDADO).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const n of await caches.keys()) if (n.startsWith('mi-biblioteca-') && n !== GUARDADO && n !== DICCIONARIO) await caches.delete(n);
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => { if (e.data === 'activar') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/version.json')) return;
  e.respondWith((async () => {
    const dic = url.pathname.includes('/dic/');
    const c = await caches.open(dic ? DICCIONARIO : GUARDADO);
    // Abrir la app, con cualquier dirección, da la portada; privacidad.html y borrar-datos.html son páginas aparte.
    const portada = e.request.mode === 'navigate' && !/\/(?!index)[\w-]+\.html$/.test(url.pathname);
    const guardada = await c.match(portada ? './' : e.request, { ignoreSearch: true });
    if (guardada) return guardada;
    const r = await fetch(e.request);
    // Tablas de letras orientales de pdf.js: pesan, así que solo se guardan si un libro las usa. El diccionario, al abrir ese modo.
    if (r.ok && (dic || url.pathname.includes('/pdfjs/'))) c.put(e.request, r.clone());
    return r;
  })());
});
