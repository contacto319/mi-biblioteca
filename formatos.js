'use strict';
/* ---------------------------------------------------------
   LIBROS QUE NO SON PDF: EPUB, Kindle, Word, cómics, texto…
   Se vuelven un PDF dentro del aparato (carpeta «formatos», que solo se abre cuando hace falta) y desde ahí
   siguen el mismo camino que cualquier libro: hojas, voz, lápiz, diccionario y compartir.
   --------------------------------------------------------- */
const Formatos = {
  async convertir(origen, nombre, salida) {
    let ultimo = -1;
    const aviso = pct => { if (pct !== ultimo) { ultimo = pct; window.alImportar({ estado: 'copiando', pct, texto: 'Preparando las hojas del libro…' }); } };
    Puente.pantalla(true); // que no se apague a medio camino
    try {
      const { convertir } = await import('./formatos/conversor.js');
      return await convertir(origen, nombre, salida, aviso);
    } finally { Puente.pantalla(!!Lector.l && Ajustes.encendida); }
  },
  mensaje(e) {
    console.warn('formatos', e);
    return e && e.constructor.name === 'Problema' ? e.message : e && e.falta ? 'no hay espacio suficiente para guardarlo' : 'no pude abrir ese archivo; quizá está dañado';
  },
  esPdf: b => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s.includes('%PDF-'); },

  /* iPhone: recibe el archivo que se eligió y devuelve otro, ya en PDF. */
  async deArchivo(f) {
    if (this.esPdf(new Uint8Array(await f.slice(0, 1024).arrayBuffer()))) return null;
    const partes = [];
    try {
      const r = await this.convertir({ tamano: f.size, leer: async (a, b) => new Uint8Array(await f.slice(a, b).arrayBuffer()) }, f.name, { escribir: async b => { partes.push(new Blob([b])); } });
      return new File(partes, r.nombre, { type: 'application/pdf' });
    } catch (e) { throw new Error(this.mensaje(e)); }
  },
  /* Android: el archivo quedó guardado por la app; se lee por pedazos y el PDF se le devuelve igual. */
  async deAndroid({ n, nombre, tamano }) {
    const TOPE = 1 << 23, PEDAZO = 3 << 17;
    const pedir = async (a, b) => { const r = await fetch(`/convertir/${n}?a=${a}&b=${b}`); if (!r.ok) throw new Error('no se pudo leer el archivo'); return new Uint8Array(await r.arrayBuffer()); };
    const leer = async (a, b) => {
      a = Math.max(0, a); b = Math.min(b, tamano);
      if (b <= a) return new Uint8Array(0);
      if (b - a <= TOPE) return pedir(a, b);
      const todo = new Uint8Array(b - a);
      for (let p = a; p < b; p += TOPE) todo.set(await pedir(p, Math.min(b, p + TOPE)), p - a);
      return todo;
    };
    let primero = true;
    const escribir = async b => {
      for (let p = 0; p < b.length; p += PEDAZO) {
        if (!Android.convertidoTrozo(n, primero, Cifrado.aTexto(b.subarray(p, p + PEDAZO)))) throw Object.assign(new Error('sin espacio'), { falta: true });
        primero = false;
      }
    };
    try {
      const r = await this.convertir({ tamano, leer }, nombre, { escribir });
      Android.convertidoListo(n, r.nombre);
    } catch (e) {
      Android.convertidoMal(n);
      window.alImportar({ estado: 'error', mensaje: this.mensaje(e) });
    }
  },
};
