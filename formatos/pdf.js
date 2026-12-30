/* ---------------------------------------------------------
   ESCRIBIR UN PDF
   Los libros que no son PDF (EPUB, Kindle, Word…) se vuelven un PDF dentro del aparato: así las hojas, la voz,
   el lápiz, el diccionario y compartir funcionan igual con todos. El archivo sale por pedazos («salida.escribir»)
   para que un libro grande no llene la memoria.
   --------------------------------------------------------- */
import { zlibSync } from './fflate.js';

const latin = new TextEncoder();
const num = n => String(Math.round(n * 100) / 100);
const hex4 = n => n.toString(16).padStart(4, '0');
const esTexto = s => '<FEFF' + Array.from({ length: s.length }, (_, i) => hex4(s.charCodeAt(i))).join('').toUpperCase() + '>';

/* Una letra TrueType: qué dibujo le toca a cada carácter y cuánto mide. */
export class Fuente {
  constructor(bytes, nombre) {
    this.bytes = bytes;
    this.nombre = nombre.replace(/[^A-Za-z0-9-]/g, '') || 'Letra';
    const d = this.d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), t = {};
    for (let i = 0, n = d.getUint16(4); i < n; i++) {
      const p = 12 + i * 16;
      t[String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3])] = [d.getUint32(p + 8), d.getUint32(p + 12)];
    }
    if (!t.head || !t.hhea || !t.hmtx || !t.cmap || !t.maxp) throw new Error('letra incompleta');
    if (!t.glyf && !t['CFF ']) throw new Error('letra sin dibujos');
    this.cff = !t.glyf;
    const h = t.head[0];
    this.em = d.getUint16(h + 18);
    this.caja = [36, 38, 40, 42].map(k => Math.round(d.getInt16(h + k) * 1000 / this.em));
    this.arriba = d.getInt16(t.hhea[0] + 4) / this.em;
    this.abajo = -d.getInt16(t.hhea[0] + 6) / this.em;
    this.nAnchos = d.getUint16(t.hhea[0] + 34);
    this.hmtx = t.hmtx[0];
    this.nDibujos = d.getUint16(t.maxp[0] + 4);
    this.mapa = this.leerCmap(t.cmap[0]);
    this.usados = new Map(); // dibujo → carácter
    this.guardados = new Map();
  }
  leerCmap(base) {
    const d = this.d;
    let mejor = null, puntos = -1;
    for (let i = 0, n = d.getUint16(base + 2); i < n; i++) {
      const p = base + 4 + i * 8, plat = d.getUint16(p), cod = d.getUint16(p + 2), sub = base + d.getUint32(p + 4), f = d.getUint16(sub);
      const v = f === 12 ? 3 : f === 4 && (plat === 0 || (plat === 3 && cod === 1)) ? 2 : f === 4 ? 1 : -1;
      if (v > puntos) { puntos = v; mejor = { sub, f, simbolo: plat === 3 && cod === 0 }; }
    }
    if (!mejor) throw new Error('letra sin tabla');
    return mejor;
  }
  buscar(c) {
    const d = this.d, { sub, f, simbolo } = this.mapa;
    if (f === 12) {
      for (let a = 0, b = d.getUint32(sub + 12) - 1; a <= b;) {
        const m = (a + b) >> 1, p = sub + 16 + m * 12;
        if (c < d.getUint32(p)) b = m - 1; else if (c > d.getUint32(p + 4)) a = m + 1; else return d.getUint32(p + 8) + c - d.getUint32(p);
      }
      return 0;
    }
    if (simbolo && c < 256) c += 0xF000;
    if (c > 0xFFFF) return 0;
    const seg2 = d.getUint16(sub + 6), fin = sub + 14, ini = fin + seg2 + 2, delta = ini + seg2, rango = delta + seg2;
    for (let i = 0; i < seg2; i += 2) {
      if (c > d.getUint16(fin + i)) continue;
      const a = d.getUint16(ini + i);
      if (c < a) return 0;
      const r = d.getUint16(rango + i);
      if (!r) return (c + d.getUint16(delta + i)) & 0xFFFF;
      const g = d.getUint16(rango + i + r + (c - a) * 2);
      return g ? (g + d.getUint16(delta + i)) & 0xFFFF : 0;
    }
    return 0;
  }
  dibujo(c) {
    let g = this.guardados.get(c);
    if (g === undefined) { g = this.buscar(c); if (g >= this.nDibujos) g = 0; this.guardados.set(c, g); }
    return g;
  }
  tiene(c) { return this.dibujo(c) > 0; }
  /* Ancho de un dibujo, para letra de tamaño 1. */
  ancho(g) { return this.d.getUint16(this.hmtx + Math.min(g, this.nAnchos - 1) * 4) / this.em; }
  usar(c) { const g = this.dibujo(c); if (!this.usados.has(g)) this.usados.set(g, c); return g; }
}

