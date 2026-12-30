/* ---------------------------------------------------------
   ACOMODAR EL LIBRO EN HOJAS
   El propio navegador acomoda el capítulo en columnas del tamaño de una hoja, dentro de un marco cerrado
   (sin programas y sin internet), y de ahí se copia al PDF dónde quedó cada palabra, cada dibujo y cada raya.
   --------------------------------------------------------- */
import { Fuente, num, hex4 } from './pdf.js';

export const ANCHO = 360, LADO = 34, ARRIBA = 40, ABAJO = 50, HUECO = 40, LETRA = 13.5;
const K = 4; // se acomoda en grande y se mide en chico: hay navegadores que redondean las medidas a puntos enteros
export const respiro = () => new Promise(r => setTimeout(r));
const espera = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);
const URL_AQUI = new URL('./', import.meta.url).href;

let letras = null;
export function cargarLetras() {
  if (!letras) {
    letras = Promise.all([['libro', 'Literata'], ['libro-n', 'Literata-Bold'], ['libro-c', 'Literata-Italic'], ['libro-nc', 'Literata-BoldItalic'], ['maquina', 'Cousine']].map(async ([a, n]) => {
      const r = await fetch(URL_AQUI + a + '.ttf');
      if (!r.ok) throw new Error('no se pudo abrir la letra');
      return { bytes: new Uint8Array(await r.arrayBuffer()), nombre: n };
    }));
    letras.catch(() => { letras = null; });
  }
  return letras;
}

/* ---------- las reglas de estilo del libro: solo las que sirven para leer ---------- */
const SIRVEN = /^(font-(style|weight|size)|text-(align|indent|transform|decoration-line)|margin-(top|right|bottom|left)|padding-(top|right|bottom|left)|border-(top|right|bottom|left)-(width|style|color)|display|float|clear|vertical-align|white-space(-collapse)?|list-style-(type|position)|width|max-width|color|break-(before|after|inside)|page-break-(before|after|inside)|text-wrap(-mode)?|border-(collapse|spacing)|visibility)$/;
const PALABRAS = { 'xx-small': '.56rem', 'x-small': '.63rem', small: '.82rem', medium: '1rem', large: '1.13rem', 'x-large': '1.5rem', 'xx-large': '2rem' };
const A_PX = { px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 37.8, mm: 3.78 };
const enRem = v => v.replace(/(-?\d*\.?\d+)(px|pt|pc|in|cm|mm)\b/g, (_, n, u) => (n * A_PX[u] / 16).toFixed(3) + 'rem');
function limpiarEstilo(s) {
  let sale = '';
  for (let i = 0; i < s.length; i++) {
    const p = s[i];
    let v = s.getPropertyValue(p);
    if (!v) continue;
    if (p === 'font-family') { if (/mono|courier|consol|typewriter/i.test(v)) sale += 'font-family:MBMaquina;'; continue; }
    if (!SIRVEN.test(p)) continue;
    if (/break-(before|after)$/.test(p)) { if (/always|page|left|right|recto|verso|column/.test(v)) v = 'column'; else if (!/avoid/.test(v)) continue; sale += `${p.replace('page-', '')}:${v};`; continue; }
    if (p === 'font-size' && PALABRAS[v]) v = PALABRAS[v];
    else v = enRem(v);
    sale += `${p}:${v}${s.getPropertyPriority(p) ? '!important' : ''};`;
  }
  return sale;
}
function limpiarReglas(hoja) {
  const reglas = hoja.cssRules;
  for (let i = reglas.length - 1; i >= 0; i--) {
    const r = reglas[i];
    if (r.selectorText !== undefined && r.style) r.style.cssText = limpiarEstilo(r.style);
    else if (r.cssRules && r.media !== undefined) limpiarReglas(r);
    else hoja.deleteRule(i);
  }
}

const BASE = `
html{font:${LETRA * K}px/1.45 MBLibro,serif;color:#000}
body{text-align:justify;-webkit-hyphens:auto;hyphens:auto}
p{margin:.5em 0}
h1,h2,h3,h4,h5,h6{line-height:1.25;margin:1em 0 .6em;text-indent:0;text-align:center}
h1{font-size:1.6em}h2{font-size:1.35em}h3{font-size:1.18em}h4,h5,h6{font-size:1em}
blockquote{margin:.8em 1.4em}
ul,ol{margin:.5em 0;padding-left:1.6em}
dd{margin-left:1.4em}
table{border-collapse:collapse;margin:.8em auto;text-align:left;font-size:.88em}
td,th{padding:.25em .4em;vertical-align:top}
table[border]{border:0!important}table[border] td,table[border] th{border:.05rem solid #999!important}
pre,code,kbd,samp,tt{font-family:MBMaquina;font-size:.8em;text-align:left}
sup,sub{font-size:.7em;line-height:0}
figure{margin:.8em 0;text-align:center}
figcaption{font-size:.85em;text-indent:0}
`;
const FORZADO = (w, h) => `
html{box-sizing:border-box;width:${w}px!important;height:${h}px!important;margin:0!important;padding:0!important;border:0!important;overflow:hidden!important;
 -webkit-column-width:${w}px;column-width:${w}px;-webkit-column-gap:${HUECO * K}px;column-gap:${HUECO * K}px;-webkit-column-fill:auto;column-fill:auto;background:none!important}
body{margin:0!important;padding:0!important;border:0!important;width:auto!important;max-width:none!important;height:auto!important;font-size:1rem!important;float:none!important;display:block!important;column-count:auto!important}
*{-webkit-text-size-adjust:none!important;text-size-adjust:none!important;font-kerning:none!important;font-variant-ligatures:none!important;font-variant-caps:normal!important;font-feature-settings:normal!important;
 text-rendering:geometricPrecision!important;letter-spacing:0!important;word-spacing:0!important;position:static!important;transform:none!important;animation:none!important;transition:none!important;
 overflow-wrap:break-word;orphans:2;widows:2;min-width:0!important;max-height:none;line-break:auto}
div,p,section,article,blockquote,li,ul,ol,table,h1,h2,h3,h4,h5,h6,figure,span,a{height:auto!important}
div,p,section,article,blockquote,li,ul,ol,table,figure{max-width:100%!important}
h1,h2,h3,h4,h5,h6{break-after:avoid;break-inside:avoid;-webkit-hyphens:none!important;hyphens:none!important}
h1,h2,h3,h4,h5,h6,th{font-weight:bold}
img,svg{max-width:100%!important;max-height:${Math.floor(h * 0.97)}px!important;object-fit:contain!important;break-inside:avoid}
img:not([width]):not([style*=width]){height:auto}
figure,tr{break-inside:avoid}
pre{white-space:pre-wrap!important;overflow-wrap:anywhere}
hr{border:0!important;border-top:.06rem solid #777!important;width:35%!important;margin:1.2em auto!important;height:0!important}
a{color:inherit!important;text-decoration:none!important}
q::before,q::after{content:none!important}
.mb-marca{display:inline-block!important;margin-left:-1.5em!important;width:1.5em!important;text-indent:0!important;text-align:left!important;white-space:nowrap!important}
`;
const FUERA = 'script,style,link,meta,base,title,iframe,object,embed,video,audio,source,track,noscript,template,input,button,select,textarea,form>label,rt,rp';

