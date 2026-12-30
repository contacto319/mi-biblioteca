/* ---------------------------------------------------------
   MI BIBLIOTECA EN IPHONE Y IPAD (versión web)
   La interfaz es la misma de Android (app/assets/www). Este archivo pone un «Android» de reemplazo
   con las mismas funciones que MainActivity.java, hechas con lo que tiene el navegador:
     - los libros se guardan en el aparato (IndexedDB), no se suben a ningún lado
     - las hojas las dibuja pdf.js
     - la voz del audiolibro es la del propio iPhone (speechSynthesis)
     - sw.js guarda la app para que funcione sin internet
   Se arma con herramientas/web.py, que pone aquí la versión.
   --------------------------------------------------------- */
(() => {
'use strict';
const CODIGO = 28, VERSION = '1.24';
const UA = navigator.userAgent;
const ES_APPLE = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1); // el iPad dice ser una Mac
const INSTALADA = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const aqui = r => new URL(r, document.baseURI).href;
const dormir = ms => new Promise(r => setTimeout(r, ms));
document.documentElement.classList.add('web');

/* ---------------------------------------------------------
   GUARDADO. Cada libro nuevo tiene su «lote»: el PDF en trozos y sus imágenes llevan esa clave.
   Al actualizar un libro se guarda un lote nuevo completo y solo entonces se borra el anterior.
   --------------------------------------------------------- */
const TROZO = 1 << 19; // medio mega
let bd = null;
function abrirBD() {
  if (!bd) {
    const esta = bd = new Promise((ok, mal) => {
      const p = indexedDB.open('mi-biblioteca', 1);
      p.onupgradeneeded = () => { for (const a of ['info', 'estados', 'trozos', 'imagenes']) p.result.createObjectStore(a); };
      p.onsuccess = () => {
        p.result.onversionchange = () => p.result.close();
        p.result.onclose = () => { if (bd === esta) bd = null; };
        ok(p.result);
      };
      p.onerror = () => mal(p.error);
    });
    esta.catch(() => { if (bd === esta) bd = null; });
  }
  return bd;
}
async function tx(almacenes, modo, hacer) {
  for (let intento = 0; ; intento++) {
    try {
      const d = await abrirBD();
      return await new Promise((ok, mal) => {
        const t = d.transaction(almacenes, modo);
        let r;
        t.oncomplete = () => ok(r ? r.result : undefined);
        t.onabort = t.onerror = () => mal(t.error || new Error('no se pudo guardar'));
        r = hacer(t);
      });
    } catch (e) {
      // A veces iOS corta la conexión cuando la app vuelve del fondo: se abre otra vez.
      if (intento || (e && e.name === 'QuotaExceededError')) throw e;
      bd = null;
    }
  }
}
const leer = (a, clave) => tx([a], 'readonly', t => t.objectStore(a).get(clave));
const claves = (a, rango) => tx([a], 'readonly', t => t.objectStore(a).getAllKeys(rango));
const rangoTrozos = lote => IDBKeyRange.bound([lote], [lote, []]);
const rangoImagenes = lote => IDBKeyRange.bound(lote + '/', lote + '0'); // «0» es la letra que sigue a «/»
function borrarLote(t, lote) {
  t.objectStore('trozos').delete(rangoTrozos(lote));
  t.objectStore('imagenes').delete(rangoImagenes(lote));
}

const infos = new Map(); // id → info del libro

async function libros() {
  const lista = await tx(['info'], 'readonly', t => t.objectStore('info').getAll());
  const ids = await claves('estados');
  const estados = await tx(['estados'], 'readonly', t => t.objectStore('estados').getAll());
  const porId = new Map(ids.map((k, i) => [k, estados[i]]));
  infos.clear();
  for (const i of lista) infos.set(i.id, i);
  prepararMinis();
  return JSON.stringify(lista.map(i => {
    let estado;
    try { estado = JSON.parse(porId.get(i.id)); } catch (e) { /* sin estado */ }
    return estado ? Object.assign({ estado }, i) : i;
  }));
}
function guardarEstado(id, json) {
  if (!infos.has(id)) return;
  tx(['estados'], 'readwrite', t => { t.objectStore('estados').put(json, id); }).catch(e => console.warn('estado', e));
}
async function eliminarLibro(id) {
  const info = infos.get(id);
  infos.delete(id);
  olvidar(id);
  await tx(['info', 'estados', 'trozos', 'imagenes'], 'readwrite', t => {
    t.objectStore('info').delete(id);
    t.objectStore('estados').delete(id);
    if (info) borrarLote(t, info.lote);
  });
}
/* Restos de un libro que se quedó a medias (por ejemplo, si se cerró la app mientras se guardaba). */
async function limpiarRestos() {
  const vivos = new Set([...infos.values()].map(i => i.lote));
  const lotes = new Set((await claves('trozos')).map(k => k[0]));
  for (const lote of lotes) {
    const fecha = parseInt(lote.split('-')[0], 36);
    if (!vivos.has(lote) && Date.now() - fecha > 864e5) await tx(['trozos', 'imagenes'], 'readwrite', t => { borrarLote(t, lote); });
  }
}

/* Bytes a..b del PDF guardado. Se recuerdan los últimos trozos porque pdf.js pide muchos pedacitos seguidos. */
const ultimosTrozos = new Map();
async function trozo(lote, i) {
  const k = lote + ':' + i;
  let t = ultimosTrozos.get(k);
  if (!t) {
    t = await leer('trozos', [lote, i]);
    if (!t) throw new Error('Falta un pedazo del libro');
    ultimosTrozos.set(k, t);
    if (ultimosTrozos.size > 4) ultimosTrozos.delete(ultimosTrozos.keys().next().value);
  }
  return t;
}
async function leerPdf(info, a, b) {
  const out = new Uint8Array(b - a);
  for (let i = Math.floor(a / TROZO); i * TROZO < b; i++) {
    const t = await trozo(info.lote, i), ini = i * TROZO;
    const desde = Math.max(a, ini), hasta = Math.min(b, ini + t.byteLength);
    out.set(new Uint8Array(t, desde - ini, hasta - desde), desde - a);
  }
  return out.buffer;
}

/* ---------------------------------------------------------
   PDF
   --------------------------------------------------------- */
let lib = null, obrero = null;
function pdfjs() {
  if (!lib) {
    lib = import(aqui('pdfjs/pdf.min.mjs')).then(m => {
      m.GlobalWorkerOptions.workerSrc = aqui('pdfjs/pdf.worker.min.mjs');
      return m;
    });
    lib.catch(() => { lib = null; });
  }
  return lib;
}
/* Abre un PDF leyendo solo los pedazos que hacen falta: así un libro grande no llena la memoria. */
function abrirPdf(m, largo, dar) {
  if (!obrero || obrero.destroyed) obrero = new m.PDFWorker({ verbosity: 0 });
  const transporte = new m.PDFDataRangeTransport(largo, null);
  const tarea = m.getDocument({
    range: transporte, length: largo, rangeChunkSize: 1 << 17, disableAutoFetch: true, disableStream: true,
    worker: obrero, verbosity: 0, wasmUrl: aqui('pdfjs/wasm/'), iccUrl: aqui('pdfjs/iccs/'),
    cMapUrl: aqui('pdfjs/cmaps/'), cMapPacked: true, standardFontDataUrl: aqui('pdfjs/standard_fonts/'),
  });
  transporte.requestDataRange = async (ini, fin) => {
    try {
      for (let a = ini; a < fin; a += 1 << 22) {
        const b = Math.min(fin, a + (1 << 22));
        transporte.onDataRange(a, new Uint8Array(await dar(a, b)));
      }
    } catch (e) {
      console.warn('pdf', e);
      tarea.destroy().catch(() => {});
    }
  };
  return tarea;
}

let abierto = null; // solo un PDF abierto a la vez
function cerrarDocumento() {
  const a = abierto;
  abierto = null;
  if (a && a.tarea) a.tarea.destroy().catch(() => {});
}
function documento(id) {
  if (abierto && abierto.id === id) return abierto.promesa;
  cerrarDocumento();
  const este = abierto = { id };
  este.promesa = (async () => {
    const info = infos.get(id), m = await pdfjs();
    if (!info || abierto !== este) throw new Error('Se cambió de libro');
    este.tarea = abrirPdf(m, info.tamano, (a, b) => leerPdf(info, a, b));
    return este.tarea.promise;
  })();
  este.promesa.catch(() => { if (abierto === este) abierto = null; });
  return este.promesa;
}

/* ---------------------------------------------------------
   DIBUJAR LAS HOJAS. Una a la vez y primero la que se está mirando.
   --------------------------------------------------------- */
const ANCHO_MINI = 200, ANCHO_PORTADA = 520;

/* Imágenes ya hechas; al llenarse se sueltan las que llevan más tiempo sin usarse. */
class Memoria {
  constructor(max) { this.max = max; this.m = new Map(); }
  get(k) {
    const u = this.m.get(k);
    if (u) { this.m.delete(k); this.m.set(k, u); }
    return u;
  }
  set(k, u) {
    this.m.set(k, u);
    while (this.m.size > this.max) { const [v, w] = this.m.entries().next().value; this.m.delete(v); URL.revokeObjectURL(w); }
  }
  olvidar(id) {
    for (const [k, u] of this.m) if (k.startsWith(`/libro/${encodeURIComponent(id)}/`)) { this.m.delete(k); URL.revokeObjectURL(u); }
  }
}
const hojas = new Memoria(24), minis = new Memoria(1500);
const memoria = url => (url.includes('/pagina/') ? hojas : minis);

/* Las direcciones son las mismas que en Android: /libro/<id>/pagina/<n>?w=<ancho>&v=<versión> */
function entender(url) {
  const m = /^\/libro\/([^/]+)\/(pagina|miniatura|portada)(?:\/(\d+))?(?:\?(.*))?$/.exec(url);
  const tipo = m[2], w = Number(new URLSearchParams(m[4]).get('w')) || 900;
  return {
    url, tipo, id: decodeURIComponent(m[1]), n: Number(m[3] || 0),
    ancho: tipo === 'pagina' ? Math.max(120, Math.min(2400, w)) : tipo === 'portada' ? ANCHO_PORTADA : ANCHO_MINI,
  };
}
const claveImagen = (info, p) => `${info.lote}/${p.tipo === 'portada' ? 'portada' : 'm' + p.n}`;

const cola = new Map(); // dirección → pedido
let dibujando = false, turno = 0;

/* Devuelve la dirección de la imagen si ya está hecha, o una promesa si hay que esperarla.
   «vivo» dice si todavía hace falta cuando le toca el turno (ya no, si se pasó la hoja). */
function pedir(url, vivo, urgente) {
  const hecha = memoria(url).get(url);
  if (hecha) return hecha;
  let p = cola.get(url);
  if (!p) {
    p = entender(url);
    p.vivos = [];
    p.promesa = new Promise(r => { p.listo = r; });
    cola.set(url, p);
    if (p.tipo === 'pagina') p.falta = true;
    else buscarGuardada(p);
  }
  p.vivos.push(vivo);
  if (urgente) p.urgente = ++turno;
  if (p.falta) mover();
  return p.promesa;
}
function terminar(p, blob) {
  let u = null;
  if (blob) { u = URL.createObjectURL(blob); memoria(p.url).set(p.url, u); }
  cola.delete(p.url);
  p.listo(u);
}
async function buscarGuardada(p) {
  const info = infos.get(p.id);
  let datos = null;
  try { if (info) datos = await leer('imagenes', claveImagen(info, p)); } catch (e) { /* se dibuja */ }
  if (datos) { terminar(p, new Blob([datos], { type: 'image/jpeg' })); return; }
  p.falta = true;
  mover();
}
const actual = () => (typeof Lector !== 'undefined' && Lector.l ? Lector.paginaActual() - 1 : 0);
const volteando = () => {
  try { return Lector.saltando || (Lector.pf && Lector.pf.getState() !== 'read'); } catch (e) { return false; }
};
function costo(p) {
  if (p.tipo === 'portada') return 0;
  if (p.urgente) return 1 - p.urgente * 1e-6; // lo último que se pidió, primero
  const d = Math.abs(p.n - actual());
  return p.tipo === 'pagina' ? (p.ancho > 1600 ? 0.5 : 1 + d) : 9 + d;
}
function siguiente() {
  let mejor = null, menor = Infinity;
  for (const p of [...cola.values()]) {
    if (!p.falta) continue;
    if (!p.vivos.some(v => v())) { terminar(p, null); continue; }
    p.costo = costo(p);
    if (p.costo < menor) { menor = p.costo; mejor = p; }
  }
  return mejor;
}
/* Mientras una hoja se está pasando no se dibujan las lejanas, para que el movimiento sea suave. */
async function dejarPasarHoja() { for (let i = 0; i < 40 && volteando(); i++) await dormir(80); }

async function mover() {
  if (dibujando) return;
  dibujando = true;
  try {
    for (let p = siguiente(); p; p = siguiente()) {
      if (p.costo >= 3 && volteando()) { await dejarPasarHoja(); p = siguiente(); if (!p) break; }
      try {
        const info = infos.get(p.id), doc = await documento(p.id);
        const blob = await pintar(doc, p.n, p.ancho, p.tipo === 'miniatura' ? 0.8 : 0.88, p.costo >= 3, info && p.tipo === 'pagina' ? info : null,
          () => p.vivos.some(v => v()));
        terminar(p, blob);
        if (info && p.tipo !== 'pagina') guardarImagen(info, p, blob);
      } catch (e) {
        if (!e || e.name !== 'RenderingCancelledException') console.warn('hoja', p.n + 1, e);
        terminar(p, null);
      }
    }
  } finally {
    dibujando = false;
  }
  prepararMinis();
}
async function guardarImagen(info, p, blob) {
  try {
    const datos = await blob.arrayBuffer();
    if (infos.get(info.id) !== info) return; // se quitó o se actualizó mientras tanto
    await tx(['imagenes'], 'readwrite', t => { t.objectStore('imagenes').put(datos, claveImagen(info, p)); });
    if (p.tipo === 'miniatura' && hechas.has(info.lote)) hechas.get(info.lote).add(p.n);
  } catch (e) { console.warn('imagen', e); }
}

const lienzo = document.createElement('canvas'), chico = document.createElement('canvas');
const aJpg = (c, calidad) => new Promise((ok, mal) => c.toBlob(b => (b ? ok(b) : mal(new Error('sin memoria para la hoja'))), 'image/jpeg', calidad));
let pintadas = 0;
/* conCalma: se detiene mientras se pasa una hoja. miniPara: libro al que le falta la miniatura. sigue: si todavía hace falta. */
async function pintar(doc, n, ancho, calidad, conCalma, miniPara, sigue) {
  const pg = await doc.getPage(n + 1);
  try {
    const v = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: ancho / v.width });
    lienzo.width = ancho;
    lienzo.height = Math.max(1, Math.round(vp.height));
    const tarea = pg.render({ canvas: lienzo, viewport: vp, background: '#ffffff' });
    tarea.onContinue = seguir => {
      if (sigue && !sigue()) tarea.cancel();
      else if (conCalma && volteando()) dejarPasarHoja().then(seguir);
      else seguir();
    };
    await tarea.promise;
    const blob = await aJpg(lienzo, calidad);
    if (miniPara) await aprovecharMini(miniPara, n);
    return blob;
  } finally {
    lienzo.width = lienzo.height = 0; // el iPhone tiene poca memoria para dibujos: se suelta enseguida
    pg.cleanup();
    if (++pintadas % 25 === 0) { try { await doc.cleanup(); } catch (e) { /* está ocupado */ } }
  }
}
/* De la hoja grande recién dibujada sale también su miniatura, sin dibujarla otra vez. */
async function aprovecharMini(info, n) {
  const lista = await minisHechas(info);
  if (lista.has(n)) return;
  const alto = Math.round(ANCHO_MINI * lienzo.height / lienzo.width), c = chico.getContext('2d');
  // Se reduce en dos pasos para que las letras no salgan dentadas.
  chico.width = ANCHO_MINI * 2; chico.height = alto * 2;
  c.imageSmoothingQuality = 'high';
  c.drawImage(lienzo, 0, 0, chico.width, chico.height);
  const fino = document.createElement('canvas');
  fino.width = ANCHO_MINI; fino.height = alto;
  const f = fino.getContext('2d');
  f.imageSmoothingQuality = 'high';
  f.drawImage(chico, 0, 0, ANCHO_MINI, alto);
  chico.width = chico.height = 0;
  const blob = await aJpg(fino, 0.8);
  fino.width = fino.height = 0;
  const p = { tipo: 'miniatura', n };
  for (const q of cola.values()) if (q.id === info.id && q.tipo === 'miniatura' && q.n === n && q.falta) { terminar(q, blob); break; }
  await guardarImagen(info, p, blob);
}