export class Pdf {
  constructor(salida) {
    this.salida = salida;
    this.pos = 0;
    this.sitios = [0]; // dónde empieza cada objeto
    this.cola = [];
    this.enCola = 0;
    this.paginas = [];
    this.letras = new Map(); // Fuente → nombre
    this.idPaginas = this.id();
    this.idLetras = this.id();
  }
  id() { this.sitios.push(0); return this.sitios.length - 1; }
  async escribir(x) {
    const b = typeof x === 'string' ? latin.encode(x) : x;
    this.cola.push(b);
    this.enCola += b.length;
    this.pos += b.length;
    if (this.enCola > 1 << 19) await this.vaciar();
  }
  async vaciar() {
    if (!this.enCola) return;
    const todo = new Uint8Array(this.enCola);
    let p = 0;
    for (const b of this.cola) { todo.set(b, p); p += b.length; }
    this.cola = [];
    this.enCola = 0;
    await this.salida.escribir(todo);
  }
  async empezar() {
    await this.escribir('%PDF-1.7\n');
    await this.escribir(new Uint8Array([37, 226, 227, 207, 211, 10]));
  }
  async objeto(id, texto) {
    this.sitios[id] = this.pos;
    await this.escribir(`${id} 0 obj\n${texto}\nendobj\n`);
  }
  async flujo(id, dic, bytes, comprimir = true) {
    if (comprimir) { bytes = zlibSync(bytes, { level: 6 }); dic += '/Filter/FlateDecode'; }
    this.sitios[id] = this.pos;
    await this.escribir(`${id} 0 obj\n<<${dic}/Length ${bytes.length}>>stream\n`);
    await this.escribir(bytes);
    await this.escribir('\nendstream\nendobj\n');
  }
  letra(f) {
    if (!this.letras.has(f)) this.letras.set(f, { nombre: 'F' + this.letras.size, id: this.id() });
    return this.letras.get(f).nombre;
  }
  /* Una foto JPG tal como viene: no pierde calidad. */
  async jpg(bytes, w, h, partes) {
    const id = this.id();
    await this.flujo(id, `/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/${partes === 1 ? 'DeviceGray' : 'DeviceRGB'}/BitsPerComponent 8/Filter/DCTDecode`, bytes, false);
    return id;
  }
  /* Un dibujo con transparencia: lo que hay en un lienzo (letras que no trae la fuente del libro). */
  async sello(datos, w, h, conColor) {
    const n = w * h, alfa = new Uint8Array(n), color = new Uint8Array(conColor ? n * 3 : n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      alfa[i] = datos[p + 3];
      if (conColor) { color[i * 3] = datos[p]; color[i * 3 + 1] = datos[p + 1]; color[i * 3 + 2] = datos[p + 2]; } else color[i] = datos[p];
    }
    const m = this.id(), id = this.id(), dic = `/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/BitsPerComponent 8/ColorSpace/`;
    await this.flujo(m, dic + 'DeviceGray', alfa);
    await this.flujo(id, `${dic}${conColor ? 'DeviceRGB' : 'DeviceGray'}/SMask ${m} 0 R`, color);
    return id;
  }
  async pagina(w, h, dibujo, fotos) {
    const c = this.id(), id = this.id();
    await this.flujo(c, '', latin.encode(dibujo));
    const x = [...new Set(fotos)].map(f => `/I${f} ${f} 0 R`).join('');
    await this.objeto(id, `<</Type/Page/Parent ${this.idPaginas} 0 R/MediaBox[0 0 ${num(w)} ${num(h)}]/Resources<</Font ${this.idLetras} 0 R/XObject<<${x}>>>>/Contents ${c} 0 R>>`);
    this.paginas.push(id);
  }
  async terminar({ titulo, autor }) {
    for (const [f, { id }] of this.letras) await this.guardarLetra(f, id);
    await this.objeto(this.idLetras, `<<${[...this.letras.values()].map(l => `/${l.nombre} ${l.id} 0 R`).join('')}>>`);
    await this.objeto(this.idPaginas, `<</Type/Pages/Count ${this.paginas.length}/Kids[${this.paginas.map(p => p + ' 0 R').join(' ')}]>>`);
    const cat = this.id(), info = this.id();
    await this.objeto(cat, `<</Type/Catalog/Pages ${this.idPaginas} 0 R>>`);
    await this.objeto(info, `<<${titulo ? '/Title ' + esTexto(titulo) : ''}${autor ? '/Author ' + esTexto(autor) : ''}/Producer(Mi Biblioteca)>>`);
    const xref = this.pos;
    await this.escribir(`xref\n0 ${this.sitios.length}\n0000000000 65535 f \n` + this.sitios.slice(1).map(s => String(s).padStart(10, '0') + ' 00000 n \n').join(''));
    await this.escribir(`trailer\n<</Size ${this.sitios.length}/Root ${cat} 0 R/Info ${info} 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
    await this.vaciar();
  }
  async guardarLetra(f, id) {
    const archivo = this.id(), desc = this.id(), cid = this.id(), uni = this.id();
    await this.flujo(archivo, f.cff ? '/Subtype/OpenType' : `/Length1 ${f.bytes.length}`, f.bytes);
    await this.objeto(desc, `<</Type/FontDescriptor/FontName/${f.nombre}/Flags 4/FontBBox[${f.caja.join(' ')}]/ItalicAngle 0/Ascent ${Math.round(f.arriba * 1000)}/Descent ${-Math.round(f.abajo * 1000)}/CapHeight 700/StemV 80/${f.cff ? 'FontFile3' : 'FontFile2'} ${archivo} 0 R>>`);
    const gs = [...f.usados.keys()].sort((a, b) => a - b);
    await this.objeto(cid, `<</Type/Font/Subtype/${f.cff ? 'CIDFontType0' : 'CIDFontType2'}/BaseFont/${f.nombre}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${desc} 0 R/DW 1000${f.cff ? '' : '/CIDToGIDMap/Identity'}/W[${gs.map(g => `${g}[${Math.round(f.ancho(g) * 1000)}]`).join('')}]>>`);
    let t = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /Letras def\n/CMapType 2 def\n1 begincodespacerange\n<0000><FFFF>\nendcodespacerange\n';
    for (let i = 0; i < gs.length; i += 100) {
      const parte = gs.slice(i, i + 100);
      t += `${parte.length} beginbfchar\n` + parte.map(g => { const s = String.fromCodePoint(f.usados.get(g)); return `<${hex4(g)}><${Array.from({ length: s.length }, (_, k) => hex4(s.charCodeAt(k))).join('')}>`; }).join('\n') + '\nendbfchar\n';
    }
    await this.flujo(uni, '', latin.encode(t + 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n'));
    await this.objeto(id, `<</Type/Font/Subtype/Type0/BaseFont/${f.nombre}/Encoding/Identity-H/DescendantFonts[${cid} 0 R]/ToUnicode ${uni} 0 R>>`);
  }
}
export { num, hex4 };
