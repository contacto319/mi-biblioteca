/* ---------------------------------------------------------
   DE CUALQUIER FORMATO A UN LIBRO DE HOJAS
   convertir(origen, nombre, salida, aviso): abre el libro (lectores.js), lo acomoda (papel.js) y escribe el PDF (pdf.js).
   --------------------------------------------------------- */
import { abrirLibro, Problema, sinExtension } from './lectores.js';
import { Pdf } from './pdf.js';
import { Papel, ponerFoto, respiro, ANCHO } from './papel.js';

const VACIO = 'no encontré nada que leer en ese archivo';
const esc = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
/* La misma limpieza que hacen Biblioteca.java y web.js con el nombre del archivo. */
const tituloDe = nombre => sinExtension(nombre).replace(/[\s_-]*(\(\d+\)|v(ersi[oó]n)?[\s_-]*\d+([._]\d+)*)[\s_-]*$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim() || 'Libro';

export async function convertir(origen, nombre, salida, aviso = () => {}) {
  aviso(1);
  const libro = await abrirLibro(origen, nombre);
  if (libro.nombre) nombre = libro.nombre; // venía dentro de un ZIP
  const archivo = (sinExtension(nombre).trim() || 'Libro') + '.pdf';
  if (libro.pdf) { for (let a = 0; a < libro.pdf.length; a += 1 << 19) await salida.escribir(libro.pdf.subarray(a, a + (1 << 19))); return { nombre: archivo }; }
  libro.titulo = String(libro.titulo || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (/^(untitled|unknown|sin t[ií]tulo|desconocido|document\d*|documento\d*)$/i.test(libro.titulo)) libro.titulo = '';
  libro.autor = String(libro.autor || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (/^(unknown|desconocido|an[oó]nimo desconocido)$/i.test(libro.autor)) libro.autor = '';
  const pdf = new Pdf(salida), papel = new Papel(pdf);
  await pdf.empezar();
  try {
    if (libro.laminas) await deLaminas(libro, papel, aviso);
    else await deTexto(libro, papel, aviso, libro.titulo || tituloDe(nombre));
  } finally {
    papel.cerrar();
    if (libro.cerrar) try { await libro.cerrar(); } catch (e) { /* ya estaba cerrado */ }
  }
  await pdf.terminar(libro);
  return { nombre: archivo, paginas: pdf.paginas.length };
}

/* ---------- libros de texto ---------- */
const soloFoto = c => {
  if (!c || c.fijo) return null;
  const b = c.doc.body || c.doc.querySelector('body');
  if (!b || b.textContent.replace(/\s+/g, '').length > 40) return null;
  const f = b.querySelectorAll('img, svg image');
  return f.length === 1 ? f[0].getAttribute('src') || f[0].getAttribute('data-src') || f[0].getAttribute('href') || f[0].getAttributeNS('http://www.w3.org/1999/xlink', 'href') : null;
};
function idiomaDe(t) {
  const es = (t.match(/\b(el|la|los|las|de|del|que|y|en|un|una|para|con|por|es|se)\b/gi) || []).length, en = (t.match(/\b(the|and|of|to|is|in|that|it|for|you|with|on|was)\b/gi) || []).length;
  return en > es * 1.3 ? 'en' : 'es';
}
async function deTexto(libro, papel, aviso, titulo) {
  const { capitulos } = libro, n = capitulos.length;
  if (!n) throw new Problema(VACIO);
  // Se prueba con los capítulos del medio, que son los que mejor muestran cómo es la letra del libro.
  let muestra = null, largo = 0;
  for (const i of new Set([Math.floor(n / 2), Math.floor(n / 3), Math.floor(n * 2 / 3), Math.min(1, n - 1)])) {
    const c = await capitulos[i](), t = c && !c.fijo ? (c.doc.body || c.doc.documentElement).textContent.length : 0;
    if (t > largo) { muestra = c; largo = t; }
    if (largo > 8000) break;
  }
  await papel.abrir(libro.idioma || (muestra ? idiomaDe(muestra.doc.documentElement.textContent.slice(0, 20000)) : 'es'));
  if (muestra) await papel.medirLetra(muestra);

  let desde = 0, forma = null;
  const primero = await capitulos[0]();
  if (libro.fijo) forma = await formaComun(capitulos);
  else {
    let foto = null;
    const suya = soloFoto(primero);
    try {
      if (suya) { const b = await primero.recurso(suya); foto = b && await ponerFoto(papel.pdf, b, 1600); if (foto) desde = 1; }
      if (!foto && libro.portada) foto = await ponerFoto(papel.pdf, libro.portada, 1600);
    } catch (e) { console.warn('portada', e); }
    if (foto && (foto.w < 120 || foto.h < foto.w * .8)) { foto = null; desde = 0; } // un logo o un adorno no sirve de portada
    papel.formaDe(foto);
    if (foto) await papel.hojaDeFoto(foto, papel.W, papel.H, undefined, await orilla(suya && desde ? await primero.recurso(suya) : libro.portada));
    else await papel.capitulo(portada(titulo, libro.autor, papel.H));
  }
  const inicio = papel.pdf.paginas.length;
  let fallas = 0, ultimo = null;
  for (let i = desde; i < n; i++) {
    aviso(Math.round(4 + 94 * (i - desde) / Math.max(1, n - desde)));
    await respiro();
    try {
      const cap = i === 0 ? primero : await capitulos[i]();
      if (!cap) continue;
      if (cap.fijo) cap.forma = forma || (forma = cap.fijo);
      const sola = soloFoto(cap);
      if (sola) { // una lámina que ocupa toda la hoja (un manga, un mapa)
        const b = await cap.recurso(sola), foto = b && await ponerFoto(papel.pdf, b, 2000);
        if (foto && foto.h >= 450 && foto.h > foto.w * .9) { await papel.hojaDeFoto(foto, papel.W, papel.H); continue; }
      }
      await papel.capitulo(cap);
    } catch (e) {
      if (e instanceof Problema || (e && /espacio/.test(e.message))) throw e;
      console.warn('capítulo', i, e); // un capítulo dañado no echa a perder el libro entero
      fallas++;
      ultimo = e;
    }
  }
  if (papel.pdf.paginas.length === inicio) { if (ultimo) throw ultimo; if (!desde) throw new Problema(VACIO); }
  if (fallas > n / 2) throw ultimo;
}
/* El color de la orilla de la portada, para rellenar lo que no alcanza a tapar. */
async function orilla(blob) {
  try {
    const f = await createImageBitmap(blob), c = document.createElement('canvas'), n = 12;
    c.width = c.height = n;
    const g = c.getContext('2d');
    g.drawImage(f, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data, s = [0, 0, 0];
    for (let i = 0; i < n; i++) for (const y of [0, n - 1]) for (let k = 0; k < 3; k++) s[k] += d[(y * n + i) * 4 + k];
    return s.map(v => v / (n * 2) / 255);
  } catch (e) { return [1, 1, 1]; }
}
async function formaComun(capitulos) {
  const c = new Map();
  for (const f of capitulos.slice(0, 8)) { const x = await f(); if (x && x.fijo) { const k = x.fijo.w + 'x' + x.fijo.h; c.set(k, { n: ((c.get(k) || {}).n || 0) + 1, f: x.fijo }); } }
  return c.size ? [...c.values()].sort((a, b) => b.n - a.n)[0].f : null;
}
/* Los libros sin portada (un texto, un documento de Word) estrenan una con su título. */
const TELAS = [['#7b2d26', '#f3dfb4'], ['#1f4e5f', '#f1e3c0'], ['#2f5d3a', '#f4e6bd'], ['#4a3268', '#f0dcc0'], ['#8a5a1c', '#fbeccb'], ['#243b6b', '#f2e2b8'], ['#6b2348', '#f6dfc6'], ['#3d3d3d', '#ecdcb4']];
function portada(titulo, autor, H) {
  let k = 0;
  for (const c of titulo) k = (k * 31 + c.codePointAt(0)) >>> 0;
  const [tela, oro] = TELAS[k % TELAS.length], palabra = Math.max(...titulo.split(/\s+/).map(p => p.length));
  const letra = Math.min(titulo.length < 25 ? 38 : titulo.length < 60 ? 30 : titulo.length < 110 ? 23 : 18, Math.floor(270 / (palabra * .58))), u = 3, px = n => Math.round(n * u) + 'px';
  const doc = new DOMParser().parseFromString(`<div class="m"></div><div class="n"></div><div class="t">${esc(titulo)}</div><div class="r"></div><div class="a">${esc(autor || '')}</div>`, 'text/html');
  return {
    doc, recurso: async () => null, fijo: { w: ANCHO * u, h: H * u }, forma: { w: ANCHO, h: H },
    css: [`body{background:${tela};color:${oro};text-align:center;font-family:MBLibro,serif}div{position:absolute;box-sizing:border-box}
      .m{left:${px(16)};top:${px(16)};right:${px(16)};bottom:${px(16)};border:${px(2)} solid ${oro}}.n{left:${px(22)};top:${px(22)};right:${px(22)};bottom:${px(22)};border:${px(.7)} solid ${oro}}
      .t{left:${px(40)};right:${px(40)};top:${px(H * .24)};font-size:${px(letra)};line-height:1.22;font-weight:bold}
      .r{left:${px(ANCHO / 2 - 34)};width:${px(68)};top:${px(H * .72)};height:${px(2)};background:${oro}}.a{left:${px(40)};right:${px(40)};top:${px(H * .76)};font-size:${px(15)};line-height:1.3;font-style:italic}`],
  };
}

/* ---------- cómics y fotos ---------- */
async function deLaminas(libro, papel, aviso) {
  const { laminas } = libro, n = laminas.length, hechas = [], W = 480;
  const traer = async i => { const b = await laminas[i](); return b ? ponerFoto(papel.pdf, b, 2600).catch(e => { console.warn('lámina', i, e); return null; }) : null; };
  for (let i = 0; i < Math.min(8, n); i++) { hechas.push(await traer(i)); aviso(2 + i); }
  // La forma del libro es la de la mayoría de sus páginas, sin contar las dobles.
  const formas = hechas.filter(Boolean).map(p => p.h / p.w), solas = formas.filter(f => f > .9 && f < 2.6).sort((a, b) => a - b);
  if (!formas.length) throw new Problema('no pude abrir los dibujos de ese archivo');
  const f = solas.length ? solas[Math.floor(solas.length / 2)] : formas[0] >= 2.6 ? 1.6 : formas[0], H = Math.round(W * f);
  let puestas = 0;
  for (let i = 0; i < n; i++) {
    const p = i < hechas.length ? hechas[i] : await traer(i);
    aviso(Math.round(8 + 90 * i / n));
    if (!p) continue;
    puestas++;
    const forma = p.h / p.w;
    if (forma < .9 && f > 1.15 && n > 1) { const dos = [[0, 0, .5, 1], [.5, 0, .5, 1]]; for (const x of libro.manga ? dos.reverse() : dos) await papel.hojaDeFoto(p, W, H, x); } // una página doble son dos hojas
    else if (forma > Math.max(2.6, f * 1.6)) { const k = Math.ceil(forma / f); for (let j = 0; j < k; j++) await papel.hojaDeFoto(p, W, H, [0, j / k, 1, 1 / k]); } // las tiras largas se cortan
    else await papel.hojaDeFoto(p, W, H);
    await respiro();
  }
  if (!puestas) throw new Problema(VACIO);
}