/* Miniaturas de todo el libro, en los ratos libres, para que ojear sea instantáneo. */
const hechas = new Map(); // lote → páginas que ya tienen miniatura
async function minisHechas(info) {
  if (!hechas.has(info.lote)) {
    const ks = await claves('imagenes', rangoImagenes(info.lote));
    if (!hechas.has(info.lote)) hechas.set(info.lote, new Set(ks.map(k => k.split('/')[1]).filter(k => /^m\d+$/.test(k)).map(k => Number(k.slice(1)))));
  }
  return hechas.get(info.lote);
}
let preparando = false;
async function prepararMinis() {
  if (preparando) return;
  preparando = true;
  try {
    const fallidas = new Set();
    for (;;) {
      await dormir(document.hidden ? 3000 : 50);
      if (document.hidden) continue;
      if (dibujando || cola.size || importando) return; // al terminar la cola se vuelve a llamar
      const lista = typeof Lector !== 'undefined' && Lector.l ? [infos.get(Lector.l.id)].filter(Boolean) : [...infos.values()];
      let info = null, n = -1;
      for (const i of lista) {
        const ya = await minisHechas(i), centro = lista.length === 1 ? actual() : 0;
        for (let k = 0, mejor = Infinity; k < i.paginas; k++) {
          const d = Math.abs(k - centro);
          if (d < mejor && !ya.has(k) && !fallidas.has(i.lote + k)) { mejor = d; n = k; info = i; }
        }
        if (info) break;
      }
      if (!info) return;
      if (dibujando || cola.size) return;
      dibujando = true; // ocupa el turno: el lienzo es uno solo
      try {
        const blob = await pintar(await documento(info.id), n, ANCHO_MINI, 0.8, true, null);
        await guardarImagen(info, { tipo: 'miniatura', n }, blob);
      } catch (e) {
        fallidas.add(info.lote + n);
      } finally {
        dibujando = false;
      }
      if (cola.size) { mover(); return; }
    }
  } finally {
    preparando = false;
  }
}
function olvidar(id) {
  hojas.olvidar(id);
  minis.olvidar(id);
  if (abierto && abierto.id === id) cerrarDocumento();
}

