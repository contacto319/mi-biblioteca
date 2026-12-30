/* ---------------------------------------------------------
   ABRIR CADA FORMATO
   Cada lector recibe el archivo («origen»: tamano y leer(a, b)) y devuelve el libro de la misma forma:
     { titulo, autor, idioma, portada: Blob, capitulos: [async () => ({ doc, css, recurso, fijo })] }   libros de texto
     { titulo, autor, laminas: [async () => Blob] }                                                      cómics y fotos
     { pdf: Uint8Array }                                                                                 un PDF que venía dentro de un ZIP
   --------------------------------------------------------- */
import { inflateSync, unzlibSync } from './fflate.js';
import { Fuente } from './pdf.js';
import { tipoDeFoto } from './papel.js';

export class Problema extends Error {} // su mensaje se le muestra a la persona
const PROTEGIDO = 'está protegido por la tienda donde se compró y solo abre en su propia app';
const RARO = 'ese tipo de archivo no es un libro que se pueda leer';
const MAL = 'el archivo está dañado o incompleto';
const CON_CLAVE = 'ese archivo tiene contraseña';
const VACIO = 'no encontré nada que leer en ese archivo';

const FOTO = /\.(jpe?g|jfif|png|webp|gif|bmp|avif)$/i;
const dom = new DOMParser();
const html = t => dom.parseFromString(t, 'text/html');
const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const texto1 = (d, n) => { const e = d.getElementsByTagNameNS('*', n)[0]; return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
const hijos = (e, n) => [...e.children].filter(x => x.localName === n);
const hijo = (e, n) => (e ? [...e.children].find(x => x.localName === n) : null) || null;
const at = (e, n) => { if (!e) return null; for (const a of e.attributes) if (a.localName === n) return a.value; return null; };
const cadena = (b, a = 0, n = b.length) => { let s = ''; for (let i = a; i < Math.min(b.length, a + n); i++) s += String.fromCharCode(b[i]); return s; };
const fotoBlob = b => { const t = b && tipoDeFoto(b); return t ? new Blob([b], { type: t }) : null; };
const orden = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
export const sinExtension = n => n.replace(/(\.(fb2|kepub|tar))?\.(pdf|epub|mobi|azw\d?|prc|pdb|kfx|fb2|cb[zrt7]|zip|rar|7z|tar|docx?|odt|rtf|txt|text|md|markdown|mkd|x?html?|mht(ml)?|jpe?g|png|gif|webp|bmp|avif|heic)$/i, '');

/* ---------- letras: en qué código está escrito el archivo ---------- */
export function decodificar(b, pista) {
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return new TextDecoder('utf-8').decode(b);
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
  const cabeza = cadena(b, 0, 1200), dice = pista || (/(?:encoding|charset)\s*=\s*["']?\s*([\w-]+)/i.exec(cabeza) || [])[1];
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { /* no es UTF-8 */ }
  if (dice && !/^utf-?8$/i.test(dice)) { try { return new TextDecoder(dice).decode(b); } catch (e) { /* un código que no existe */ } }
  const n = Math.min(b.length, 40000);
  let ceros = 0, altos = 0, seguidos = 0, malos = 0;
  for (let i = 0; i < n; i++) { if (!b[i]) ceros++; if (b[i] >= 0xC0) { altos++; if (b[i - 1] >= 0xC0) seguidos++; } if (b[i] >= 0x80 && b[i] < 0xA0) malos++; }
  if (ceros > n * .2) return new TextDecoder(b[0] ? 'utf-16le' : 'utf-16be').decode(b);
  if (altos > n * .3 && seguidos > altos * .5) return new TextDecoder('windows-1251').decode(b);
  if (dice && malos < n * .002) return new TextDecoder('utf-8').decode(b);
  return new TextDecoder('windows-1252').decode(b);
}
/* XHTML bien hecho o con descuidos: los dos se leen. */
function leerXhtml(t) {
  t = t.replace(/&([a-z][a-z0-9]*);/gi, (e, n) => { if (/^(amp|lt|gt|quot|apos)$/.test(n)) return e; const v = html(e).body.textContent; return v === e ? '&amp;' + n + ';' : v; });
  const d = dom.parseFromString(t, 'application/xhtml+xml');
  if (!d.querySelector('parsererror') && d.documentElement.localName === 'html') return d;
  return html(t.replace(/<\?xml[^>]*\?>/, '').replace(/<(?!(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)\b)([a-z][\w:-]*)((?:\s[^<>]*?)?)\/>/gi, '<$1$2></$1>'));
}
function leerXml(b) {
  const t = typeof b === 'string' ? b : decodificar(b), d = dom.parseFromString(t.replace(/^[\s\uFEFF]+/, ''), 'application/xml');
  if (d.querySelector('parsererror')) return null;
  return d;
}

/* ---------- ZIP (EPUB, Word, cómics…): solo se leen los pedazos que hacen falta ---------- */
class Zip {
  static async abrir(o) {
    const z = new Zip();
    z.o = o;
    z.lista = new Map();
    const cola = Math.min(o.tamano, 66000), b = await o.leer(o.tamano - cola, o.tamano), d = new DataView(b.buffer, b.byteOffset, b.length);
    let p = b.length - 22;
    while (p >= 0 && d.getUint32(p, true) !== 0x06054b50) p--;
    if (p < 0) throw new Problema(MAL);
    let n = d.getUint16(p + 10, true), largo = d.getUint32(p + 12, true), ini = d.getUint32(p + 16, true);
    if ((ini === 0xFFFFFFFF || n === 0xFFFF) && p >= 20 && d.getUint32(p - 20, true) === 0x07064b50) {
      const q = Number(d.getBigUint64(p - 12, true)), c = await o.leer(q, q + 56), e = new DataView(c.buffer, c.byteOffset, c.length);
      n = Number(e.getBigUint64(32, true)); largo = Number(e.getBigUint64(40, true)); ini = Number(e.getBigUint64(48, true));
    }
    const c = await o.leer(ini, Math.min(o.tamano, ini + largo)), e = new DataView(c.buffer, c.byteOffset, c.length);
    for (let i = 0, q = 0; i < n && q + 46 <= c.length && e.getUint32(q, true) === 0x02014b50; i++) {
      const ln = e.getUint16(q + 28, true), lx = e.getUint16(q + 30, true), lc = e.getUint16(q + 32, true), nb = c.subarray(q + 46, q + 46 + ln);
      let nombre;
      try { nombre = new TextDecoder('utf-8', { fatal: true }).decode(nb); } catch (x) { nombre = new TextDecoder('windows-1252').decode(nb); }
      nombre = nombre.replace(/\\/g, '/');
      if (!nombre.endsWith('/')) z.lista.set(nombre, { clave: e.getUint16(q + 8, true) & 1, modo: e.getUint16(q + 10, true), comp: e.getUint32(q + 20, true), tam: e.getUint32(q + 24, true), pos: e.getUint32(q + 42, true) });
      q += 46 + ln + lx + lc;
    }
    return z;
  }
  get nombres() { return [...this.lista.keys()]; }
  buscar(nombre) {
    if (this.lista.has(nombre)) return nombre;
    let n = nombre;
    try { n = decodeURIComponent(nombre); } catch (e) { /* se queda igual */ }
    if (this.lista.has(n)) return n;
    if (!this.sinMayusculas) this.sinMayusculas = new Map(this.nombres.map(x => [x.toLowerCase().normalize('NFC'), x]));
    return this.sinMayusculas.get(n.toLowerCase().normalize('NFC')) || null;
  }
  tiene(nombre) { return !!this.buscar(nombre); }
  async leer(nombre) {
    const n = this.buscar(nombre);
    if (!n) return null;
    const f = this.lista.get(n);
    if (f.clave) throw new Problema(CON_CLAVE);
    if (f.tam > 3e8 || f.comp > 3e8) throw new Problema('trae una pieza demasiado grande');
    const c = await this.o.leer(f.pos, f.pos + 30), d = new DataView(c.buffer, c.byteOffset, c.length);
    if (d.getUint32(0, true) !== 0x04034b50) throw new Problema(MAL);
    const a = f.pos + 30 + d.getUint16(26, true) + d.getUint16(28, true), b = await this.o.leer(a, a + f.comp);
    if (f.modo === 0) return b;
    if (f.modo !== 8) throw new Problema('usa una compresión que no conozco');
    return inflateSync(b, { out: new Uint8Array(f.tam) });
  }
  async texto(nombre) { const b = await this.leer(nombre); return b ? decodificar(b) : null; }
}
const unir = (base, h) => { // «../img/a.jpg» visto desde «OEBPS/texto/c1.xhtml»
  h = h.split('#')[0].split('?')[0];
  if (!h) return base;
  const p = h.startsWith('/') ? [] : base.split('/').slice(0, -1);
  for (const x of h.replace(/^\//, '').split('/')) { if (x === '..') p.pop(); else if (x !== '.') p.push(x); }
  return p.join('/');
};

/* ---------- EPUB ---------- */
async function epub(z) {
  abiertas.clear();
  if (z.tiene('META-INF/sinf.xml') || z.tiene('META-INF/rights.xml')) throw new Problema(PROTEGIDO);
  const cif = await z.texto('META-INF/encryption.xml');
  if (cif) for (const m of cif.matchAll(/EncryptionMethod[^>]*Algorithm\s*=\s*["']([^"']+)/g)) if (!/idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc#RC/.test(m[1])) throw new Problema(PROTEGIDO);
  const cont = await z.texto('META-INF/container.xml');
  let ruta = cont && (/full-path\s*=\s*["']([^"']+)/.exec(cont) || [])[1];
  if (!ruta || !z.tiene(ruta)) ruta = z.nombres.find(n => /\.opf$/i.test(n));
  if (!ruta) throw new Problema(MAL);
  const crudo = await z.texto(ruta), opf = leerXml(crudo) || html(crudo);
  const cosas = new Map(), metas = [...opf.getElementsByTagNameNS('*', 'meta')];
  for (const i of opf.getElementsByTagNameNS('*', 'item')) if (i.getAttribute('href')) cosas.set(i.getAttribute('id'), { ruta: unir(ruta, i.getAttribute('href')), tipo: i.getAttribute('media-type') || '', props: i.getAttribute('properties') || '' });
  const meta = n => { const m = metas.find(x => x.getAttribute('name') === n || x.getAttribute('property') === n); return m ? (m.getAttribute('content') || m.textContent || '').trim() : ''; };
  const lomo = [...opf.getElementsByTagNameNS('*', 'itemref')].map(r => { const c = cosas.get(r.getAttribute('idref')); return c && { ...c, suyo: r.getAttribute('properties') || '' }; }).filter(Boolean);
  if (!lomo.length) lomo.push(...[...cosas.values()].filter(c => /html/.test(c.tipo)));
  const apple = await z.texto('META-INF/com.apple.ibooks.display-options.xml');
  const todoFijo = /pre-paginated/.test(meta('rendition:layout')) || meta('fixed-layout') === 'true' || /fixed-layout["'][^>]*>\s*true/.test(apple || '');
  const guia = [...opf.getElementsByTagNameNS('*', 'reference')].find(r => /^cover$/i.test(r.getAttribute('type') || ''));
  const foto = [...cosas.values()].find(c => /cover-image/.test(c.props)) || cosas.get(meta('cover')) || [...cosas.values()].find(c => /^image\//.test(c.tipo) && /cover|portada|cubierta/i.test(c.ruta));
  let portada = foto && /^image\//.test(foto.tipo) ? fotoBlob(await z.leer(foto.ruta)) : null;
  const autores = [...opf.getElementsByTagNameNS('*', 'creator')].filter(c => !at(c, 'role') || at(c, 'role') === 'aut').map(c => c.textContent.trim()).filter(Boolean);
  const guardado = new Map(), leer = r => { if (!guardado.has(r)) guardado.set(r, z.texto(r)); return guardado.get(r); }; // las hojas de estilo se repiten en cada capítulo
  const capitulo = c => async () => {
    if (/^image\/(?!svg)/.test(c.tipo)) { const b = fotoBlob(await z.leer(c.ruta)); return { doc: html('<img src="x">'), css: [], recurso: async () => b, ruta: c.ruta }; }
    const t = await z.texto(c.ruta);
    if (!t) return null;
    const svg = /svg/.test(c.tipo), doc = svg ? html(t) : leerXhtml(t), css = [];
    for (const s of doc.querySelectorAll('style, link')) {
      if (s.localName === 'style') { css.push(await conImports(s.textContent, c.ruta, leer)); continue; }
      const h = s.getAttribute('href');
      if (h && /stylesheet/i.test(s.getAttribute('rel') || '') && !/alternate/i.test(s.getAttribute('rel'))) { const r = unir(c.ruta, h), x = await leer(r); if (x) css.push(await conImports(x, r, leer)); }
    }
    const cap = { doc, css, ruta: c.ruta, recurso: async h => { const b = await z.leer(unir(c.ruta, h)); return b && (fotoBlob(b) || new Blob([b])); } };
    if ((todoFijo && !/rendition:layout-reflowable/.test(c.suyo)) || /rendition:layout-pre-paginated/.test(c.suyo)) {
      const v = doc.querySelector('meta[name=viewport]'), s = v && v.getAttribute('content') || '', caja = doc.querySelector('svg[viewBox]');
      let w = +(/width\s*=\s*([\d.]+)/.exec(s) || [])[1], h = +(/height\s*=\s*([\d.]+)/.exec(s) || [])[1];
      if (!(w > 0 && h > 0)) { const o = /(\d+)\s*x\s*(\d+)/.exec(meta('original-resolution')); if (o) { w = +o[1]; h = +o[2]; } else if (caja) { const q = caja.getAttribute('viewBox').split(/[\s,]+/); w = +q[2]; h = +q[3]; } }
      if (w > 50 && h > 50 && w < 10000 && h < 10000) { cap.fijo = { w, h }; cap.letras = await letrasSuyas(css, cap.recurso); }
    }
    return cap;
  };
  return {
    titulo: texto1(opf, 'title'), autor: autores.join(', '), idioma: texto1(opf, 'language'), portada, conGuia: !!guia, fijo: todoFijo,
    capitulos: lomo.filter(c => !/^(audio|video)/.test(c.tipo)).map(capitulo),
  };
}
/* Las direcciones de una hoja de estilo se cuentan desde la carpeta de esa hoja: se dejan completas («/OEBPS/…»). */
async function conImports(t, ruta, leer, nivel = 0) {
  t = t.replace(/url\(\s*(['"]?)(?!data:|https?:)([^'")]+)\1\s*\)/g, (_, c, h) => `url("/${unir(ruta, h)}")`);
  let antes = '';
  if (nivel < 3) for (const m of t.matchAll(/@import\s+(?:url\(\s*)?["']?([^"');]+)["']?\s*\)?[^;]*;/gi)) { const r = unir(ruta, m[1]), x = await leer(r); if (x) antes += await conImports(x, r, leer, nivel + 1) + '\n'; }
  return antes + t;
}
const abiertas = new Map(); // las letras de este libro ya abiertas
async function letrasSuyas(css, recurso) {
  const sale = [];
  for (const m of css.join('\n').matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
    const u = (/url\(\s*['"]?([^'")]+)/.exec(m[1]) || [])[1], fam = (/font-family\s*:\s*['"]?([^'";]+)/i.exec(m[1]) || [])[1];
    if (!u || !fam) continue;
    if (!abiertas.has(u)) {
      abiertas.set(u, (async () => {
        const b = await recurso(u);
        if (!b) return null;
        const c = sinWoff(new Uint8Array(await b.arrayBuffer()));
        return c && new Fuente(c, 'Libro' + abiertas.size);
      })().catch(() => null));
    }
    const f = await abiertas.get(u);
    if (f) sale.push({ familia: fam.trim().toLowerCase(), negra: /font-weight\s*:\s*(bold|[6-9]00)/i.test(m[1]), cursiva: /font-style\s*:\s*(italic|oblique)/i.test(m[1]), f });
  }
  return sale;
}
function sinWoff(b) {
  const m = cadena(b, 0, 4);
  if (m === '\0\x01\0\0' || m === 'OTTO' || m === 'true') return b;
  if (m !== 'wOFF') return null;
  const d = new DataView(b.buffer, b.byteOffset, b.length), n = d.getUint16(12), tablas = [];
  let pos = 12 + n * 16;
  for (let i = 0; i < n; i++) {
    const p = 44 + i * 20, a = d.getUint32(p + 4), c = d.getUint32(p + 8), o = d.getUint32(p + 12), x = b.subarray(a, a + c);
    tablas.push({ e: b.subarray(p, p + 4), suma: d.getUint32(p + 16), pos, datos: c < o ? unzlibSync(x) : x });
    pos += (o + 3) & ~3;
  }
  const s = new Uint8Array(pos), v = new DataView(s.buffer);
  s.set(b.subarray(4, 8)); v.setUint16(4, n);
  tablas.forEach((t, i) => { const p = 12 + i * 16; s.set(t.e, p); v.setUint32(p + 4, t.suma); v.setUint32(p + 8, t.pos); v.setUint32(p + 12, t.datos.length); s.set(t.datos, t.pos); });
  return s;
}

/* ---------- Kindle: MOBI, AZW, AZW3, PRC ---------- */
async function kindle(o) {
  abiertas.clear();
  const c = await o.leer(78, 82), p0 = new DataView(c.buffer, c.byteOffset).getUint32(0), cab = await o.leer(p0, p0 + 16);
  if (new DataView(cab.buffer, cab.byteOffset).getUint16(12)) throw new Problema(PROTEGIDO);
  const { MOBI } = await import('./mobi.js');
  const archivo = { size: o.tamano, slice: (a = 0, b = o.tamano) => ({ arrayBuffer: async () => { const x = await o.leer(a, Math.min(b === undefined ? o.tamano : b, o.tamano)); return x.buffer.byteLength === x.length ? x.buffer : x.slice().buffer; } }) };
  const l = await new MOBI({ unzlib: b => unzlibSync(b) }).open(archivo), m = l.metadata || {};
  let portada = null;
  try { const b = await l.getCover(); portada = b && fotoBlob(new Uint8Array(await b.arrayBuffer())); } catch (e) { /* sin portada */ }
  const traer = async h => { if (!/^blob:/.test(h)) return null; const b = new Uint8Array(await (await fetch(h)).arrayBuffer()); return fotoBlob(b) || new Blob([b]); };
  const viejo = !l.rendition, fijo = !viejo && l.rendition.layout === 'pre-paginated';
  return {
    titulo: m.title, autor: [].concat(m.author || []).join(', '), idioma: [].concat(m.language || '')[0], portada, fijo,
    cerrar: () => l.destroy(),
    capitulos: l.sections.filter(s => s.load).map(s => async () => {
      const t = await (await traer(await s.load())).text(), doc = viejo ? html(t) : leerXhtml(t), css = [];
      for (const e of doc.querySelectorAll('style, link[rel=stylesheet]')) {
        if (e.localName === 'style') css.push(e.textContent);
        else { const b = await traer(e.getAttribute('href') || ''); if (b) css.push(await b.text()); }
      }
      if (viejo) {
        const medida = v => (/^-?[\d.]+(em|%)$/.test(v) ? v : /^-?[\d.]+(pt|px)?$/.test(v) ? parseFloat(v) * (/pt$/.test(v) ? 1.33 : 1) / 16 + 'rem' : '');
        css.push('p{margin:0;text-indent:1.4em}'); // los Kindle de antes dicen la sangría y el espacio en el propio párrafo
        for (const p of doc.querySelectorAll('p[width],p[height],div[width],div[height]')) {
          const w = medida(p.getAttribute('width') || ''), h = medida(p.getAttribute('height') || '');
          if (w) p.style.textIndent = w;
          if (h) p.style.marginTop = h;
          p.removeAttribute('width'); p.removeAttribute('height');
        }
        for (const p of doc.querySelectorAll('[align=center],center')) p.style.textIndent = '0';
      }
      const cap = { doc, css, recurso: traer };
      if (fijo) { const w = +l.rendition.viewport.width, h = +l.rendition.viewport.height; if (w > 50 && h > 50) { cap.fijo = { w, h }; cap.letras = await letrasSuyas(css, traer); } }
      return cap;
    }),
  };
}
/* PalmDOC: los libros de las agendas Palm. */
async function palm(o) {
  const c = await o.leer(0, 78), n = new DataView(c.buffer, c.byteOffset).getUint16(76), t = await o.leer(78, 78 + n * 8), d = new DataView(t.buffer, t.byteOffset);
  const pos = i => (i < n ? d.getUint32(i * 8) : o.tamano), r0 = await o.leer(pos(0), pos(1)), h = new DataView(r0.buffer, r0.byteOffset), modo = h.getUint16(0), hay = h.getUint16(8), partes = [];
  if (modo > 2) throw new Problema(RARO);
  for (let i = 1; i <= hay && i < n; i++) {
    const b = await o.leer(pos(i), pos(i + 1));
    if (modo === 1) { partes.push(b); continue; }
    const s = [];
    for (let k = 0; k < b.length;) {
      const x = b[k++];
      if (x >= 1 && x <= 8) for (let j = 0; j < x; j++) s.push(b[k++]);
      else if (x < 0x80) s.push(x);
      else if (x >= 0xC0) s.push(32, x ^ 0x80);
      else { const v = (x << 8 | b[k++]) & 0x3FFF, lejos = v >> 3; for (let j = (v & 7) + 3; j > 0; j--) s.push(s[s.length - lejos]); }
    }
    partes.push(new Uint8Array(s));
  }
  const todo = decodificar(new Uint8Array(await new Blob(partes).arrayBuffer())).replace(/\0/g, '');
  return { ...(/<\/?(p|div|br|html)\b/i.test(todo) ? deHtml(html(todo)) : deTexto(todo)), titulo: cadena(c, 0, 31).replace(/\0.*$/s, '').replace(/_/g, ' ').trim() };
}

/* ---------- FictionBook ---------- */
function fb2(b) {
  const t = typeof b === 'string' ? b : decodificar(b), d = leerXml(t) || leerXml(t.replace(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/gi, '&amp;'));
  if (!d) throw new Problema(MAL);
  const fotos = new Map([...d.getElementsByTagNameNS('*', 'binary')].map(x => [x.getAttribute('id'), x]));
  const foto = id => { const x = fotos.get(id); if (!x) return null; try { return fotoBlob(Uint8Array.from(atob(x.textContent.replace(/[^A-Za-z0-9+/=]/g, '')), c => c.charCodeAt(0))); } catch (e) { return null; } };
  const ref = e => (at(e, 'href') || '').replace(/^#/, '');
  const pasar = (e, n) => [...e.childNodes].map(x => {
    if (x.nodeType === 3 || x.nodeType === 4) return esc(x.data);
    if (x.nodeType !== 1) return '';
    const s = () => pasar(x, n);
    switch (x.localName) {
      case 'section': return `<div>${pasar(x, n + 1)}</div>`;
      case 'title': { const k = Math.min(4, Math.max(1, n)); return `<h${k}>${hijos(x, 'p').map(p => pasar(p, n)).join('<br>')}</h${k}>`; }
      case 'subtitle': return `<h4>${s()}</h4>`;
      case 'p': return `<p>${s()}</p>`;
      case 'empty-line': return '<p class="aire">&nbsp;</p>';
      case 'emphasis': return `<i>${s()}</i>`;
      case 'strong': return `<b>${s()}</b>`;
      case 'strikethrough': return `<s>${s()}</s>`;
      case 'sub': case 'sup': case 'code': case 'table': case 'tr': case 'td': case 'th': return `<${x.localName}>${s()}</${x.localName}>`;
      case 'epigraph': case 'cite': return `<blockquote class="${x.localName}">${s()}</blockquote>`;
      case 'text-author': return `<p class="firma">${s()}</p>`;
      case 'poem': return `<div class="poema">${s()}</div>`;
      case 'stanza': return `<div class="estrofa">${s()}</div>`;
      case 'v': return `<p class="verso">${s()}</p>`;
      case 'image': return x.parentElement.localName === 'p' ? `<img src="${esc(ref(x))}">` : `<figure><img src="${esc(ref(x))}"></figure>`;
      case 'a': return at(x, 'type') === 'note' ? `<sup>${s()}</sup>` : s();
      default: return s();
    }
  }).join('');
  const css = ['p{margin:0;text-indent:1.5em}.aire{text-indent:0}.verso{text-indent:0;text-align:left}.poema{margin:.8em 0 .8em 2em}.estrofa{margin-bottom:.8em}.firma{text-align:right;font-style:italic}.epigraph{font-size:.9em;margin-left:30%}'];
  const caps = [], cap = h => caps.push(async () => ({ doc: html(h), css, recurso: async r => foto(r) }));
  for (const cu of [...d.documentElement.children].filter(x => x.localName === 'body')) {
    let suelto = '';
    for (const x of cu.children) {
      if (x.localName === 'section') { if (suelto && !/<h1>.*<\/h1>$/s.test(suelto)) { cap(suelto); suelto = ''; } cap(suelto + pasar(x, 2)); suelto = ''; } else { const f = d.createElement('x'); f.appendChild(x.cloneNode(true)); suelto += pasar(f, 1); }
    }
    if (suelto) cap(suelto);
  }
  const info = d.getElementsByTagNameNS('*', 'title-info')[0] || d.documentElement, por = info.getElementsByTagNameNS('*', 'coverpage')[0], pi = por && por.getElementsByTagNameNS('*', 'image')[0];
  return {
    titulo: texto1(info, 'book-title'), idioma: texto1(info, 'lang'), portada: pi ? foto(ref(pi)) : null, capitulos: caps,
    autor: hijos(info, 'author').map(a => ['first-name', 'middle-name', 'last-name'].map(n => texto1(a, n)).filter(Boolean).join(' ') || texto1(a, 'nickname')).filter(Boolean).join(', '),
  };
}

/* ---------- páginas de internet guardadas, texto y Markdown ---------- */
/* Un documento largo se corta en sus títulos principales, para acomodarlo por partes. */
function porPartes(doc, css, recurso) {
  let raiz = doc.body;
  while (raiz && raiz.children.length === 1 && /^(div|main|article|section)$/.test(raiz.firstElementChild.localName) && !/\S/.test([...raiz.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join(''))) raiz = raiz.firstElementChild;
  const partes = [];
  let esta = [], letras = 0;
  const corta = n => n.nodeType === 1 && (/^h1$/.test(n.localName) || (letras > 12000 && /^h2$/.test(n.localName)) || n.hasAttribute('data-hoja'));
  for (const n of [...raiz.childNodes]) {
    if (corta(n) && letras > 0) { partes.push(esta); esta = []; letras = 0; }
    esta.push(n);
    letras += n.textContent.trim().length + (n.nodeType === 1 && (n.localName === 'img' || n.querySelector('img')) ? 1 : 0);
  }
  if (esta.length) partes.push(esta);
  return partes.map(p => async () => {
    const d = html('');
    for (const n of p) d.body.appendChild(d.importNode(n, true));
    return { doc: d, css, recurso };
  });
}
function deHtml(doc, recurso = async () => null) {
  const css = [...doc.querySelectorAll('style')].map(s => s.textContent);
  for (const e of doc.querySelectorAll('nav, header > nav, footer nav, [hidden], [aria-hidden=true]')) if (!e.querySelector('img')) e.remove();
  const a = doc.querySelector('meta[name=author i]');
  return { titulo: (doc.title || '').replace(/\s+/g, ' ').trim(), autor: a ? a.getAttribute('content') : '', idioma: doc.documentElement.lang, capitulos: porPartes(doc, css, recurso) };
}
const CSS_TEXTO = ['p{margin:0;text-indent:1.5em}.aire{text-indent:0;margin-top:1.2em}h1+p,h2+p,.aire+p{text-indent:0}.verso{text-indent:0;text-align:left;margin:.15em 0}'];
const TITULO = /^(cap[ií]tulo|chapter|parte|part|libro|book|pr[oó]logo|prologue|ep[ií]logo|epilogue|introducci[oó]n|introduction|prefacio|preface|cuento|acto|act)\b.{0,60}$/i;
function deTexto(t) {
  t = t.replace(/\r\n?/g, '\n').replace(/\f/g, '\n\n').replace(/\t/g, '    ').replace(/[\x00-\x08\x0B\x0E-\x1F]/g, '');
  const lineas = t.split('\n'), llenas = lineas.filter(l => l.trim()), largos = llenas.map(l => l.trimEnd().length).sort((a, b) => a - b);
  const tope = largos[Math.floor(largos.length * .9)] || 0, medio = largos[Math.floor(largos.length / 2)] || 0;
  // ¿Los renglones vienen cortados a lo ancho (como los libros de Gutenberg) o cada renglón es un párrafo?
  const cortados = tope <= 100 && medio > 45 && lineas.length - llenas.length > llenas.length * .02;
  const parrafos = [];
  if (cortados) {
    for (const b of t.split(/\n[ ]*\n+/)) {
      const ls = b.split('\n').filter(l => l.trim());
      if (!ls.length) continue;
      if (ls.length > 1 && ls.slice(0, -1).every(l => l.trim().length < tope * .7)) { ls.forEach(l => parrafos.push(['v', l.trim()])); parrafos.push(['a']); continue; } // versos, listas
      let p = '';
      for (const l of ls) { if (/^ {3,}\S/.test(l) && p && !/^ {3,}/.test(ls[0])) { parrafos.push(['p', p]); p = ''; } p += (p && !/-$/.test(p) ? ' ' : '') + l.trim(); }
      parrafos.push(['p', p]);
    }
  } else {
    let vacias = 0;
    for (const l of lineas) { if (!l.trim()) { vacias++; continue; } if (vacias > 1) parrafos.push(['a']); vacias = 0; parrafos.push(['p', l.trim()]); }
  }
  let h = '', nada = true;
  const linea = s => esc(s.replace(/(\S|^|\s)--(?!-)/g, '$1—')).replace(/(^|[^\p{L}\d_])_(?=[^\s_])([^_]{1,300}?)_(?![\p{L}\d_])/gu, '$1<i>$2</i>'); // _así_ se escribe la cursiva en los textos sencillos
  for (const [k, s] of parrafos) {
    if (k === 'a') { h += '<p class="aire"></p>'; continue; }
    if (TITULO.test(s) && !/[,;]$/.test(s)) h += `<h1>${esc(s)}</h1>`;
    else if (/^([*_~\-=•. ]{3,}|\* ?\* ?\*)$/.test(s)) h += '<hr>';
    else h += k === 'v' ? `<p class="verso">${linea(s)}</p>` : `<p>${linea(s)}</p>`;
    nada = false;
  }
  if (nada) throw new Problema(VACIO);
  const guten = /Project Gutenberg/i.test(t.slice(0, 1500)), dice = n => (guten && (new RegExp('^' + n + ': (.+)$', 'm').exec(t.slice(0, 3000)) || [])[1]) || '';
  return { titulo: dice('Title'), autor: dice('Author'), capitulos: porPartes(html(h), CSS_TEXTO, async () => null) };
}
function deMarkdown(t) {
  const linea = s => esc(s).replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/(\*\*|__)(?=\S)(.+?)\1/g, '<b>$2</b>').replace(/(^|[^\w*])[*_](?=\S)(.+?)[*_](?!\w)/g, '$1<i>$2</i>').replace(/~~(.+?)~~/g, '<s>$1</s>').replace(/\\([*_#`\[\]])/g, '$1');
  const ls = t.replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').split('\n');
  let h = '', p = [], titulo = '';
  const soltar = () => { if (p.length) h += `<p>${linea(p.join(' '))}</p>`; p = []; };
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    let m;
    if (/^\s*(```|~~~)/.test(l)) { soltar(); const c = []; for (i++; i < ls.length && !/^\s*(```|~~~)/.test(ls[i]); i++) c.push(ls[i]); h += `<pre>${esc(c.join('\n'))}</pre>`; }
    else if ((m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(l))) { soltar(); if (!titulo && m[1].length === 1) titulo = m[2].replace(/[*_`]/g, ''); h += `<h${m[1].length}>${linea(m[2])}</h${m[1].length}>`; }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { soltar(); h += '<hr>'; }
    else if (/^=+\s*$/.test(l) && p.length) { const s = p.join(' '); p = []; if (!titulo) titulo = s; h += `<h1>${linea(s)}</h1>`; }
    else if ((m = /^\s*([-*+]|\d+[.)])\s+(.*)/.exec(l))) {
      soltar();
      const ol = /\d/.test(m[1]), items = [m[2]];
      for (i++; i < ls.length; i++) { const q = /^\s*([-*+]|\d+[.)])\s+(.*)/.exec(ls[i]); if (q) items.push(q[2]); else if (/^\s+\S/.test(ls[i])) items[items.length - 1] += ' ' + ls[i].trim(); else break; }
      i--;
      h += `<${ol ? 'ol' : 'ul'}>${items.map(x => `<li>${linea(x)}</li>`).join('')}</${ol ? 'ol' : 'ul'}>`;
    } else if (/^\s*>/.test(l)) { soltar(); const c = []; for (; i < ls.length && /^\s*>/.test(ls[i]); i++) c.push(ls[i].replace(/^\s*>\s?/, '')); i--; h += `<blockquote>${c.join('\n').split(/\n\s*\n/).map(x => `<p>${linea(x.replace(/\n/g, ' '))}</p>`).join('')}</blockquote>`; }
    else if (/^\s*\|.*\|\s*$/.test(l)) { soltar(); let f = ''; for (; i < ls.length && /^\s*\|/.test(ls[i]); i++) if (!/^[\s|:-]+$/.test(ls[i])) f += `<tr>${ls[i].trim().replace(/^\||\|$/g, '').split('|').map(x => `<td>${linea(x.trim())}</td>`).join('')}</tr>`; i--; h += `<table border="1">${f}</table>`; }
    else if (!l.trim()) soltar(); else p.push(l.trim());
  }
  soltar();
  return { titulo, capitulos: porPartes(html(h), ['td{border:1px solid #999}'], async () => null) };
}
/* MHT: una página de internet guardada en un solo archivo. */
function mht(b) {
  const t = cadenaLarga(b), lim = (/boundary\s*=\s*"?([^"\r\n;]+)/i.exec(t.slice(0, 5000)) || [])[1], partes = new Map();
  let principal = null;
  for (const p of lim ? t.split('--' + lim) : [t]) {
    const k = p.search(/\r?\n\r?\n/);
    if (k < 0) continue;
    const c = p.slice(0, k).replace(/\r?\n[ \t]+/g, ' '), que = n => (new RegExp('^' + n + ':\\s*(.+)$', 'im').exec(c) || [])[1] || '', tipo = que('Content-Type');
    if (/multipart/i.test(tipo)) continue;
    let s = p.slice(k).replace(/^\r?\n\r?\n/, '');
    const modo = que('Content-Transfer-Encoding').trim().toLowerCase();
    if (modo === 'base64') { try { s = atob(s.replace(/[^A-Za-z0-9+/=]/g, '')); } catch (e) { continue; } } else if (modo === 'quoted-printable') s = s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)));
    const x = { bytes: Uint8Array.from(s, y => y.charCodeAt(0)), tipo, donde: que('Content-Location').trim() };
    if (!principal && /text\/html/i.test(tipo)) principal = x;
    if (x.donde) partes.set(x.donde, x);
    if (que('Content-ID')) partes.set('cid:' + que('Content-ID').replace(/[<>\s]/g, ''), x);
  }
  if (!principal) throw new Problema(MAL);
  const doc = html(decodificar(principal.bytes, (/charset="?([\w-]+)/i.exec(principal.tipo) || [])[1]));
  for (const i of doc.querySelectorAll('img[src]')) { let u = i.getAttribute('src'); try { u = partes.has(u) ? u : new URL(u, principal.donde).href; } catch (e) { /* queda igual */ } i.setAttribute('src', 'parte:' + u); }
  return deHtml(doc, async h => { const x = partes.get(h.replace(/^parte:/, '')); return x ? fotoBlob(x.bytes) : null; });
}
const cadenaLarga = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return s; };

/* ---------- Word: DOCX ---------- */
async function docx(z) {
  const xml = async n => { const t = await z.texto(n); return t ? leerXml(t) : null; };
  const doc = await xml('word/document.xml');
  if (!doc) throw new Problema(MAL);
  const estilosX = await xml('word/styles.xml'), numX = await xml('word/numbering.xml'), relX = await xml('word/_rels/document.xml.rels'), notasX = await xml('word/footnotes.xml');
  const rel = new Map(relX ? [...relX.getElementsByTagNameNS('*', 'Relationship')].map(r => [r.getAttribute('Id'), r.getAttribute('Target')]) : []);
  const val = (e, n) => at(hijo(e, n), 'val'), si = (e, n) => { const x = hijo(e, n); return x ? !/^(0|false|none|off)$/.test(at(x, 'val') || 'on') : undefined; };
  const letra = r => (r ? { b: si(r, 'b'), i: si(r, 'i'), u: si(r, 'u'), s: si(r, 'strike'), may: si(r, 'caps'), tam: +val(r, 'sz') / 2 || undefined, color: /^[0-9a-f]{6}$/i.test(val(r, 'color') || '') ? val(r, 'color') : undefined, alza: val(r, 'vertAlign') || undefined, oculto: si(r, 'vanish') } : {});
  const parrafo = p => { if (!p) return {}; const i = hijo(p, 'ind'), s = hijo(p, 'spacing'), n = hijo(p, 'numPr'); return { al: val(p, 'jc') || undefined, sangria: i ? (+at(i, 'firstLine') || 0) - (+at(i, 'hanging') || 0) : undefined, izq: i ? +(at(i, 'left') || at(i, 'start')) || 0 : undefined, antes: s && at(s, 'before') != null ? +at(s, 'before') : undefined, despues: s && at(s, 'after') != null ? +at(s, 'after') : undefined, hoja: si(p, 'pageBreakBefore'), nivel: val(p, 'outlineLvl') != null ? +val(p, 'outlineLvl') : undefined, num: n ? val(n, 'numId') : undefined, ilvl: n ? +val(n, 'ilvl') || 0 : undefined }; };
  const juntar = (...os) => { const r = {}; for (const o of os) for (const k in o) if (o[k] !== undefined) r[k] = o[k]; return r; };
  const estilos = new Map();
  let normal = null, base = 11, pBase = {}, rBase = {};
  if (estilosX) {
    const dd = estilosX.getElementsByTagNameNS('*', 'docDefaults')[0];
    if (dd) { rBase = letra(dd.getElementsByTagNameNS('*', 'rPr')[0]); pBase = parrafo(dd.getElementsByTagNameNS('*', 'pPr')[0]); }
    for (const s of estilosX.getElementsByTagNameNS('*', 'style')) { const id = at(s, 'styleId'); estilos.set(id, { p: parrafo(hijo(s, 'pPr')), r: letra(hijo(s, 'rPr')), de: val(s, 'basedOn'), nombre: val(s, 'name') || '' }); if (at(s, 'type') === 'paragraph' && at(s, 'default') === '1') normal = id; }
  }
  const estilo = (id, n = 0) => { const e = estilos.get(id); if (!e || n > 12) return { p: {}, r: {}, nombre: '' }; const a = e.de ? estilo(e.de, n + 1) : { p: {}, r: {} }; return { p: juntar(a.p, e.p), r: juntar(a.r, e.r), nombre: e.nombre }; };
  base = juntar(rBase, estilo(normal).r).tam || 10;
  const listas = new Map(), cuentas = new Map();
  if (numX) {
    const abs = new Map([...numX.getElementsByTagNameNS('*', 'abstractNum')].map(a => [at(a, 'abstractNumId'), hijos(a, 'lvl').map(l => ({ f: val(l, 'numFmt'), t: val(l, 'lvlText') || '', ini: +val(l, 'start') || 1 }))]));
    for (const n of hijos(numX.documentElement, 'num')) listas.set(at(n, 'numId'), abs.get(val(n, 'abstractNumId')) || []);
  }
  const cifra = (n, f) => (/Letter/.test(f) ? String.fromCharCode((f[0] === 'u' ? 65 : 97) + (n - 1) % 26) : /Roman/.test(f) ? n : n);
  const marca = (id, nv) => {
    const l = listas.get(id), v = l && l[nv];
    if (!v || v.f === 'none') return '';
    if (v.f === 'bullet') return '•';
    const c = cuentas.get(id) || cuentas.set(id, []).get(id);
    c[nv] = c[nv] === undefined ? v.ini : c[nv] + 1; c.length = nv + 1;
    return v.t.replace(/%(\d)/g, (_, k) => cifra(c[k - 1] === undefined ? (l[k - 1] || {}).ini || 1 : c[k - 1], (l[k - 1] || {}).f || ''));
  };
  const notas = [];
  let titulo = '';
  const fotos = e => [...e.getElementsByTagNameNS('*', 'blip'), ...e.getElementsByTagNameNS('*', 'imagedata')].map(b => {
    const r = rel.get(at(b, 'embed') || at(b, 'id'));
    if (!r) return '';
    const x = b.closest ? [...e.getElementsByTagNameNS('*', 'extent')][0] : null, w = x ? +x.getAttribute('cx') / 12700 : 0; // de EMU a puntos
    return `<img src="${esc(unir('word/document.xml', r))}"${w ? ` style="width:${Math.min(100, Math.round(w / 468 * 100))}%"` : ''}>`;
  }).join('');
  const correr = (e, rP, estado) => { // lo que hay dentro de un párrafo
    let h = '';
    for (const x of e.children) {
      const n = x.localName;
      if (n === 'r') {
        const pr = hijo(x, 'rPr'), rs = pr && val(pr, 'rStyle'), l = juntar(rP, rs ? estilo(rs).r : {}, letra(pr));
        let s = '';
        for (const y of x.children) {
          const m = y.localName;
          if (m === 'fldChar') { const t = at(y, 'fldCharType'); if (t === 'begin') estado.campo = (estado.campo || 0) + 1; else if (t === 'separate') estado.ver = estado.campo; else if (t === 'end') { estado.campo--; estado.ver = 0; } continue; }
          if (estado.campo && estado.ver !== estado.campo) continue;
          if (m === 't') s += esc(y.textContent); else if (m === 'tab') s += ' &nbsp; '; else if (m === 'noBreakHyphen') s += '-';
          else if (m === 'br' || m === 'cr') { if (at(y, 'type') === 'page') { s += '\u0001'; } else s += '<br>'; }
          else if (m === 'lastRenderedPageBreak') continue;
          else if (m === 'drawing' || m === 'pict' || m === 'object') s += fotos(y) + cuadros(y);
          else if (m === 'AlternateContent') { const c = hijo(y, 'Choice') || hijo(y, 'Fallback'); if (c) s += fotos(c) + cuadros(c); }
          else if (m === 'footnoteReference' && notasX) { const id = at(y, 'id'), f = [...notasX.getElementsByTagNameNS('*', 'footnote')].find(q => at(q, 'id') === id); if (f) { notas.push(bloques(f)); s += `<sup>${notas.length}</sup>`; } }
          else if (m === 'sym') s += '•';
        }
        if (!s || l.oculto) continue;
        if (l.may) s = `<span style="text-transform:uppercase">${s}</span>`;
        if (l.alza === 'superscript') s = `<sup>${s}</sup>`; else if (l.alza === 'subscript') s = `<sub>${s}</sub>`;
        const st = [l.b && 'font-weight:bold', l.i && 'font-style:italic', (l.u || l.s) && `text-decoration:${l.u ? 'underline' : 'line-through'}`, l.tam && Math.abs(l.tam - base) > .4 && `font-size:${(l.tam / base).toFixed(2)}rem`, l.color && l.color !== '000000' && `color:#${l.color}`].filter(Boolean).join(';');
        h += st ? `<span style="${st}">${s}</span>` : s;
      } else if (/^(hyperlink|ins|smartTag|fldSimple|sdtContent|moveTo|dir|bdo)$/.test(n)) h += correr(x, rP, estado);
      else if (n === 'sdt') { const c = hijo(x, 'sdtContent'); if (c) h += correr(c, rP, estado); }
      else if (n === 'AlternateContent') { const c = hijo(x, 'Choice'); if (c) h += correr(c, rP, estado); }
      else if (n === 'oMath' || n === 'oMathPara') h += esc(x.textContent);
    }
    return h;
  };
  const cuadros = e => [...e.getElementsByTagNameNS('*', 'txbxContent')].filter(t => !t.parentElement.closest('txbxContent')).map(t => `</p>${bloques(t)}<p>`).join('');
  const bloques = e => {
    let h = '';
    const estado = {};
    for (const x of e.children) {
      if (x.localName === 'p') {
        const pr = hijo(x, 'pPr'), id = (pr && val(pr, 'pStyle')) || normal, es = estilo(id), p = juntar(pBase, es.p, parrafo(pr)), r = juntar(rBase, es.r);
        const cab = /^(heading|t[ií]tulo) ?([1-6])/i.exec(es.nombre), nivel = cab ? +cab[2] : /^(title|t[ií]tulo)$/i.test(es.nombre) ? 1 : p.nivel !== undefined && p.nivel < 6 ? p.nivel + 1 : 0;
        if (!titulo && /^(title|t[ií]tulo|puesto)$/i.test(es.nombre)) titulo = [...x.getElementsByTagNameNS('*', 't')].map(q => q.textContent).join('').trim();
        let s = correr(x, nivel ? { ...r, b: undefined, tam: undefined } : r, estado);
        const m = p.num && p.num !== '0' && s ? marca(p.num, p.ilvl || 0) : '';
        if (/<img/.test(s) && !s.replace(/<[^>]*>/g, '').trim()) { p.al = 'center'; p.sangria = 0; } // un dibujo solo va al centro
        const st = [p.al && `text-align:${{ both: 'justify', end: 'right', start: 'left', distribute: 'justify' }[p.al] || p.al}`, !m && p.sangria > 0 && !nivel && `text-indent:${Math.min(4, p.sangria / 20 / base).toFixed(2)}em`, !m && p.izq > 0 && `margin-left:${Math.min(5, p.izq / 20 / base).toFixed(2)}em`, m && !nivel && `margin-left:${1.6 + 1.4 * (p.ilvl || 0)}em;text-indent:0`, p.antes !== undefined && `margin-top:${Math.min(3, p.antes / 20 / base).toFixed(2)}em`, p.despues !== undefined && `margin-bottom:${Math.min(3, p.despues / 20 / base).toFixed(2)}em`].filter(Boolean).join(';');
        if (m) { const w = (m.length * .55 + .5).toFixed(2); s = nivel ? esc(m) + ' ' + s : `<span class="mb-marca"${m.length > 3 ? ` style="width:${w}em!important;margin-left:-${w}em!important"` : ''}>${esc(m)}</span>` + s; }
        const et = nivel ? 'h' + nivel : 'p', trozos = s.split('\u0001');
        trozos.forEach((t, i) => { const corta = i || (p.hoja && h); if (i && !t.replace(/<[^>]*>/g, '').trim() && !/<img/.test(t)) { h += '<div data-hoja=""></div>'; return; } h += `<${et}${st ? ` style="${st}"` : ''}${corta ? ' data-hoja=""' : ''}>${t || '&nbsp;'}</${et}>`; });
      } else if (x.localName === 'tbl') {
        h += '<table border="1" style="width:100%">' + hijos(x, 'tr').map(tr => '<tr>' + hijos(tr, 'tc').map(tc => { const q = hijo(tc, 'tcPr'), g = q && +val(q, 'gridSpan'), vm = q && hijo(q, 'vMerge'); return `<td${g > 1 ? ` colspan="${g}"` : ''}>${vm && at(vm, 'val') !== 'restart' ? '' : bloques(tc)}</td>`; }).join('') + '</tr>').join('') + '</table>';
      } else if (x.localName === 'sdt') { const c = hijo(x, 'sdtContent'); if (c) h += bloques(c); } else if (x.localName === 'ins') h += bloques(x);
    }
    return h;
  };
  let t = bloques(doc.getElementsByTagNameNS('*', 'body')[0]);
  if (notas.length) t += '<h2 data-hoja="">Notas</h2>' + notas.map((n, i) => n.replace(/<p([^>]*)>/, `<p$1><b>${i + 1}.</b> `)).join('');
  return { titulo, capitulos: porPartes(html(t), ['td{border:1px solid #999}td p{margin:0}'], async h => fotoBlob(await z.leer(h))) };
}

/* ---------- LibreOffice: ODT ---------- */
async function odt(z) {
  if (/manifest:encryption-data/.test(await z.texto('META-INF/manifest.xml') || '')) throw new Problema(CON_CLAVE);
  const doc = leerXml(await z.texto('content.xml') || ''), est = leerXml(await z.texto('styles.xml') || '');
  if (!doc) throw new Problema(MAL);
  const estilos = new Map(), listas = new Map();
  for (const d of [est, doc]) if (d) {
    for (const s of d.getElementsByTagNameNS('*', 'style')) {
      const t = hijo(s, 'text-properties'), p = hijo(s, 'paragraph-properties'), o = { de: at(s, 'parent-style-name'), hoja: at(p, 'break-before') === 'page', st: {} };
      const pon = (k, v) => { if (v) o.st[k] = v; };
      pon('font-weight', at(t, 'font-weight')); pon('font-style', at(t, 'font-style')); pon('font-size', at(t, 'font-size')); pon('color', at(t, 'color')); pon('text-transform', at(t, 'text-transform'));
      if (at(t, 'text-underline-style') && at(t, 'text-underline-style') !== 'none') pon('text-decoration', 'underline');
      if (/^super/.test(at(t, 'text-position') || '')) pon('vertical-align', 'super'); else if (/^sub/.test(at(t, 'text-position') || '')) pon('vertical-align', 'sub');
      pon('text-align', { start: 'left', end: 'right' }[at(p, 'text-align')] || at(p, 'text-align')); pon('text-indent', at(p, 'text-indent')); pon('margin-left', at(p, 'margin-left'));
      if (at(s, 'name')) estilos.set(at(s, 'name'), o);
    }
    for (const l of d.getElementsByTagNameNS('*', 'list-style')) listas.set(at(l, 'name'), !!hijo(l, 'list-level-style-number'));
  }
  const estilo = (n, k = 0) => { const e = estilos.get(n); return !e || k > 10 ? { st: {} } : { hoja: e.hoja, st: { ...(e.de ? estilo(e.de, k + 1).st : {}), ...e.st } }; };
  const base = parseFloat(estilo('Standard').st['font-size']) || 12;
  const css = s => Object.entries(s).map(([k, v]) => (k === 'font-size' ? (/pt$/.test(v) && Math.abs(parseFloat(v) - base) > .4 ? `font-size:${(parseFloat(v) / base).toFixed(2)}rem` : '') : `${k}:${v}`)).filter(Boolean).join(';').replace(/"/g, '');
  const notas = [];
  let titulo = '';
  const esTitulo = (n, k = 0) => /^(Title|Puesto|T(í|i|_c3_ad_|_ed_)tulo)$/i.test(n) || (k < 5 && estilos.has(n) && !!estilos.get(n).de && esTitulo(estilos.get(n).de, k + 1));
  const pasar = e => [...e.childNodes].map(x => {
    if (x.nodeType === 3) return esc(x.data);
    if (x.nodeType !== 1) return '';
    const n = x.localName, s = estilo(at(x, 'style-name'));
    switch (n) {
      case 'h': case 'p': { if (!titulo && esTitulo(at(x, 'style-name'))) titulo = x.textContent.trim(); const h = n === 'h' ? 'h' + Math.min(6, +at(x, 'outline-level') || 1) : 'p'; if (n === 'h') { delete s.st['font-size']; } return `<${h} style="${css(s.st)}"${s.hoja ? ' data-hoja=""' : ''}>${pasar(x) || '&nbsp;'}</${h}>`; }
      case 'span': return `<span style="${css(s.st)}">${pasar(x)}</span>`;
      case 's': return '&nbsp;'.repeat(Math.min(20, +at(x, 'c') || 1));
      case 'tab': return ' &nbsp; ';
      case 'line-break': return '<br>';
      case 'list': { const k = listas.get(at(x, 'style-name')) ? 'ol' : 'ul'; return `<${k}>${pasar(x)}</${k}>`; }
      case 'list-item': case 'list-header': return `<li>${pasar(x)}</li>`;
      case 'table': return `<table border="1" style="width:100%">${pasar(x)}</table>`;
      case 'table-row': return `<tr>${pasar(x)}</tr>`;
      case 'table-cell': return `<td${+at(x, 'number-columns-spanned') > 1 ? ` colspan="${at(x, 'number-columns-spanned')}"` : ''}>${pasar(x)}</td>`;
      case 'image': return at(x, 'href') && !(x.previousElementSibling && x.previousElementSibling.localName === 'image') ? `<img src="${esc(at(x, 'href'))}">` : '';
      case 'note': notas.push(pasar(hijo(x, 'note-body') || x)); return `<sup>${notas.length}</sup>`;
      case 'annotation': case 'tracked-changes': case 'sequence-decls': case 'forms': case 'title': case 'desc': return '';
      default: return pasar(x);
    }
  }).join('');
  let t = pasar(doc.getElementsByTagNameNS('*', 'text')[0] || doc.documentElement);
  if (notas.length) t += '<h2 data-hoja="">Notas</h2>' + notas.map((n, i) => n.replace(/<p([^>]*)>/, `<p$1><b>${i + 1}.</b> `)).join('');
  return { titulo, capitulos: porPartes(html(t), ['td{border:1px solid #999}td p{margin:0}'], async h => fotoBlob(await z.leer(h))) };
}

/* ---------- RTF ---------- */
function rtf(b) {
  const t = cadenaLarga(b), PAG = { 0: 1252, 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 1253, 162: 1254, 163: 1258, 177: 1255, 178: 1256, 186: 1257, 204: 1251, 238: 1250, 222: 874 };
  const FUERA = /^(fonttbl|colortbl|stylesheet|info|pict|object|header[lrf]?|footer[lrf]?|listtable|listoverridetable|rsidtbl|generator|themedata|colorschememapping|latentstyles|datastore|fldinst|xmlnstbl|mmathPr|bkmkstart|bkmkend|filetbl|revtbl|nonshppict|pntext|listtext|pntxta|pntxtb|ftnsep|ftnsepc|aftnsep|aftnsepc|template|wgrffmtfilter|objdata|panose|falt|shpinst|sp|picprop|blipuid)$/;
  let cp = 1252, uc = 1, fuente = 0, h = '', p = '', bytes = [], enFila = false, fila = [], fotos = [], base = 24;
  let e = { b: 0, i: 0, ul: 0, fs: 24, al: '', sup: '', sangria: 0, f: 0, fuera: '', nivel: 9 };
  const pila = [], letras = new Map(), dec = new Map();
  const letrasDe = () => { const c = letras.get(e.f) || cp; if (!dec.has(c)) { try { dec.set(c, new TextDecoder(typeof c === 'number' ? 'windows-' + c : c)); } catch (x) { dec.set(c, new TextDecoder('windows-1252')); } } return dec.get(c); };
  const soltar = () => { if (bytes.length) { const s = letrasDe().decode(new Uint8Array(bytes)); bytes = []; poner(esc(s)); } };
  const poner = s => {
    if (!s) return;
    const st = [e.b && 'font-weight:bold', e.i && 'font-style:italic', e.ul && 'text-decoration:underline', e.sup && `vertical-align:${e.sup};font-size:.7em`, !e.sup && Math.abs(e.fs - base) > 1 && `font-size:${(e.fs / base).toFixed(2)}rem`].filter(Boolean).join(';');
    p += st ? `<span style="${st}">${s}</span>` : s;
  };
  const parrafo = (hoja) => { soltar(); const v = p.trim() && vin.slice(0, 8), a = v ? Math.max(1.5, v.length * .55 + .5).toFixed(2) : 0; vin = ''; if (v) p = `<span class="mb-marca" style="width:${a}em!important;margin-left:-${a}em!important">${/^[\uF000-\uF0FF·]$/.test(v) ? '•' : esc(v)}</span>` + p; const et = e.nivel < 3 && p.replace(/<[^>]*>/g, '').trim() ? 'h' + (e.nivel + 1) : 'p'; if (p.trim() || !enFila) h += `<${et} style="${e.al ? 'text-align:' + e.al + ';' : ''}${v ? 'margin-left:1.6em!important;text-indent:0;' : e.sangria > 100 ? `text-indent:${Math.min(4, e.sangria / 10 / base).toFixed(2)}em;` : ''}${et === 'p' ? 'margin-top:.2em;margin-bottom:.2em' : ''}">${p || '&nbsp;'}</${et}>`; p = ''; if (hoja) h += '<div data-hoja=""></div>'; };
  const mb = /\\fs(\d+)/g, cuenta = new Map();
  for (const m of t.matchAll(mb)) cuenta.set(m[1], (cuenta.get(m[1]) || 0) + 1);
  if (cuenta.size) base = +[...cuenta].sort((x, y) => y[1] - x[1])[0][0] || 24;
  let vin = ''; const esVin = () => e.fuera === 'pntext' || e.fuera === 'listtext'; // el punto o el número de una lista
  let foto = null, tablaLetras = false, saltar = 0, ultFuente = 0;
  const re = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|([^\\{}]+)/gi;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    if (m[5] === '{') { soltar(); pila.push({ ...e }); continue; }
    if (m[5] === '}') {
      soltar();
      if (foto && foto.nivel === pila.length) { const hex = foto.hex.join('').replace(/[^0-9a-f]/gi, ''), x = foto.bin || new Uint8Array(hex.length >> 1).map((_, i) => parseInt(hex.substr(i * 2, 2), 16)), f = fotoBlob(x); if (f) { fotos.push(f); poner(`<img src="${fotos.length - 1}">`); } foto = null; }
      e = pila.pop() || e;
      if (!pila.length) break;
      tablaLetras = e.fuera === 'fonttbl';
      continue;
    }
    if (m[1]) {
      const c = m[1], n = m[2] === undefined ? null : +m[2];
      if (c === 'bin' && n > 0) { if (foto) foto.bin = b.subarray(re.lastIndex, re.lastIndex + n); re.lastIndex += n; continue; }
      if (FUERA.test(c)) { if (c === 'pict' && (!e.fuera || e.fuera === 'shppict')) { soltar(); foto = { nivel: pila.length, hex: [] }; } e.fuera = e.fuera && e.fuera !== 'shppict' ? e.fuera : c; tablaLetras = e.fuera === 'fonttbl'; continue; }
      if (tablaLetras) { if (c === 'f') ultFuente = n; else if (c === 'fcharset' && PAG[n]) letras.set(ultFuente, n === 0 ? cp : PAG[n]); continue; }
      if (e.fuera && e.fuera !== 'shppict') continue;
      if (c !== 'u') soltar();
      switch (c) {
        case 'ansicpg': cp = n || 1252; break;
        case 'uc': uc = n; break;
        case 'u': soltar(); poner(esc(String.fromCharCode(n < 0 ? n + 65536 : n))); saltar = uc; break;
        case 'par': case 'sect': parrafo(); break;
        case 'page': parrafo(true); break;
        case 'line': poner('<br>'); break;
        case 'tab': poner(' &nbsp; '); break;
        case 'cell': fila.push(p); p = ''; break;
        case 'row': h += `<table border="1" style="width:100%"><tr>${fila.map(x => `<td>${x}</td>`).join('')}</tr></table>`; fila = []; enFila = false; break;
        case 'trowd': enFila = true; break;
        case 'pard': e.al = ''; e.sangria = 0; e.nivel = 9; break;
        case 'outlinelevel': e.nivel = n; break;
        case 'plain': e.b = e.i = e.ul = 0; e.sup = ''; e.fs = base; break;
        case 'b': case 'i': case 'ul': e[c] = n === 0 ? 0 : 1; break;
        case 'ulnone': e.ul = 0; break;
        case 'super': e.sup = 'super'; break;
        case 'sub': e.sup = 'sub'; break;
        case 'nosupersub': e.sup = ''; break;
        case 'fs': e.fs = n || base; break;
        case 'f': e.f = n; break;
        case 'fi': e.sangria = n; break;
        case 'qc': e.al = 'center'; break;
        case 'qr': e.al = 'right'; break;
        case 'qj': e.al = 'justify'; break;
        case 'ql': e.al = 'left'; break;
        case 'emdash': poner('—'); break; case 'endash': poner('–'); break; case 'bullet': poner('•'); break;
        case 'lquote': poner('‘'); break; case 'rquote': poner('’'); break; case 'ldblquote': poner('“'); break; case 'rdblquote': poner('”'); break;
      }
      continue;
    }
    if (m[3]) { if (saltar > 0) { saltar--; continue; } if (!e.fuera) bytes.push(parseInt(m[3], 16)); else if (esVin()) vin = '•'; continue; }
    if (m[4]) {
      if (m[4] === '*') { const s = /^\\([a-z]+)/i.exec(t.slice(re.lastIndex, re.lastIndex + 40)); if (s && !/^(shppict|fldrslt|cs|ud)$/.test(s[1])) e.fuera = e.fuera || s[1]; else if (s && s[1] === 'shppict') e.fuera = 'shppict'; continue; }
      if (e.fuera) continue;
      if (m[4] === '~') { soltar(); poner('&nbsp;'); } else if (m[4] === '_') { soltar(); poner('-'); } else if (m[4] === '\n' || m[4] === '\r') parrafo(); else if (/[\\{}]/.test(m[4])) bytes.push(m[4].charCodeAt(0));
      continue;
    }
    let s = m[6].replace(/[\r\n]/g, '');
    if (foto) { if (pila.length === foto.nivel) foto.hex.push(s); continue; }
    if (esVin()) { vin += (m[6] || '').trim(); continue; }
    if (e.fuera) continue;
    if (saltar > 0) { const k = Math.min(saltar, s.length); s = s.slice(k); saltar -= k; }
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
  }
  soltar();
  if (p) parrafo();
  return { capitulos: porPartes(html(h.replace(/<\/table><table[^>]*>/g, '')), ['td{border:1px solid #999}'], async r => fotos[+r]) };
}

/* ---------- Word de antes: DOC. Se saca el texto; las fotos y las letras de colores no. ---------- */
function doc(b) {
  const d = new DataView(b.buffer, b.byteOffset, b.length), S = 1 << d.getUint16(30, true), sect = n => (n + 1) * S;
  const fat = [], cadenaFat = [];
  for (let i = 0; i < 109; i++) { const x = d.getUint32(76 + i * 4, true); if (x < 0xFFFFFFFA) cadenaFat.push(x); }
  for (let x = d.getUint32(68, true), k = 0; x < 0xFFFFFFFA && k < 4000; k++) { const a = sect(x); for (let i = 0; i < S / 4 - 1; i++) { const y = d.getUint32(a + i * 4, true); if (y < 0xFFFFFFFA) cadenaFat.push(y); } x = d.getUint32(a + S - 4, true); }
  for (const x of cadenaFat) for (let i = 0; i < S / 4; i++) fat.push(sect(x) + i * 4 + 4 <= b.length ? d.getUint32(sect(x) + i * 4, true) : 0xFFFFFFFF);
  const seguir = (n, tabla, tam, de) => { const p = []; for (let k = 0; n < 0xFFFFFFFA && k < 2e6; k++) { p.push(de(n)); n = tabla[n]; if (n === undefined) break; } const r = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let q = 0; for (const x of p) { r.set(x, q); q += x.length; } return tam === undefined ? r : r.subarray(0, tam); };
  const grande = (n, tam) => seguir(n, fat, tam, x => b.subarray(sect(x), sect(x) + S));
  const dir = grande(d.getUint32(48, true)), dd = new DataView(dir.buffer, dir.byteOffset, dir.length), archivos = new Map();
  let raiz = null;
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    const n = dd.getUint16(p + 64, true), nombre = new TextDecoder('utf-16le').decode(dir.subarray(p, p + Math.max(0, n - 2))), x = { ini: dd.getUint32(p + 116, true), tam: dd.getUint32(p + 120, true) };
    if (dir[p + 66] === 5) raiz = x; else if (dir[p + 66] === 2) archivos.set(nombre, x);
  }
  const miniFat = (() => { const m = grande(d.getUint32(60, true)); const v = new DataView(m.buffer, m.byteOffset, m.length); return Array.from({ length: m.length >> 2 }, (_, i) => v.getUint32(i * 4, true)); })();
  const mini = raiz ? grande(raiz.ini, raiz.tam) : null;
  const abrir = n => { const x = archivos.get(n); if (!x) return null; return x.tam < 4096 ? seguir(x.ini, miniFat, x.tam, k => mini.subarray(k * 64, k * 64 + 64)) : grande(x.ini, x.tam); };
  const w = abrir('WordDocument');
  if (!w) throw new Problema(RARO);
  const v = new DataView(w.buffer, w.byteOffset, w.length), marcas = v.getUint16(10, true);
  if (marcas & 0x100) throw new Problema(CON_CLAVE);
  const tabla = abrir(marcas & 0x200 ? '1Table' : '0Table'), hay = v.getUint32(0x4C, true);
  if (!tabla) throw new Problema(MAL);
  const tv = new DataView(tabla.buffer, tabla.byteOffset, tabla.length);
  let q = v.getUint32(0x1A2, true);
  const fin = q + v.getUint32(0x1A6, true);
  while (q < fin && tabla[q] === 1) q += 3 + tv.getUint16(q + 1, true);
  if (tabla[q] !== 2) throw new Problema(MAL);
  const largo = tv.getUint32(q + 1, true), n = (largo - 4) / 12, a = q + 5;
  let t = '';
  const L = new TextDecoder('windows-1252'), U = new TextDecoder('utf-16le');
  for (let i = 0; i < n && t.length < hay; i++) {
    const c = tv.getUint32(a + (i + 1) * 4, true) - tv.getUint32(a + i * 4, true), fc = tv.getUint32(a + (n + 1) * 4 + i * 8 + 2, true), pos = fc & 0x3FFFFFFF;
    t += fc & 0x40000000 ? L.decode(w.subarray(pos >> 1, (pos >> 1) + c)) : U.decode(w.subarray(pos, pos + c * 2));
  }
  t = t.slice(0, hay);
  for (let k = 0; k < 6 && /\x13/.test(t); k++) t = t.replace(/\x13[^\x13\x14\x15]*\x14([^\x13\x15]*)\x15/g, '$1').replace(/\x13[^\x13\x14\x15]*\x15/g, '');
  t = t.replace(/[\x01-\x06\x08\x0E-\x1D\x1F]/g, '').replace(/\x1E/g, '-');
  let h = '';
  for (const pag of t.split('\x0C')) {
    if (h) h += '<div data-hoja=""></div>';
    for (const p of pag.split('\r')) {
      const s = p.replace(/\x07+$/, '').replace(/\x07/g, ' · ').replace(/\x0B/g, '\n').trim();
      h += !s ? '<p>&nbsp;</p>' : TITULO.test(s) ? `<h1>${esc(s)}</h1>` : `<p>${esc(s).replace(/\n/g, '<br>')}</p>`;
    }
  }
  return { capitulos: porPartes(html(h), [], async () => null) };
}

/* ---------- cómics ---------- */
function comic(nombres, leer, info) {
  const fotos = nombres.filter(n => FOTO.test(n) && !/(^|\/)(__MACOSX|\.(?!\/))/.test(n)).sort(orden);
  if (!fotos.length) throw new Problema(VACIO);
  const x = info && leerXml(info), serie = x ? texto1(x, 'Series') : '', num = x ? texto1(x, 'Number') : '';
  return { titulo: x ? texto1(x, 'Title') && serie ? `${serie}${num ? ' ' + num : ''}: ${texto1(x, 'Title')}` : texto1(x, 'Title') || (serie ? `${serie}${num ? ' ' + num : ''}` : '') : '', autor: x ? texto1(x, 'Writer') : '', manga: x ? /RightToLeft/.test(texto1(x, 'Manga')) : false, laminas: fotos.map(n => async () => { const b = await leer(n); return b && fotoBlob(b); }) };
}
/* RAR, 7z y TAR: los abre libarchive, en un obrero aparte. */
async function empacado(o, nombre) {
  if (o.tamano > 6e8) throw new Problema('es demasiado grande para abrirlo en este aparato');
  const { Archive } = await import('./archivos.js');
  Archive.init({ getWorker: () => new Worker(new URL('archivos-obrero.js', import.meta.url), { type: 'module' }) });
  const archivo = new File([await o.leer(0, o.tamano)], nombre), tarde = ms => new Promise((_, no) => setTimeout(() => no(new Problema(MAL)), ms));
  const a = await Promise.race([Archive.open(archivo), tarde(60000)]);
  try {
    if (await a.hasEncryptedData()) throw new Problema(CON_CLAVE);
    const lista = (await a.getFilesArray()).map(x => ({ n: (x.path || '') + x.file.name, f: x.file })).filter(x => x.f && x.f.extract);
    if (!lista.length) throw new Problema(CON_CLAVE); // ni los nombres se pueden ver
    const por = new Map(lista.map(x => [x.n, x.f])), bytes = async n => new Uint8Array(await (await por.get(n).extract()).arrayBuffer());
    let todos = null;
    const cab = await o.leer(0, 6), siete = cab[0] === 0x37 && cab[1] === 0x7A; // en 7z todo va en un solo bloque: sacarlos uno por uno tardaría muchísimo
    const leer = async n => {
      if (siete) {
        if (!todos) { todos = new Map(); const m = (x, r) => { for (const k of Object.keys(x)) if (x[k] instanceof File) todos.set(r + k, x[k]); else if (x[k]) m(x[k], r + k + '/'); }; m(await a.extractFiles(), ''); }
        return todos.has(n) ? new Uint8Array(await todos.get(n).arrayBuffer()) : null;
      }
      return bytes(n);
    };
    const l = await deCarpeta([...por.keys()], leer);
    l.cerrar = () => a.close();
    return l;
  } catch (e) { a.close(); throw e; }
}
/* Un ZIP o un RAR cualquiera: un cómic, una página guardada o un libro metido adentro. */
async function deCarpeta(nombres, leer) {
  const buenos = nombres.filter(n => !/(^|\/)(__MACOSX|\.(?!\/))/.test(n)), fotos = buenos.filter(n => FOTO.test(n));
  const web = buenos.find(n => /(^|\/)index\.x?html?$/i.test(n)) || buenos.find(n => /\.x?html?$/i.test(n));
  const libro = buenos.filter(n => /\.(pdf|epub|mobi|azw3?|prc|fb2|cb[zrt7]|docx?|odt|rtf|txt)$/i.test(n)).sort((a, b) => (/\.txt$/i.test(a) ? 1 : 0) - (/\.txt$/i.test(b) ? 1 : 0) || orden(a, b))[0];
  if (libro && !/\.txt$/i.test(libro)) { const b = await leer(libro); return { ...(await abrirLibro(deBytes(b), libro.split('/').pop())), nombre: libro.split('/').pop() }; }
  if (web && fotos.length < 400) {
    const d = html(decodificar(await leer(web))), de = new Map(buenos.map(n => [n.toLowerCase(), n]));
    const traer = async h => { let r = unir(web, h); try { r = decodeURIComponent(r); } catch (e) { /* igual */ } const n = de.get(r.toLowerCase()); return n ? leer(n) : null; };
    for (const l of d.querySelectorAll('link[rel=stylesheet]')) { const b = await traer(l.getAttribute('href') || ''); if (b) { const s = d.createElement('style'); s.textContent = decodificar(b); l.replaceWith(s); } }
    return deHtml(d, async h => fotoBlob(await traer(h)));
  }
  const info = buenos.find(n => /(^|\/)ComicInfo\.xml$/i.test(n));
  if (fotos.length) return comic(buenos, leer, info ? await leer(info) : null);
  if (libro) return { ...(await abrirLibro(deBytes(await leer(libro)), libro)), nombre: libro.split('/').pop() };
  throw new Problema(VACIO);
}
const deBytes = b => ({ tamano: b.length, leer: async (x, y) => b.subarray(x, y) });

/* ---------- ¿qué es este archivo? Se mira por dentro: muchos llegan con el nombre cambiado. ---------- */
export async function abrirLibro(o, nombre) {
  const ext = (/\.([a-z0-9]{1,8})$/i.exec(nombre) || [])[1] || '', e = ext.toLowerCase();
  if (!(o.tamano > 0)) throw new Problema('el archivo está vacío');
  const b = await o.leer(0, Math.min(o.tamano, 4096)), c = cadena(b), todo = () => o.leer(0, o.tamano);
  if (c.slice(0, 1024).includes('%PDF-')) return { pdf: await todo() };
  if (c.startsWith('PK\x03\x04') || c.startsWith('PK\x05\x06')) {
    const z = await Zip.abrir(o), tipo = z.tiene('mimetype') ? await z.texto('mimetype') : '';
    if (/epub/.test(tipo) || z.tiene('META-INF/container.xml')) return epub(z);
    if (z.tiene('word/document.xml')) return docx(z);
    if (/opendocument\.text/.test(tipo) || (e === 'odt' && z.tiene('content.xml'))) return odt(z);
    if (z.tiene('[Content_Types].xml') || /opendocument/.test(tipo)) throw new Problema(RARO);
    return deCarpeta(z.nombres, n => z.leer(n));
  }
  const m60 = c.slice(60, 68);
  if (m60 === 'BOOKMOBI') return kindle(o);
  if (m60 === 'TEXtREAd') return palm(o);
  if (c.startsWith('\xEADRMION\xEE') || c.startsWith('CONT\x02') || c.startsWith('TPZ')) throw new Problema(PROTEGIDO);
  if (c.startsWith('Rar!') || c.startsWith('7z\xBC\xAF') || c.slice(257, 262) === 'ustar') return empacado(o, nombre);
  if (c.startsWith('{\\rtf')) return rtf(await todo());
  if (c.startsWith('\xD0\xCF\x11\xE0')) return doc(await todo());
  if (tipoDeFoto(b) && !/svg/.test(tipoDeFoto(b))) { const f = await todo(); return { laminas: [async () => fotoBlob(f)] }; }
  if (c.startsWith('AT&TFORM')) throw new Problema('los archivos DjVu no se pueden leer aquí; busca el mismo libro en PDF o EPUB');
  if (/^(ITSF|ITOLITLS|L\0R\0F\0)/.test(c)) throw new Problema('es un formato muy viejo; busca el mismo libro en PDF o EPUB');
  if (/<(\w+:)?fulfillmentToken/.test(c)) throw new Problema('no es el libro, es solo el permiso para descargarlo');
  if (o.tamano > 6e7) throw new Problema(RARO);
  // Lo que queda es texto, o no es un libro.
  const utf16 = (b[0] === 0xFF && b[1] === 0xFE) || (b[0] === 0xFE && b[1] === 0xFF);
  let raros = 0, ceros = 0;
  for (const x of b) { if (!x) ceros++; else if (x < 9 || (x > 13 && x < 32 && x !== 27)) raros++; }
  if (!utf16 && (raros > b.length * .02 || (ceros && ceros < b.length * .2))) throw new Problema(RARO);
  const t = decodificar(await todo()), ini = t.slice(0, 4000).replace(/^\uFEFF/, '').trimStart();
  if (/<FictionBook/i.test(ini)) return fb2(t);
  if (/^(From:|MIME-Version:|Content-Type:|Snapshot-Content)/im.test(ini.slice(0, 600)) && /multipart\/related|text\/html/i.test(ini)) return mht(await todo());
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype html|<html|<head|<body)/i.test(ini) || /^x?html?$/.test(e)) return deHtml(html(t.replace(/<\?xml[^>]*\?>/, '')), async () => null);
  if (/^(md|markdown|mkd)$/.test(e)) return deMarkdown(t);
  if (/^(json|js|css|csv|xml|ics|vcf|srt|log|ini|bat|ps1|py|java|sql)$/.test(e) || /^<\?xml/.test(ini)) throw new Problema(RARO);
  return deTexto(t);
}