/* ---------- el marco ---------- */
export class Papel {
  constructor(pdf) {
    this.pdf = pdf;
    this.fotos = new Map(); // dirección → foto ya puesta en el PDF
    this.numero = 0;
    this.W = ANCHO;
    this.H = 600;
    this.escala = 1;
    this.malas = 0;
  }
  async abrir(idioma) {
    this.idioma = /^[a-z]{2,3}\b/i.test(idioma || '') ? idioma.slice(0, 2).toLowerCase() : 'es';
    const m = this.marco = document.createElement('iframe');
    m.setAttribute('sandbox', 'allow-same-origin'); // sin permiso para programas: el libro es un archivo de afuera
    m.setAttribute('aria-hidden', 'true');
    m.setAttribute('scrolling', 'no');
    m.style.cssText = `position:fixed;left:-20000px;top:0;border:0;width:${ANCHO}px;height:600px;pointer-events:none`;
    // Y sin internet: solo ve lo que viene dentro del propio libro.
    m.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src blob: data:; style-src 'unsafe-inline'; font-src blob: data:"></head><body></body></html>`;
    const listo = new Promise(r => { m.onload = r; });
    document.body.appendChild(m);
    await listo;
    this.doc = m.contentDocument;
    this.fuentes = (await cargarLetras()).map(l => new Fuente(l.bytes, l.nombre));
    const F = m.contentWindow.FontFace, poner = async (familia, i, weight, style) => {
      const f = new F(familia, this.fuentes[i].bytes.slice().buffer, { weight, style });
      await f.load();
      this.doc.fonts.add(f);
    };
    await Promise.all([poner('MBLibro', 0, '400', 'normal'), poner('MBLibro', 1, '700', 'normal'), poner('MBLibro', 2, '400', 'italic'), poner('MBLibro', 3, '700', 'italic'), poner('MBMaquina', 4, '400', 'normal')]);
  }
  cerrar() { if (this.marco) this.marco.remove(); this.marco = null; }

  /* La hoja toma la forma de la portada, para que la tape completa. */
  formaDe(foto) {
    if (foto) this.H = Math.round(Math.max(1.4, Math.min(1.67, foto.h / foto.w)) * ANCHO);
  }

  /* ---------- fotos ---------- */
  async foto(clave, dar, tope = 1600) {
    if (this.fotos.has(clave)) return this.fotos.get(clave);
    const p = (async () => {
      const blob = await dar();
      if (!blob) return null;
      return ponerFoto(this.pdf, blob, tope);
    })().catch(e => { console.warn('dibujo', e); return null; });
    this.fotos.set(clave, p);
    return p;
  }

  /* ---------- un capítulo ----------
     cap: { doc, css: [textos], recurso: async dirección → Blob, fijo: {w,h} } */
  async capitulo(cap, avance) {
    const d = this.doc, dir = new Map(); // dirección del libro → dirección dentro del marco
    this.capa = null;
    const traer = async h => {
      if (!h || /^(https?:|\/\/|file:|about:)/i.test(h)) return null;
      if (!dir.has(h)) {
        dir.set(h, (async () => {
          const b = /^data:/i.test(h) ? await (await fetch(h)).blob() : await cap.recurso(h);
          return b ? { url: URL.createObjectURL(b), blob: b } : null;
        })().catch(() => null));
      }
      return dir.get(h);
    };
    try {
      await this.vestir(cap, traer);
      if (cap.fijo) return await this.copiarFijo(cap);
      return await this.copiar(avance);
    } finally {
      for (const p of dir.values()) p.then(x => { if (x) URL.revokeObjectURL(x.url); });
      this.porUrl = null;
      d.body.textContent = '';
      for (const s of d.head.querySelectorAll('style')) s.remove();
    }
  }