/* --- ponerlas en la página (lo usa Puente en app.js) --- */
const vigia = 'IntersectionObserver' in window ? new IntersectionObserver(vistas => {
  for (const v of vistas) if (v.isIntersecting) { vigia.unobserve(v.target); poner(v.target, v.target._espera); }
}, { rootMargin: '250px' }) : null;

function ponerImagen(img, url) {
  if (vigia && img.getAttribute('loading') === 'lazy') { img._espera = url; vigia.observe(img); return; }
  poner(img, url);
}
function poner(img, url) {
  if (img._pag === url) return;
  img._pag = url;
  const enPagina = img.isConnected, mini = url.includes('/miniatura/'), hora = Date.now();
  // Las miniaturas sueltas son las de las hojas que pasan volando en un salto: si no llegan enseguida, ya no sirven.
  const vivo = () => img._pag === url && (enPagina ? img.isConnected : !mini || Date.now() - hora < 700);
  const r = pedir(url, vivo, mini && enPagina);
  if (typeof r === 'string') { img.src = r; return; }
  r.then(u => {
    if (img._pag !== url) return;
    if (u) { img.src = u; return; }
    img._pag = '';
    if (img.onerror) img.onerror();
  });
}
function quitarImagen(img) { img._pag = ''; img.removeAttribute('src'); }
function ponerFondo(el, url) {
  const listo = u => { if (u) el.style.backgroundImage = `url("${u}")`; };
  const enPagina = el.isConnected;
  const r = pedir(url, () => el.isConnected || !enPagina);
  if (typeof r === 'string') listo(r); else r.then(listo);
}

/* ---------------------------------------------------------
   AGREGAR UN LIBRO
   --------------------------------------------------------- */
const entrada = document.createElement('input');
entrada.type = 'file';
// Sin filtro: el iPhone no conoce los .mobi, .azw3 o .fb2 y los mostraría apagados.
entrada.hidden = true;
document.body.appendChild(entrada);
entrada.onchange = () => {
  const f = entrada.files[0];
  entrada.value = '';
  if (f) importar(f);
};

/* Un cuento de la galería: se descarga entero (pesan de 0.2 a 2 MB) y sigue el mismo camino que un archivo. */
async function agregarDeInternet(url) {
  if (importando || !url.startsWith(aqui('galeria/'))) return;
  window.alImportar({ estado: 'copiando', pct: 0, texto: 'Descargando el cuento…' });
  const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), 60000);
  let f;
  try {
    const r = await fetch(url, { signal: corte.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    f = new File([await r.blob()], url.split('/').pop(), { type: 'application/pdf' });
  } catch (e) {
    console.warn('galería', e);
    window.alImportar({ estado: 'error', mensaje: 'no se pudo descargar; revisa el internet' });
    return;
  } finally { clearTimeout(reloj); }
  await importar(f);
}

/* Las partes de un libro grande que está mandando un amigo, en lo que llegan todas. */
const conPartes = (modo, hacer) => new Promise((ok, mal) => {
  const p = indexedDB.open('partes', 1);
  p.onupgradeneeded = () => p.result.createObjectStore('partes');
  p.onerror = () => mal(p.error);
  p.onsuccess = () => {
    const t = p.result.transaction('partes', modo), r = hacer(t.objectStore('partes'));
    t.oncomplete = () => { p.result.close(); ok(r.result); };
    t.onabort = t.onerror = () => { p.result.close(); mal(t.error || new Error('no se pudo guardar')); };
  };
});
const guardarParte = (lid, i, trozos) => conPartes('readwrite', s => s.put(trozos, [lid, i]));
const leerParte = (lid, i) => conPartes('readonly', s => s.get([lid, i]));
const quedarPartes = lids => conPartes('readwrite', s => {
  const r = s.getAllKeys();
  r.onsuccess = () => r.result.forEach(k => { if (!lids.includes(k[0])) s.delete(k); });
  return r;
});
/* Para mandárselo a un amigo: cuánto pesa y sus bytes, por pedazos. */
const tamanoLibro = id => infos.get(id).tamano;
const leerLibro = async (id, a, b) => new Uint8Array(await leerPdf(infos.get(id), a, b));
/* La invitación a un amigo. Sin menú de compartir (una computadora), se copia. */
function compartirTexto(text) {
  if (navigator.share) navigator.share({ text }).catch(e => { if (e.name !== 'AbortError') Amigos.copiar(text); });
  else Amigos.copiar(text);
}

/* La invitación, directo en WhatsApp. En el iPad, que muchas veces no lo tiene, sale el menú de compartir. */
function mandarWhatsApp(text) {
  const t = encodeURIComponent(text);
  if (/iPhone|iPod/.test(UA)) location.href = 'whatsapp://send?text=' + t;
  else if (ES_APPLE) compartirTexto(text);
  else window.open('https://wa.me/?text=' + t, '_blank', 'noopener');
}

/* La copia que mandó un amigo: si ya hay un libro con ese nombre, quedan los dos. */
async function recibirLibro(f) {
  while (importando) await dormir(200);
  await importar(f, true);
}

let importando = false;
async function importar(f, nuevo) {
  if (importando) return;
  importando = true;
  let origen = 'pdf';
  const avisoDe = (pct, texto) => window.alImportar({ estado: 'copiando', pct, texto });
  let tarea = null, lote = null, guardado = false;
  try {
    avisoDe(0, 'Guardando el libro…');
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // que el aparato no lo borre
    if (!nuevo) { const hecho = await Formatos.deArchivo(f); if (hecho) { f = hecho; origen = 'convertido'; } } // EPUB, Kindle, Word…
    const m = await pdfjs();
    // ¿Es un PDF que se puede leer?
    let doc, tam;
    try {
      tarea = abrirPdf(m, f.size, (a, b) => f.slice(a, b).arrayBuffer());
      doc = await tarea.promise;
      tam = (await doc.getPage(1)).getViewport({ scale: 1 });
    } catch (e) {
      throw new Error(e && e.name === 'PasswordException' ? 'ese PDF tiene contraseña' : 'ese archivo no es un PDF que se pueda leer');
    }
    if (doc.numPages < 1) throw new Error('el PDF no tiene páginas');
    let titulo = '', autor = '';
    try {
      const d = (await doc.getMetadata()).info || {};
      titulo = limpio(d.Title); autor = limpio(d.Author);
    } catch (e) { /* se usa el nombre del archivo */ }
    const completo = titulo || tituloDesdeNombre(f.name), partes = partirTitulo(completo), base = crearId(completo);
    let id = base;
    // Un EPUB no reemplaza al PDF que se llama igual: quedan los dos.
    for (let n = 2, hay; (hay = await leer('info', id)) && (nuevo === true || (hay.origen || 'pdf') !== origen); n++) id = base + '-' + n;

    lote = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    for (let i = 0; i * TROZO < f.size; i++) {
      const datos = await f.slice(i * TROZO, (i + 1) * TROZO).arrayBuffer();
      await tx(['trozos'], 'readwrite', t => { t.objectStore('trozos').put(datos, [lote, i]); });
      avisoDe(Math.round(Math.min(f.size, (i + 1) * TROZO) / f.size * 90), 'Guardando el libro…');
    }
    avisoDe(94, 'Preparando las páginas…');
    while (dibujando) await dormir(60); // el lienzo es uno solo
    dibujando = true;
    let portada = null;
    try { portada = await (await pintar(doc, 0, ANCHO_PORTADA, 0.88, false, null)).arrayBuffer(); } catch (e) { console.warn('portada', e); } finally { dibujando = false; }

    const viejo = await leer('info', id), ahora = Date.now();
    const info = {
      id, lote, titulo: partes[0], subtitulo: partes[1], autor, paginas: doc.numPages, ancho: tam.width, alto: tam.height,
      tamano: f.size, archivo: f.name, origen, agregado: (viejo && viejo.agregado) || ahora, actualizado: ahora,
    };
    await tx(['info', 'trozos', 'imagenes'], 'readwrite', t => {
      t.objectStore('info').put(info, id);
      if (portada) t.objectStore('imagenes').put(portada, lote + '/portada');
      if (viejo) borrarLote(t, viejo.lote);
    });
    guardado = true;
    olvidar(id);
    window.alImportar({ estado: 'listo', id, actualizado: !!viejo });
  } catch (e) {
    console.warn('importar', e);
    if (lote && !guardado) tx(['trozos', 'imagenes'], 'readwrite', t => { borrarLote(t, lote); }).catch(() => {});
    window.alImportar({ estado: 'error', mensaje: e && e.name === 'QuotaExceededError' ? 'no hay espacio suficiente para guardarlo' : (e && e.message) || 'error al copiar' });
  } finally {
    importando = false;
    if (tarea) tarea.destroy().catch(() => {});
    if (cola.size) mover();
  }
}
/* Las mismas reglas de Biblioteca.java e InfoPdf.java, para que el libro se llame igual en los dos lados. */
function limpio(s) {
  const r = String(s || '').trim();
  return r === '(unspecified)' || /^(untitled|anonymous)$/i.test(r) ? '' : r;
}
function tituloDesdeNombre(nombre) {
  const t = nombre.replace(/\.pdf$/i, '').replace(/[\s_-]*(\(\d+\)|v(ersi[oó]n)?[\s_-]*\d+([._]\d+)*)[\s_-]*$/i, '')
    .replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return t || 'Libro';
}
function partirTitulo(t) {
  for (const sep of [' - ', ' — ', ' – ', ': ']) {
    const i = t.indexOf(sep);
    if (i > 3) return [t.slice(0, i).trim(), t.slice(i + sep.length).trim()];
  }
  return [t, ''];
}
function crearId(texto) {
  const s = texto.toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''), t = s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (s.replace(/[^\p{L}]|[a-z]/gu, '').length > s.replace(/[^a-z]/g, '').length) { // ruso, árabe, chino… sin esto todos se llamarían igual
    let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
    return 'libro-' + (h >>> 0).toString(16);
  }
  return t.slice(0, 60).replace(/-+$/, '') || 'libro';
}