  async vestir(cap, traer) {
    const d = this.doc, w = cap.fijo ? cap.fijo.w : (this.W - LADO * 2) * K, h = cap.fijo ? cap.fijo.h : (this.H - ARRIBA - ABAJO) * K;
    this.w = w; this.h = h;
    this.marco.style.width = w + 'px';
    this.marco.style.height = h + 'px';
    const estilo = t => { const s = d.createElement('style'); s.textContent = t; d.head.appendChild(s); return s; };
    if (!cap.fijo) estilo(BASE);
    else estilo(`html{font-family:MBLibro,serif;width:${w}px;height:${h}px;overflow:hidden}body{margin:0}*{-webkit-text-size-adjust:none!important;text-size-adjust:none!important}`);
    this.porUrl = new Map();
    for (let t of cap.css || []) {
      t = t.replace(/@charset[^;]*;/gi, '').replace(/@import[^;]*;/gi, '').replace(/<!--|-->/g, '');
      if (!cap.fijo) { const s = estilo(t); try { limpiarReglas(s.sheet); } catch (e) { s.remove(); } continue; }
      const dirs = [...new Set([...t.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)].map(m => m[2]))];
      const cambio = new Map();
      for (const u of dirs) { const x = await traer(u); cambio.set(u, x ? x.url : ''); if (x) this.porUrl.set(x.url, x.blob); }
      estilo(t.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_, c, u) => `url("${cambio.get(u)}")`));
    }
    if (!cap.fijo) {
      estilo(FORZADO(w, h));
      d.documentElement.style.fontSize = LETRA * K * this.escala + 'px';
    } else d.documentElement.style.fontSize = '';

    // El contenido, sin nada que no sea para leer.
    const suyo = cap.doc.body || cap.doc.querySelector('body') || cap.doc.documentElement, b = d.body;
    for (const a of [...b.attributes]) b.removeAttribute(a.name);
    for (const a of ['class', 'id', 'dir', 'style']) if (suyo.getAttribute && suyo.getAttribute(a)) b.setAttribute(a, suyo.getAttribute(a));
    d.documentElement.lang = this.idioma;
    d.documentElement.className = (cap.doc.documentElement.getAttribute && cap.doc.documentElement.getAttribute('class')) || '';
    // Las fotos se apagan antes de pasar al marco, para que no las busque por su cuenta.
    for (const i of suyo.querySelectorAll('img[src]')) { i.setAttribute('data-src', i.getAttribute('src')); i.removeAttribute('src'); }
    const nuevo = d.createDocumentFragment();
    for (const n of [...suyo.childNodes]) nuevo.appendChild(d.importNode(n, true));
    for (const n of nuevo.querySelectorAll(FUERA)) n.remove();
    if (!cap.fijo) {
      for (const e of [...nuevo.querySelectorAll('[style]'), b]) if (e.style) e.style.cssText = limpiarEstilo(e.style);
      for (const e of nuevo.querySelectorAll('font')) {
        const t = e.getAttribute('size');
        e.removeAttribute('face');
        if (t) { const n = /^[+-]/.test(t) ? 3 + +t : +t; e.style.fontSize = ([0, .7, .85, 1, 1.15, 1.45, 1.8, 2.2][Math.max(1, Math.min(7, n || 3))]) + 'em'; e.removeAttribute('size'); }
      }
      for (const q of nuevo.querySelectorAll('q')) { q.prepend('“'); q.append('”'); }
    }
    const esperar = [];
    if (cap.fijo) for (const e of [...nuevo.querySelectorAll('[style*="url("]'), b]) {
      const m = /url\(\s*(['"]?)([^'")]+)\1\s*\)/.exec(e.getAttribute('style') || '');
      if (m) esperar.push(traer(m[2]).then(x => { if (!x) return; this.porUrl.set(x.url, x.blob); e.style.backgroundImage = `url("${x.url}")`; }));
    }
    for (const i of nuevo.querySelectorAll('img')) {
      i.removeAttribute('loading'); i.removeAttribute('srcset');
      if (!cap.fijo) for (const a of ['width', 'height']) { const v = i.getAttribute(a); if (/^\d+(\.\d+)?(px)?$/.test(v || '') && !i.style[a]) i.style[a] = parseFloat(v) / 16 + 'rem'; if (!/%$/.test(v || '')) i.removeAttribute(a); }
      const src = i.getAttribute('data-src');
      i.removeAttribute('data-src');
      esperar.push(traer(src).then(async x => {
        if (!x) { i.remove(); return; }
        this.porUrl.set(x.url, x.blob);
        i.src = x.url;
        await espera(i.decode().catch(() => {}), 15000);
        if (!i.naturalWidth) i.remove();
      }));
    }
    if (!cap.fijo) for (const v of nuevo.querySelectorAll('svg')) for (const a of ['width', 'height']) { const x = v.getAttribute(a); if (/^\d+(\.\d+)?(px)?$/.test(x || '')) { if (!v.getAttribute('viewBox') && +parseFloat(v.getAttribute('height'))) v.setAttribute('viewBox', `0 0 ${parseFloat(v.getAttribute('width'))} ${parseFloat(v.getAttribute('height'))}`); v.style[a] = parseFloat(x) / 16 + 'rem'; } }
    for (const i of nuevo.querySelectorAll('svg image')) {
      const src = i.getAttribute('href') || i.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
      esperar.push(traer(src).then(x => { if (x) { i.setAttribute('href', x.url); this.porUrl.set(x.url, x.blob); } else i.remove(); }));
    }
    b.appendChild(nuevo);
    const tw = d.createTreeWalker(b, 4);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) if (/[\u0300-\u036f]/.test(n.data)) n.data = n.data.normalize('NFC');
    await Promise.all(esperar);
    if (cap.fijo) await espera(d.fonts.ready, 8000);
    else { this.medirFotos(); this.ponerMarcas(); this.encogerTablas(); }
    this.estilos = new Map();
  }
  /* Las fotos sin medida ocupan sus puntos: se agrandan igual que la letra. */
  medirFotos() {
    const cambio = [];
    for (const i of this.doc.body.querySelectorAll('img')) if (!i.style.width && !i.style.height && Math.abs(i.offsetWidth - i.naturalWidth) < 2) cambio.push(i);
    for (const i of cambio) i.style.width = i.naturalWidth / 16 + 'rem';
  }
  /* Los números y los puntos de las listas los pinta el navegador aparte: aquí se vuelven texto. */
  ponerMarcas() {
    const d = this.doc, ver = d.defaultView;
    for (const l of d.body.querySelectorAll('ul,ol')) {
      let n = parseInt(l.getAttribute('start'), 10);
      if (isNaN(n)) n = 1;
      for (const li of l.children) {
        if (li.localName !== 'li') continue;
        const e = ver.getComputedStyle(li), t = e.listStyleType;
        if (li.hasAttribute('value')) n = parseInt(li.getAttribute('value'), 10) || n;
        const k = n++;
        if (e.display !== 'list-item' || t === 'none' || !li.textContent.trim()) continue;
        const marca = /alpha|latin/.test(t) ? letra(k, t.startsWith('upper')) + '.' : /roman/.test(t) ? romano(k, t.startsWith('upper')) + '.' : /decimal/.test(t) ? k + '.' : '•';
        const s = d.createElement('span');
        s.className = 'mb-marca';
        s.textContent = marca;
        if (marca.length > (/\d/.test(marca) ? 3 : 2)) { const w = (marca.length * .55 + .5) + 'em'; s.style.setProperty('width', w, 'important'); s.style.setProperty('margin-left', '-' + w, 'important'); }
        let donde = li;
        while (donde.firstElementChild && /^(p|div)$/.test(donde.firstElementChild.localName) && !(donde.firstChild.nodeType === 3 && donde.firstChild.data.trim())) donde = donde.firstElementChild;
        donde.style.textIndent = '0';
        donde.prepend(s);
        li.style.listStyleType = 'none';
      }
    }
  }
  encogerTablas() {
    for (const t of this.doc.body.querySelectorAll('table')) {
      for (let k = 0; k < 3 && t.offsetWidth > this.w + 1; k++) t.style.fontSize = [.75, .62, .5][k] + 'em';
      if (t.offsetWidth > this.w + 1) { t.style.tableLayout = 'fixed'; t.style.width = '100%'; t.style.overflowWrap = 'anywhere'; for (const c of t.querySelectorAll('td,th')) { c.style.overflowWrap = 'anywhere'; c.style.width = 'auto'; } }
    }
  }

  /* Hay libros con toda la letra más chica o más grande de lo normal: se busca el tamaño que más se usa y se empareja. */
  async medirLetra(cap) {
    this.escala = 1;
    const traer = async () => null;
    try {
      await this.vestir({ ...cap, recurso: traer }, traer);
      const tw = this.doc.createTreeWalker(this.doc.body, 4), cuenta = new Map();
      let total = 0;
      for (let n = tw.nextNode(); n && total < 30000; n = tw.nextNode()) {
        const largo = n.data.trim().length;
        if (!largo) continue;
        const t = Math.round(parseFloat(this.doc.defaultView.getComputedStyle(n.parentElement).fontSize) * 10) / 10;
        cuenta.set(t, (cuenta.get(t) || 0) + largo);
        total += largo;
      }
      if (total < 600) return;
      const comun = [...cuenta].sort((a, b) => b[1] - a[1])[0][0];
      if (comun > 2) this.escala = Math.max(.6, Math.min(1.7, LETRA * K / comun));
    } finally {
      this.doc.body.textContent = '';
      for (const s of this.doc.head.querySelectorAll('style')) s.remove();
    }
  }

  /* ---------- copiar lo que acomodó el navegador ---------- */
  estilo(el) {
    let e = this.estilos.get(el);
    if (e) return e;
    const c = this.doc.defaultView.getComputedStyle(el), fijo = this.fijo;
    e = {
      tam: parseFloat(c.fontSize) / this.k, color: colorDe(c.color), cambio: c.textTransform, oculto: c.visibility === 'hidden', alReves: c.direction === 'rtl',
      raya: this.raya(el), negra: +c.fontWeight >= 600, cursiva: /italic|oblique/.test(c.fontStyle), corta: (c.hyphens || c.webkitHyphens) === 'auto',
    };
    const maquina = /MBMaquina|mono|courier/i.test(c.fontFamily);
    e.f = this.fuentes[maquina ? 4 : (e.negra ? 1 : 0) + (e.cursiva ? 2 : 0)];
    e.sube = e.f.arriba / (e.f.arriba + e.f.abajo);
    if (fijo) {
      const suya = this.letraDelLibro(c);
      if (suya) e.f = suya;
      const m = this.medidor || (this.medidor = this.doc.createElement('canvas').getContext('2d'));
      m.font = `${c.fontStyle} ${c.fontWeight} 100px ${c.fontFamily}`;
      const t = m.measureText('x');
      if (t.fontBoundingBoxAscent) e.sube = t.fontBoundingBoxAscent / (t.fontBoundingBoxAscent + t.fontBoundingBoxDescent);
      const r = el.getBoundingClientRect();
      if (el.offsetWidth > 0 && r.width > 0) e.tam *= Math.abs(r.width / el.offsetWidth - 1) > .02 ? r.width / el.offsetWidth : 1;
      if (e.color[3] === 0 || +c.opacity === 0) e.invisible = true;
    } else if (claro(e.color) > .55) e.color = [0, 0, 0, 1];
    this.estilos.set(el, e);
    return e;
  }
  raya(el) {
    for (let x = el; x && x !== this.doc.body; x = x.parentElement) {
      const c = this.doc.defaultView.getComputedStyle(x);
      if (x.localName !== 'a' && /underline/.test(c.textDecorationLine)) return 'abajo';
      if (/line-through/.test(c.textDecorationLine)) return 'medio';
      if (!/^inline/.test(c.display)) return null;
    }
    return null;
  }
  letraDelLibro(c) {
    if (!this.suyas) return null;
    for (let n of c.fontFamily.split(',')) {
      n = n.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
      const hay = this.suyas.filter(x => x.familia === n);
      if (!hay.length) continue;
      const negra = +c.fontWeight >= 600, cursiva = /italic|oblique/.test(c.fontStyle);
      return (hay.find(x => x.negra === negra && x.cursiva === cursiva) || hay[0]).f;
    }
    return null;
  }

  async leerHoja() {
    const d = this.doc, fijo = this.fijo, k = this.k = fijo ? 1 : K, ancho = this.w / k, paso = ancho + HUECO, hojas = [];
    const chica = r => ({ left: r.left / k, top: r.top / k, width: r.width / k, height: r.height / k });
    const hoja = i => hojas[i] || (hojas[i] = { fondos: [], rayas: [], fotos: [], textos: [], raros: [] });
    const cual = r => (fijo ? 0 : Math.max(0, Math.floor((r.left + Math.min(r.width, ancho) / 2 + HUECO / 2) / paso)));
    const x0 = fijo ? 0 : LADO, y0 = fijo ? 0 : ARRIBA;
    const rango = d.createRange();
    let ultimo = null, reloj = performance.now();
    const poner = (e, texto, r, guion) => {
      if (!(r.width > 0) || !(r.height > 0)) return;
      const i = cual(r), h = hoja(i), x = r.left - i * (fijo ? 0 : paso) + x0, base = r.top + r.height * e.sube + y0;
      if (e.cambio === 'uppercase') texto = texto.toUpperCase();
      else if (e.cambio === 'lowercase') texto = texto.toLowerCase();
      else if (e.cambio === 'capitalize') texto = texto.replace(/(^|[\s\-(«“"¿¡])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
      const cs = Array.from(guion ? texto + '-' : texto);
      if (cs.some(c => !e.f.tiene(c.codePointAt(0))) || (e.alReves && !/[A-Za-z\d]/.test(texto))) { h.raros.push({ e, texto: cs.join(''), x, base, ancho: r.width }); ultimo = null; return; }
      const gs = cs.map(c => e.f.usar(c.codePointAt(0)));
      const ancho = gs.reduce((s, g) => s + e.f.ancho(g), 0) * e.tam;
      const u = ultimo;
      if (u && u.h === h && u.e === e && Math.abs(u.base - base) < .6 && x >= u.x2 - e.tam * .3 && x - u.x2 < e.tam * 3) {
        u.partes.push({ x, gs, ancho, real: r.width, junto: x - u.x2 < e.tam * .08 });
        u.x2 = x + r.width;
      } else {
        ultimo = { h, e, x, base, x2: x + r.width, partes: [{ x, gs, ancho, real: r.width }] };
        h.textos.push(ultimo);
      }
    };
    const partir = (nodo, e, a, b) => { // una palabra que ocupa dos renglones, o letras sin espacios (chino, japonés)
      const s = nodo.data;
      let ini = a, caja = null;
      const cerrar = (fin, sigue) => {
        if (!caja) return;
        const t = limpio(s.slice(ini, fin));
        if (t) poner(e, t, caja, sigue && (s[fin - 1] === '\u00AD' || (e.corta && /^\p{L}+$/u.test(t.slice(-2)) && /\p{L}/u.test(s[fin] || ''))) && !CJK.test(t));
      };
      for (let k = a; k < b;) {
        const n = s.codePointAt(k) > 0xFFFF ? 2 : 1;
        rango.setStart(nodo, k); rango.setEnd(nodo, k + n);
        const rs = [...rango.getClientRects()].filter(x => x.width > 0).map(chica), r = rs[rs.length - 1];
        if (r) {
          if (caja && Math.abs(r.top - caja.top) < caja.height * .5 && cual(r) === cual(caja)) caja = { left: caja.left, top: caja.top, height: caja.height, width: r.left + r.width - caja.left };
          else { cerrar(k, true); ini = k; caja = { left: r.left, top: r.top, width: r.width, height: r.height }; }
        }
        k += n;
      }
      cerrar(b, false);
    };
    const pedazos = (nodo, e, a, b) => { // «Hola 😀»: lo que tiene la letra va como texto y lo demás como dibujo
      const s = nodo.data;
      let ini = a, tiene = null;
      const soltar = fin => {
        if (fin <= ini) return;
        const t = limpio(s.slice(ini, fin));
        rango.setStart(nodo, ini); rango.setEnd(nodo, fin);
        const r = chica(rango.getBoundingClientRect());
        if (t) poner(e, t, r);
      };
      for (let k = a; k < b;) {
        const c = s.codePointAt(k), n = c > 0xFFFF ? 2 : 1;
        const ya = NADA.test(String.fromCodePoint(c)) || c === 0xFE0F ? tiene : e.f.tiene(c);
        if (tiene !== null && ya !== tiene) { soltar(k); ini = k; }
        tiene = ya;
        k += n;
      }
      soltar(b);
    };

    const paseo = d.createTreeWalker(d.body, 5, n => (n.nodeType === 1 && n.parentElement && n.parentElement.closest && n.parentElement.localName === 'svg' ? 2 : 1));
    for (let n = d.body; n; n = paseo.nextNode()) {
      if (performance.now() - reloj > 40) { if (this.alAvanzar) this.alAvanzar(); await respiro(); reloj = performance.now(); }
      if (n.nodeType === 1) {
        if (n.localName === 'img' || n.localName === 'svg' || n.localName === 'image') { if (n.localName !== 'image') this.apuntarFoto(n, cual, hoja, paso, x0, y0); continue; }
        this.apuntarRayas(n, cual, hoja, paso, x0, y0);
        continue;
      }
      if (!n.parentElement || n.parentElement.closest('svg')) continue;
      const s = n.data;
      if (!/\S/.test(s)) continue;
      const e = this.estilo(n.parentElement);
      if (e.oculto || !(e.tam > 1.5)) continue;
      for (const m of s.matchAll(/\S+/g)) {
        const a = m.index, b = a + m[0].length;
        rango.setStart(n, a); rango.setEnd(n, b);
        const rs = [...rango.getClientRects()].filter(x => x.width > .01 && x.height > 0).map(chica);
        if (!rs.length) continue;
        const uno = rs.length === 1 || rs.every(x => Math.abs(x.top - rs[0].top) < 1 && cual(x) === cual(rs[0]));
        if (!uno) { partir(n, e, a, b); continue; }
        const t = limpio(m[0]);
        if (!t) continue;
        const r = rs.length === 1 ? rs[0] : chica(rango.getBoundingClientRect()), cs = Array.from(t);
        const con = cs.filter(c => e.f.tiene(c.codePointAt(0))).length;
        if (con && con < cs.length && !REVES.test(t)) pedazos(n, e, a, b); else poner(e, t, r);
      }
    }
    return hojas;
  }
  apuntarRayas(el, cual, hoja, paso, x0, y0) {
    const c = this.doc.defaultView.getComputedStyle(el), fijo = this.fijo;
    if (c.visibility === 'hidden') return;
    const lados = ['Top', 'Right', 'Bottom', 'Left'].map(l => (c[`border${l}Style`] === 'none' || c[`border${l}Style`] === 'hidden' ? 0 : (parseFloat(c[`border${l}Width`]) || 0) / this.k));
    const fondo = fijo ? colorDe(c.backgroundColor) : null, foto = fijo && /url\("?(blob:[^")]+)/.exec(c.backgroundImage);
    if (!lados.some(Boolean) && !(fondo && fondo[3] > .05) && !foto) return;
    const rs = el === this.doc.body && fijo ? [{ left: 0, top: 0, width: this.w, height: this.h }] : el.getClientRects();
    for (const g of rs) {
      const r = { left: g.left / this.k, top: g.top / this.k, width: g.width / this.k, height: g.height / this.k };
      if (!r.width && !r.height) continue;
      const i = cual(r), h = hoja(i), x = r.left - i * (fijo ? 0 : paso) + x0, y = r.top + y0;
      if (fondo && fondo[3] > .05) h.fondos.push({ x, y, w: r.width, h: r.height, color: fondo });
      if (foto && this.porUrl.has(foto[1])) h.fotos.push({ clave: foto[1], blob: this.porUrl.get(foto[1]), x, y, w: r.width, h: r.height, entera: !/cover/.test(c.backgroundSize) });
      const color = l => { const k = colorDe(c[`border${l}Color`]); return !fijo && claro(k) > .8 ? [.6, .6, .6, 1] : k; };
      if (lados[0]) h.rayas.push({ x, y, w: r.width, h: lados[0], color: color('Top') });
      if (lados[2]) h.rayas.push({ x, y: y + r.height - lados[2], w: r.width, h: lados[2], color: color('Bottom') });
      if (lados[3]) h.rayas.push({ x, y, w: lados[3], h: r.height, color: color('Left') });
      if (lados[1]) h.rayas.push({ x: x + r.width - lados[1], y, w: lados[1], h: r.height, color: color('Right') });
    }
  }
  apuntarFoto(el, cual, hoja, paso, x0, y0) {
    if (el.parentElement && el.parentElement.closest('svg')) return;
    const g = el.getBoundingClientRect(), r = { left: g.left / this.k, top: g.top / this.k, width: g.width / this.k, height: g.height / this.k }, c = this.doc.defaultView.getComputedStyle(el);
    if (r.width < 2 || r.height < 2 || c.visibility === 'hidden' || +c.opacity === 0) return;
    const i = cual(r), h = hoja(i), f = { x: r.left - i * (this.fijo ? 0 : paso) + x0, y: r.top + y0, w: r.width, h: r.height, entera: !(this.fijo && c.objectFit === 'fill') };
    if (el.localName === 'img') { f.clave = el.src; f.blob = this.porUrl.get(el.src); if (f.blob) h.fotos.push(f); return; }
    const suyas = el.querySelectorAll('image');
    if (suyas.length === 1 && !el.querySelector('text,path,rect,circle,polygon,line,ellipse,use')) {
      f.clave = suyas[0].getAttribute('href'); f.blob = this.porUrl.get(f.clave);
      if (f.blob) h.fotos.push(f);
      return;
    }
    f.clave = 'svg' + Math.random(); f.svg = el.cloneNode(true); f.fotosSvg = this.porUrl;
    h.fotos.push(f);
  }

  async copiar(avance) {
    this.fijo = false;
    this.alAvanzar = avance;
    const hojas = await this.leerHoja();
    let puestas = 0;
    for (let i = 0; i < hojas.length; i++) {
      const h = hojas[i];
      if (!h || !(h.textos.length || h.fotos.length || h.raros.length)) continue;
      await this.escribirHoja(h, this.W, this.H, true);
      hojas[i] = null;
      puestas++;
    }
    return puestas;
  }
  async copiarFijo(cap) {
    this.fijo = true;
    this.suyas = cap.letras || null;
    const h = (await this.leerHoja())[0] || { fondos: [], rayas: [], fotos: [], textos: [], raros: [] };
    this.suyas = null;
    if (!(h.textos.length || h.fotos.length || h.raros.length || h.fondos.length)) return 0;
    await this.escribirHoja(h, cap.fijo.w, cap.fijo.h, false, cap.forma);
    return 1;
  }

  /* Del papel al PDF. «forma» es el tamaño que llevan todas las hojas de un libro ilustrado: si esta es distinta, se centra. */
  async escribirHoja(h, W, H, conNumero, forma) {
    const o = [], fotos = [];
    const s = forma ? Math.min(forma.w / W, forma.h / H) : 1;
    if (forma) o.push(`q ${s.toFixed(5)} 0 0 ${s.toFixed(5)} ${num((forma.w - W * s) / 2)} ${num((forma.h - H * s) / 2)} cm`);
    const color = c => c.slice(0, 3).map(v => num(v)).join(' ') + ' rg';
    for (const f of h.fondos) o.push(`${color(mezclar(f.color))} ${num(f.x)} ${num(H - f.y - f.h)} ${num(f.w)} ${num(f.h)} re f`);
    for (const f of h.fotos) {
      const p = await this.foto(f.clave, async () => f.blob || svgAFoto(f.svg, f.w, f.h, f.fotosSvg), 1600);
      if (!p) { this.malas++; continue; }
      let { x, y, w, h: a } = f;
      if (f.entera) { const k = Math.min(w / p.w, a / p.h); x += (w - p.w * k) / 2; y += (a - p.h * k) / 2; w = p.w * k; a = p.h * k; }
      fotos.push(p.id);
      o.push(`q ${num(w)} 0 0 ${num(a)} ${num(x)} ${num(H - y - a)} cm /I${p.id} Do Q`);
    }
    for (const r of h.rayas) o.push(`${color(r.color)} ${num(r.x)} ${num(H - r.y - r.h)} ${num(r.w)} ${num(Math.max(.4, r.h))} re f`);
    if (h.raros.length) {
      const p = await this.dibujarRaros(h.raros, W, H);
      if (p) { fotos.push(p.id); o.push(`q ${num(p.w)} 0 0 ${num(p.h)} ${num(p.x)} ${num(H - p.y - p.h)} cm /I${p.id} Do Q`); }
    }
    if (h.textos.length || conNumero) {
      o.push('BT');
      let fuente = '', tinta = '', modo = 0;
      const rayas = [];
      for (const [n, t] of h.textos.entries()) {
        const { e } = t, f = `/${this.pdf.letra(e.f)} ${num(e.tam)} Tf`, c = color(mezclar(e.color));
        if (f !== fuente) { o.push(f); fuente = f; }
        if (c !== tinta) { o.push(c); tinta = c; }
        if ((e.invisible ? 3 : 0) !== modo) { modo = e.invisible ? 3 : 0; o.push(modo + ' Tr'); }
        const real = t.partes.reduce((a, p) => a + p.real, 0), mio = t.partes.reduce((a, p) => a + p.ancho, 0);
        const z = mio > 0 && Math.abs(real / mio - 1) > .03 ? real / mio : 1; // en un libro ilustrado la letra puede ser otra: se ajusta a lo ancho
        const esp = e.f.usar(32), anchoEsp = e.f.ancho(esp) * e.tam * z;
        let linea = '[', x = t.x;
        t.partes.forEach((p, i) => {
          let hex = '';
          if (i) {
            if (!p.junto) { hex = hex4(esp); x += anchoEsp; }
            // El espacio se estira o se encoge para que cada palabra quede donde la puso el navegador.
            const falta = (p.x - x) / (e.tam * z) * 1000;
            if (Math.abs(falta) > 1) linea += `${hex ? `<${hex}>` : ''}${num(-falta)}<`; else linea += '<' + hex;
          } else linea += '<';
          linea += p.gs.map(hex4).join('') + '>';
          x = p.x + p.ancho * z;
        });
        // Si sigue otra letra en el mismo renglón (negrita, cursiva), el espacio también se escribe: así la voz no pega las palabras.
        const sig = h.textos[n + 1];
        if (sig && Math.abs(sig.base - t.base) < e.tam * .5 && sig.x - t.x2 >= e.tam * .08) linea += `<${hex4(esp)}>`;
        o.push(`${z === 1 ? '100 Tz' : num(z * 100) + ' Tz'} 1 0 0 1 ${num(t.x)} ${num(H - t.base)} Tm ${linea}] TJ`);
        if (e.raya) rayas.push(`${c} ${num(t.x)} ${num(H - t.base + (e.raya === 'medio' ? e.tam * .27 : -e.tam * .14))} ${num(t.x2 - t.x)} ${num(Math.max(.4, e.tam * .05))} re f`);
      }
      this.numero++;
      if (conNumero) {
        const f = this.fuentes[0], n = Array.from(String(this.numero), c => f.usar(c.charCodeAt(0))), w = n.reduce((a, g) => a + f.ancho(g), 0) * 8.5;
        o.push(`0 Tr 100 Tz /${this.pdf.letra(f)} 8.5 Tf .4 .4 .4 rg 1 0 0 1 ${num((W - w) / 2)} 20 Tm <${n.map(hex4).join('')}> Tj`);
      }
      o.push('ET', ...rayas);
    } else this.numero++;
    if (forma) o.push('Q');
    await this.pdf.pagina(forma ? forma.w : W, forma ? forma.h : H, o.join('\n'), fotos);
  }
  /* Letras que no trae la fuente del libro (chino, árabe, caritas): las dibuja el aparato con las suyas. */
  async dibujarRaros(raros, W, H) {
    const k = Math.min(3, 2400 / Math.max(W, H));
    let x1 = Infinity, y1 = Infinity, x2 = 0, y2 = 0;
    for (const r of raros) { x1 = Math.min(x1, r.x - 2); y1 = Math.min(y1, r.base - r.e.tam * 1.15); x2 = Math.max(x2, r.x + r.ancho + 2); y2 = Math.max(y2, r.base + r.e.tam * .45); }
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil((x2 - x1) * k)); c.height = Math.max(1, Math.ceil((y2 - y1) * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.scale(k, k);
    g.translate(-x1, -y1);
    let conColor = false;
    for (const { e, texto, x, base, ancho } of raros) {
      g.font = `${e.cursiva ? 'italic ' : ''}${e.negra ? 'bold ' : ''}${e.tam}px serif`;
      g.fillStyle = `rgb(${e.color.slice(0, 3).map(v => Math.round(v * 255)).join(',')})`;
      if (e.color.slice(0, 3).some(v => v !== e.color[0]) || /\p{Extended_Pictographic}/u.test(texto)) conColor = true;
      g.direction = e.alReves || REVES.test(texto) ? 'rtl' : 'ltr';
      g.textAlign = 'left';
      g.fillText(texto, x, base, ancho + 1);
    }
    const w = c.width, h = c.height, id = await this.pdf.sello(g.getImageData(0, 0, w, h).data, w, h, conColor);
    c.width = c.height = 0;
    return { id, x: x1, y: y1, w: w / k, h: h / k };
  }

  /* Una hoja que es un solo dibujo: portadas y páginas de cómic. «parte» dice qué pedazo se ve (las páginas dobles se parten). */
  async hojaDeFoto(p, W, H, parte = [0, 0, 1, 1], fondo = null) {
    const [px, py, pw, ph] = parte, k = Math.min(W / (p.w * pw), H / (p.h * ph));
    let w = p.w * pw * k, h = p.h * ph * k;
    if (Math.abs(w / W - 1) < .06) w = W; // le falta muy poco para llegar a la orilla
    if (Math.abs(h / H - 1) < .06) h = H;
    const x = (W - w) / 2, y = (H - h) / 2, tw = w / pw, th = h / ph;
    const o = [];
    if (fondo) o.push(`${fondo.map(num).join(' ')} rg 0 0 ${num(W)} ${num(H)} re f`);
    o.push(`q ${num(x)} ${num(y)} ${num(w)} ${num(h)} re W n ${num(tw)} 0 0 ${num(th)} ${num(x - px * tw)} ${num(y - (1 - py - ph) * th)} cm /I${p.id} Do Q`);
    this.numero++;
    await this.pdf.pagina(W, H, o.join('\n'), [p.id]);
  }
}

/* ---------- ayudas ---------- */
const NADA = /[\u00AD\u200B-\u200F\u2028-\u202E\u2060\uFE0E\uFE0F\uFEFF]/;
const limpio = s => (/[\u0590-\u109F\u1780-\u17FF]|\p{Extended_Pictographic}/u.test(s) ? s.replace(/[\u00AD\u200B\uFEFF]/g, '') : s.replace(new RegExp(NADA.source, 'g'), ''));
const REVES = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/; // hebreo y árabe van de derecha a izquierda
const CJK = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/;
const letra = (n, may) => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(97 + (n - 1) % 26) + s; return may ? s.toUpperCase() : s; };
const romano = (n, may) => { let s = ''; for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { s += r; n -= v; } return may ? s.toUpperCase() : s; };
function colorDe(t) {
  const m = /rgba?\(([^)]+)\)/.exec(t || '');
  if (!m) return [0, 0, 0, 1];
  const v = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
  return [v[0] / 255, v[1] / 255, v[2] / 255, v.length > 3 ? v[3] : 1];
}
const claro = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
const mezclar = c => (c[3] >= 1 || c[3] === 0 ? c : [0, 1, 2].map(i => c[i] * c[3] + 1 - c[3]));

export function tipoDeFoto(b) {
  if (b[0] === 0xFF && b[1] === 0xD8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x42 && b[1] === 0x4D) return 'image/bmp';
  const t = String.fromCharCode(...b.subarray(0, 16));
  if (t.startsWith('RIFF') && t.slice(8, 12) === 'WEBP') return 'image/webp';
  if (/^....ftyp(avif|avis)/s.test(t)) return 'image/avif';
  if (/^....ftyp(heic|heix|mif1|msf1)/s.test(t)) return 'image/heic';
  if (/^\s*(<\?xml|<!--|<!DOCTYPE svg|<svg)/i.test(t.replace('\u00EF\u00BB\u00BF', ''))) return 'image/svg+xml';
  return '';
}
/* Tamaño de un JPG sin abrirlo entero. */
function datosJpg(b) {
  let p = 2, giro = 1;
  while (p + 9 < b.length) {
    if (b[p] !== 0xFF) { p++; continue; }
    const m = b[p + 1];
    if (m === 0xFF || m === 0) { p++; continue; }
    const largo = b[p + 2] << 8 | b[p + 3];
    if (m === 0xE1 && b[p + 4] === 0x45 && b[p + 5] === 0x78) giro = giroExif(b, p + 10, largo) || 1;
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { modo: m, bits: b[p + 4], h: b[p + 5] << 8 | b[p + 6], w: b[p + 7] << 8 | b[p + 8], partes: b[p + 9], giro };
    if (m === 0xDA) break;
    p += 2 + largo;
  }
  return null;
}
function giroExif(b, p, largo) {
  try {
    const d = new DataView(b.buffer, b.byteOffset + p, Math.min(largo, b.length - p)), le = d.getUint16(0) === 0x4949, q = d.getUint32(4, le);
    for (let i = 0, n = d.getUint16(q, le); i < n; i++) if (d.getUint16(q + 2 + i * 12, le) === 0x112) return d.getUint16(q + 10 + i * 12, le);
  } catch (e) { /* sin datos de giro */ }
  return 1;
}
async function abrirFoto(blob) {
  if (blob.type !== 'image/svg+xml' && window.createImageBitmap) { try { return await createImageBitmap(blob); } catch (e) { /* se intenta de la otra forma */ } }
  const i = new Image(), u = URL.createObjectURL(blob);
  try { i.src = u; await espera(i.decode(), 20000); if (!(i.naturalWidth > 0)) throw new Error('dibujo dañado'); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
}
export async function ponerFoto(pdf, blob, tope) {
  const b = new Uint8Array(await blob.arrayBuffer()), tipo = tipoDeFoto(b);
  if (!tipo) return null;
  if (tipo === 'image/jpeg') {
    const j = datosJpg(b);
    if (j && j.modo <= 0xC2 && j.bits === 8 && (j.partes === 3 || j.partes === 1) && j.giro === 1 && Math.max(j.w, j.h) <= tope * 2.2) return { id: await pdf.jpg(b, j.w, j.h, j.partes), w: j.w, h: j.h };
  }
  const f = await abrirFoto(blob.type === tipo ? blob : new Blob([b], { type: tipo }));
  const w0 = f.naturalWidth || f.width, h0 = f.naturalHeight || f.height, k = Math.min(tipo === 'image/svg+xml' ? 4 : 1, tope / Math.max(w0, h0) * (h0 > w0 * 2.6 ? 6 : 1.5), Math.sqrt(12e6 / (w0 * h0)));
  const c = document.createElement('canvas'), w = c.width = Math.max(1, Math.round(w0 * k)), h = c.height = Math.max(1, Math.round(h0 * k)), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(f, 0, 0, w, h);
  if (f.close) f.close();
  const jpg = await new Promise(r => c.toBlob(r, 'image/jpeg', .88));
  c.width = c.height = 0;
  if (!jpg) return null;
  return { id: await pdf.jpg(new Uint8Array(await jpg.arrayBuffer()), w, h, 3), w, h };
}
async function svgAFoto(svg, w, h, fotos) {
  for (const i of svg.querySelectorAll('image')) { // un SVG suelto no puede pedir fotos: se le meten adentro
    const b = fotos.get(i.getAttribute('href'));
    if (!b) { i.remove(); continue; }
    i.setAttribute('href', await new Promise(r => { const l = new FileReader(); l.onload = () => r(l.result); l.readAsDataURL(b); }));
    i.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
  }
  if (!svg.getAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${parseFloat(svg.getAttribute('width')) || w} ${parseFloat(svg.getAttribute('height')) || h}`);
  svg.setAttribute('width', w); svg.setAttribute('height', h);
  return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
}