/* ---------------------------------------------------------
   LA VOZ DEL AUDIOLIBRO (mismos avisos que Voz.java)
   --------------------------------------------------------- */
const SS = window.speechSynthesis || null;
let frase = null, fallos = 0; // la frase que se está diciendo
const avisarVoz = e => { if (window.alVoz) window.alVoz(e); };
// Voces de broma del iPhone, que no sirven para leer un libro.
const BROMAS = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Ralph)\b/i;
const region = v => (v.lang.split(/[-_]/)[1] || '').toUpperCase();
function puntos(v) {
  let p = v.localService ? 1 : 0;
  if (/premium|enhanced|mejorada|natural|neural/i.test(v.name + v.voiceURI)) p += 6;
  if (v.lang.replace('_', '-') === navigator.language) p += 3;
  if (['MX', 'US', 'CO', '419'].includes(region(v))) p += 2;
  return p;
}
function vocesDe(lengua) {
  const v = SS ? SS.getVoices().filter(x => x.lang.toLowerCase().startsWith(lengua)) : [];
  const buenas = v.filter(x => !BROMAS.test(x.name));
  return (buenas.length ? buenas : v).sort((a, b) => puntos(b) - puntos(a));
}
function vozPara(lengua) {
  const vs = vocesDe(lengua), elegida = localStorage.getItem('voz-' + lengua);
  return vs.find(v => v.voiceURI === elegida) || vs[0] || null;
}
async function vozIniciar() {
  if (!SS) { await dormir(0); avisarVoz({ e: 'sin-voz' }); return; }
  for (let i = 0; i < 25 && !SS.getVoices().length; i++) await dormir(100); // la lista de voces tarda en llegar
  avisarVoz({ e: 'lista' });
}
let volumenVoz = 1;
function vozVolumen(v) { volumenVoz = limitar(v, 0, 1); }
function decir(texto, lengua, rapidez) {
  const u = new SpeechSynthesisUtterance(texto), voz = vozPara(lengua);
  if (voz) u.voice = voz;
  u.lang = voz ? voz.lang.replace('_', '-') : lengua === 'en' ? 'en-US' : 'es-MX';
  u.volume = volumenVoz;
  u.rate = ES_APPLE && rapidez > 1 ? 1 + (rapidez - 1) * 0.55 : rapidez; // en iPhone el «rápido» corre mucho más
  return u;
}
/* 1 = leyendo; -2 = no hay voces de ese idioma; 0 = el aparato no tiene voz. */
function vozHablar(id, texto, idioma, rapidez) {
  if (!SS) return 0;
  if (SS.getVoices().length && !vocesDe(idioma).length) return -2;
  const u = decir(texto, idioma, rapidez);
  let empezo = false;
  const detener = () => { if (frase !== u) return; frase = null; SS.cancel(); avisarVoz({ e: 'pausa-app' }); };
  u.onstart = () => { empezo = true; fallos = 0; if (frase === u) avisarVoz({ e: 'empieza', id }); };
  u.onboundary = ev => {
    if (frase !== u || (ev.name && ev.name !== 'word')) return;
    const a = ev.charIndex, resto = /^\S+/.exec(texto.slice(a));
    avisarVoz({ e: 'palabra', id, a, b: a + (ev.charLength || (resto ? resto[0].length : 1)) });
  };
  u.onend = () => { if (frase !== u) return; frase = null; avisarVoz({ e: 'termina', id }); };
  u.onerror = ev => {
    if (frase !== u) return; // se paró a propósito
    if (ev.error === 'not-allowed' || ++fallos >= 3) { fallos = 0; detener(); return; }
    frase = null;
    avisarVoz({ e: 'error', id });
  };
  const antes = SS.speaking || SS.pending;
  frase = u;
  setTimeout(() => {
    if (frase !== u) return;
    SS.speak(u);
    setTimeout(() => { if (!empezo && !SS.speaking) detener(); }, 6000);
  }, antes ? 90 : 0); // si se acaba de cortar otra frase, el iPhone necesita un respiro
  return 1;
}
function vozParar() { frase = null; if (SS) SS.cancel(); }
/* El iPhone solo deja hablar si la primera vez se pidió con un toque: se aprovecha el del botón 🎧. */
let vozDesbloqueada = false;
document.addEventListener('click', e => {
  if (vozDesbloqueada || !SS || !e.target.closest('#btnVoz, #btnDic, .volumen-lector')) return;
  vozDesbloqueada = true;
  const u = new SpeechSynthesisUtterance('.');
  u.volume = 0; u.rate = 2;
  SS.speak(u);
}, true);
/* Elegir la voz: una lista con las que tiene el aparato. */
async function vozAjustes(lengua) {
  lengua = lengua || IDIOMA;
  for (let i = 0; SS && i < 10 && !SS.getVoices().length; i++) await dormir(100);
  const voces = vocesDe(lengua), idioma = T(lengua === 'en' ? 'inglés' : 'español');
  if (!voces.length) {
    Dialogo.preguntar(T('Elige la voz'), T('Este aparato no tiene voces en {idioma}. En un iPhone se descargan en <b>Ajustes → Accesibilidad → Contenido leído → Voces</b>.', { idioma }),
      [{ texto: T('Cerrar'), valor: true }]);
    return;
  }
  let paises = null;
  try { paises = new Intl.DisplayNames([IDIOMA], { type: 'region' }); } catch (e) { /* sin nombres de países */ }
  const pais = v => { try { return paises.of(region(v)) || ''; } catch (e) { return region(v); } };
  const elegida = vozPara(lengua);
  Dialogo.abrir(`<h3>${T('Elige la voz')}</h3><p>${T('Toca una para escucharla.')}</p>
    <div class="voces">${voces.map((v, i) => `<button data-voz="${i}" class="${v === elegida ? 'elegido' : ''}"><b>${esc(v.name.replace(/\s*\(.*$/, ''))}</b><small>${esc(pais(v))}</small></button>`).join('')}</div>
    <div class="botones"><button class="btn-grande" data-listo>${T('Listo')}</button></div>`, d => {
    $$('[data-voz]', d).forEach(b => {
      b.onclick = () => {
        localStorage.setItem('voz-' + lengua, voces[+b.dataset.voz].voiceURI);
        $$('[data-voz]', d).forEach(x => x.classList.toggle('elegido', x === b));
        vozParar();
        const u = frase = decir((lengua === 'en' ? EN['Esta es la voz que leerá tus libros.'] : 'Esta es la voz que leerá tus libros.'), lengua, 1);
        SS.speak(u);
      };
    });
    $('[data-listo]', d).onclick = () => { vozParar(); Dialogo.cerrar(); };
  });
}

/* ---------------------------------------------------------
   PANTALLA: que no se apague, y la zona de la cámara y de la rayita de abajo
   --------------------------------------------------------- */
let quiereEncendida = false, candado = null;
async function encender() {
  try {
    if (quiereEncendida && !candado && !document.hidden && navigator.wakeLock) {
      candado = await navigator.wakeLock.request('screen');
      candado.addEventListener('release', () => { candado = null; });
      if (!quiereEncendida) candado.release();
    }
  } catch (e) { candado = null; }
}
function pantallaEncendida(si) {
  quiereEncendida = si;
  if (si) encender(); else if (candado) candado.release().catch(() => {});
}
const sonda = document.createElement('div');
sonda.id = 'sondaBordes';
document.body.appendChild(sonda);
/* La app puesta en la pantalla de inicio ocupa también la franja de la hora y la batería, y ahí el iPhone se queda con los toques.
   A veces avisa tarde (o no avisa) cuánto mide esa franja: mientras tanto se deja un espacio que alcanza en todos los modelos. */
function franjaSegura() {
  if (navigator.standalone !== true) return 0; // en Safari la página empieza debajo de la franja
  const iphone = /iPhone|iPod/.test(UA);
  if (iphone && window.innerWidth > window.innerHeight) return 0; // acostado, el iPhone la esconde
  if (!iphone) return 32;
  const alto = Math.max(screen.width, screen.height);
  return alto < 812 ? 20 : alto <= 812 ? 50 : [844, 896, 926].includes(alto) ? 48 : 62; // botón redondo · 11 Pro y mini · 11 a 14 · los de isla
}
function bordes() {
  const c = getComputedStyle(sonda), n = k => parseFloat(c[k]) || 0;
  return { l: n('paddingLeft'), t: n('paddingTop') || franjaSegura(), r: n('paddingRight'), b: n('paddingBottom') };
}
function recorte() { return JSON.stringify(bordes()); }
// Este archivo se carga antes que app.js: aquí se leen los bordes nuevos y después app.js acomoda el libro.
window.addEventListener('resize', () => { if (typeof Pantalla !== 'undefined') Pantalla.leerRecorte(); });
/* Si los bordes cambian sin que cambie la pantalla (el aviso tardío del iPhone), se vuelve a acomodar todo. */
function revisarBordes() {
  if (typeof Pantalla === 'undefined') return;
  const b = bordes(), s = Pantalla.recorte;
  if (['l', 't', 'r', 'b'].some(k => Math.abs(b[k] - s[k]) > 0.5)) window.dispatchEvent(new Event('resize'));
}
/* Al cerrar el teclado, el iPhone puede dejar la página corrida hacia arriba, con el menú fuera de la vista. */
function enderezar() {
  const e = document.activeElement;
  if (e && /^(INPUT|TEXTAREA)$/.test(e.tagName)) return;
  if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  if (document.body.scrollTop) document.body.scrollTop = 0;
}
if (window.ResizeObserver) try { new ResizeObserver(revisarBordes).observe(sonda, { box: 'border-box' }); } catch (e) { /* queda la revisión por tiempo */ }
const alVolverAVer = () => { for (const ms of [0, 300, 1000, 2500]) setTimeout(() => { revisarBordes(); enderezar(); }, ms); };
for (const ev of ['load', 'pageshow', 'orientationchange']) window.addEventListener(ev, alVolverAVer);
document.addEventListener('visibilitychange', () => { if (!document.hidden) alVolverAVer(); });
document.addEventListener('focusout', () => { setTimeout(enderezar, 60); setTimeout(enderezar, 400); });

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { encender(); return; }
  vozParar();
  avisarVoz({ e: 'pausa-app' });
  if (typeof Lector !== 'undefined' && Lector.l) Puente.guardarEstado(Lector.l);
});
// El iPhone ignora «user-scalable=no»: sin esto, al abrir los dedos se agranda la página y no la hoja.
for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, e => e.preventDefault(), { passive: false });
// El sonido solo se despierta al soltar el dedo, no al apoyarlo.
for (const g of ['touchend', 'click']) document.addEventListener(g, () => { if (typeof Sonido !== 'undefined') Sonido.desbloquear(); }, { capture: true, passive: true });
// Al esconder el teclado, el iPhone puede dejar la página corrida hacia arriba.
document.addEventListener('focusout', () => setTimeout(() => {
  if (!/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '')) window.scrollTo(0, 0);
}, 60));

/* ---------------------------------------------------------
   REGISTRO: el mismo formulario de EducaT-e que usa Registros.java (solo si la persona aceptó).
   El navegador no deja leer la respuesta de Google; si hubo internet y salió, se da por enviado.
   --------------------------------------------------------- */
async function enviarRegistro(nombre, correo) {
  let bien = false;
  try {
    await fetch('https://docs.google.com/forms/d/e/1FAIpQLScgE8UTnO7TAQ0MjAjRuetjz1iZ_jy_tkSn_0kSRQHWdWw2Og/formResponse', {
      method: 'POST', mode: 'no-cors', credentials: 'omit',
      body: new URLSearchParams({ 'entry.1902373453': nombre, 'entry.1615660630': correo, 'entry.1431191710': `Sí aceptó (iPhone/web ${VERSION})` }),
    });
    bien = true;
  } catch (e) { /* sin internet: se intenta la próxima vez que se abra */ }
  if (window.alEnviarRegistro) window.alEnviarRegistro(bien);
}

/* ---------------------------------------------------------
   VERSIONES NUEVAS: sw.js guarda la app; cuando se publica otra, sale el letrero verde y con un toque se cambia.
   --------------------------------------------------------- */
let servicio = null;
if ('serviceWorker' in navigator) {
  servicio = navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  servicio.catch(e => { servicio = null; console.warn('sin modo desconectado', e); });
}
/* La primera vez que se abre el modo diccionario se guarda completo en el aparato, para usarlo sin internet. */
let dicGuardado = null;
function guardarDiccionario() {
  if (dicGuardado || !navigator.serviceWorker || !navigator.serviceWorker.controller) return dicGuardado;
  dicGuardado = (async () => {
    for (const n of ["LICENCIAS.txt", "en-a.json", "en-b.json", "en-c.json", "en-d.json", "en-e.json", "en-f.json", "en-g.json", "en-h.json", "en-i.json", "en-j.json", "en-k.json", "en-l.json", "en-m.json", "en-n.json", "en-o.json", "en-p.json", "en-q.json", "en-r.json", "en-s.json", "en-t.json", "en-u.json", "en-v.json", "en-w.json", "en-x.json", "en-y.json", "en-z.json", "es-a.json", "es-b.json", "es-c.json", "es-d.json", "es-e.json", "es-f.json", "es-g.json", "es-h.json", "es-i.json", "es-j.json", "es-k.json", "es-l.json", "es-m.json", "es-n.json", "es-o.json", "es-p.json", "es-q.json", "es-r.json", "es-s.json", "es-t.json", "es-u.json", "es-v.json", "es-w.json", "es-x.json", "es-y.json", "es-z.json"]) { await fetch(aqui('dic/' + n)).then(r => r.arrayBuffer()); await dormir(30); }
  })();
  dicGuardado.catch(() => { dicGuardado = null; });
  return dicGuardado;
}
async function buscarActualizacion() {
  try {
    const r = await fetch(aqui('version.json') + '?t=' + Date.now(), { cache: 'no-store' });
    const j = await r.json();
    window.alBuscarActualizacion({ hay: j.codigo > CODIGO, version: j.version, novedades: j.novedades, nombreActual: VERSION });
  } catch (e) { window.alBuscarActualizacion(null); }
}
async function descargarActualizacion() {
  try {
    if (servicio) {
      const reg = await servicio;
      await reg.update();
      for (let i = 0; i < 600 && reg.installing; i++) await dormir(100);
      if (reg.installing) throw new Error('tardó demasiado');
      if (reg.waiting) {
        const cambio = new Promise(ok => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
        reg.waiting.postMessage('activar');
        await Promise.race([cambio, dormir(5000)]);
      } else {
        // El aviso puede llegar unos minutos antes que los archivos: sin esto se recargaría la misma versión sin decir nada.
        const t = await (await fetch(aqui('web.js'))).text();
        if (t.includes(`const CODIGO = ${CODIGO},`)) throw new Error('los archivos nuevos todavía no llegan');
      }
    }
    location.reload();
  } catch (e) {
    console.warn('actualizar', e);
    window.alErrorActualizacion('error');
  }
}

/* ---------------------------------------------------------
   «Ponla en tu pantalla de inicio»: en el iPhone se instala así, y los libros se guardan aparte de los de Safari.
   Por eso se explica antes de agregar el primer libro.
   --------------------------------------------------------- */
function guiaInicio() {
  if (!ES_APPLE || INSTALADA || localStorage.getItem('sinInstalar')) return;
  const compartir = '<svg viewBox="0 0 24 24"><path d="M12 15V3M8 6.5L12 2.5l4 4M7.5 10H5.5v11h13V10h-2" /></svg>';
  const mas = '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="M12 8v8M8 12h8" /></svg>';
  const g = document.createElement('section');
  g.id = 'guiaInicio';
  g.innerHTML = `<div class="guia-tarjeta"><img src="iconos/icono-180.png" alt="">
    <h2>${T('Ponla en tu pantalla de inicio')}</h2>
    <p>${T('Así se abre como una app, en toda la pantalla, y tus libros quedan bien guardados.')}</p>
    <ol><li><span>${compartir}</span><div>${T('Toca el botón de <b>compartir</b>. Si no lo ves, toca primero los tres puntos <b>•••</b>')}</div></li>
      <li><span>${mas}</span><div>${T('Baja un poco y elige <b>«Agregar a Inicio»</b>')}</div></li>
      <li><span>📚</span><div>${T('Toca <b>«Agregar»</b> y ábrela desde su ícono')}</div></li></ol>
    <small>${T('¿No aparece esa opción? Abre este enlace en <b>Safari</b>.')}</small>
    <button class="registro-enlace">${T('Seguir en el navegador')}</button></div>`;
  g.querySelector('button').onclick = () => { localStorage.setItem('sinInstalar', 'si'); g.remove(); };
  document.body.appendChild(g);
}

/* ---------------------------------------------------------
   Lo que app.js conoce como «Android»
   --------------------------------------------------------- */
window.Android = {
  web: true,
  libros, guardarEstado, eliminarLibro,
  agregarLibro() { entrada.click(); },
  agregarDeInternet, recibirLibro,
  tamanoLibro, leerLibro, guardarParte, leerParte, quedarPartes, compartirTexto, mandarWhatsApp,
  importar, // para las pruebas
  pdfjs, documento,
  ponerImagen, quitarImagen, ponerFondo,
  tieneImagen: img => !!img._pag,
  vozIniciar, vozHablar, vozVolumen, vozParar, vozAjustes,
  pantallaEncendida, recorte,
  esPantallaCompleta: () => localStorage.getItem('pantallaCompleta') === 'si',
  pantallaCompleta(si) { localStorage.setItem('pantallaCompleta', si ? 'si' : 'no'); },
  vibrar(ms) { if (navigator.vibrate) navigator.vibrate(ms); },
  enviarRegistro, guardarDiccionario,
  versionApp: () => JSON.stringify({ codigo: CODIGO, nombre: VERSION }),
  buscarActualizacion, descargarActualizacion,
  puedeInstalar: () => true,
  listo() { limpiarRestos().catch(() => {}); },
};
document.addEventListener('DOMContentLoaded', guiaInicio);
})();
