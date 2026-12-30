/* ---------------------------------------------------------
   AUDIOLIBRO: el teléfono lee el libro en voz alta.
   - El texto de cada página sale del propio PDF con pdf.js (solo se leen los pedazos que hacen falta).
   - Se lee frase por frase con la voz del teléfono; la frase se marca en celeste y la palabra en amarillo.
   - Al terminar la página, la hoja se pasa sola y sigue leyendo.
   --------------------------------------------------------- */
const VELOCIDADES = [
  { v: 0.75, ico: '🐢', nombre: 'Despacio' },
  { v: 1, ico: '🙂', nombre: 'Normal' },
  { v: 1.3, ico: '🐇', nombre: 'Rápido' },
];

const Audiolibro = {
  activo: false,       // el reproductor está abierto
  sonando: false,      // la voz está leyendo (no está en pausa)
  voz: null,           // null | 'lista' | 'sin-voz'
  esperaVoz: null,
  ficha: 0,            // cambia cada vez que se para o se salta: así se ignoran avisos viejos
  pagina: 0, frase: 0,
  volteando: false,
  idioma: null,
  velocidad: Math.max(0, VELOCIDADES.findIndex(x => String(x.v) === localStorage.getItem('vozVelocidad'))),
  textos: new Map(),
  doc: null, docId: null, cargando: null,

  disponible() { return NATIVO && typeof Android.vozHablar === 'function'; },

  iniciar() {
    window.alVoz = e => this.alEvento(e);
    if (!localStorage.getItem('vozVelocidad')) this.velocidad = 1; // normal
    $('#btnVoz').onclick = () => this.abrir();
    $('#vozPlay').onclick = () => (this.sonando ? this.pausar() : this.seguir());
    $('#vozAnterior').onclick = () => this.saltar(-1);
    $('#vozSiguiente').onclick = () => this.saltar(1);
    $('#vozRapidez').onclick = () => this.cambiarVelocidad();
    $('#vozCerrar').onclick = () => this.cerrar();
  },

  /* ---------- reproductor ---------- */
  async abrir() {
    if (!this.disponible()) { avisar(T('El audiolibro funciona en el teléfono.')); return; }
    if (!Lector.l) return;
    if (Marcar.activo) Marcar.cerrar();
    this.activo = true;
    document.body.classList.add('leyendo');
    $('#barraVoz').classList.remove('oculto');
    Lupa.aplicar(true);
    this.estado(T('Preparando la voz…'));
    this.pintarBotones();
    const lista = await this.prepararVoz();
    if (!this.activo) return;
    if (!lista) { this.cerrar(); this.sinVoz(); return; }
    const p = this.primeraVisible();
    if (!p) { this.cerrar(); avisar(T('Ya estás al final del libro.')); return; }
    this.empezarEn(p, 0);
  },
  cerrar() {
    this.parar();
    this.activo = false;
    document.body.classList.remove('leyendo');
    $('#barraVoz').classList.add('oculto');
    this.limpiar();
    Lupa.aplicar(true);
  },
  pausar() {
    if (!this.sonando) return;
    this.parar();
    this.pintarBotones();
    this.estado(T('En pausa · página {p}', { p: this.pagina }));
  },
  seguir() {
    if (!this.activo) return;
    const vis = Lector.enFoco().map(k => Lector.paginaDe(k)).filter(Boolean);
    if (!vis.includes(this.pagina)) { this.pagina = vis[0] || this.primeraVisible(); this.frase = 0; }
    if (!this.pagina) return;
    this.empezarEn(this.pagina, this.frase);
  },
  parar() {
    this.ficha++;
    this.sonando = false;
    try { Android.vozParar(); } catch (e) { /* nada */ }
  },
  saltar(paso) {
    if (!this.activo || this.volteando) return;
    const info = this.textos.get(this.pagina);
    const n = info ? info.frases.length : 0;
    const f = this.frase + paso;
    if (f >= 0 && f < n) { this.empezarEn(this.pagina, f); return; }
    if (paso > 0) this.siguientePagina(this.ficha, true);
    else if (this.pagina > 1) this.irAPagina(this.pagina - 1, -1);
  },
  cambiarVelocidad() {
    this.velocidad = (this.velocidad + 1) % VELOCIDADES.length;
    const v = VELOCIDADES[this.velocidad];
    localStorage.setItem('vozVelocidad', String(v.v));
    this.pintarBotones();
    avisar(T('Velocidad: {v}', { v: T(v.nombre) }), 1400);
    if (this.sonando) this.empezarEn(this.pagina, this.frase);
  },
  pintarBotones() {
    const b = $('#vozPlay');
    b.classList.toggle('en-pausa', !this.sonando);
    b.dataset.ariaEs = this.sonando ? 'Pausa' : 'Leer';
    b.setAttribute('aria-label', T(b.dataset.ariaEs));
    $('#vozRapidez').textContent = VELOCIDADES[this.velocidad].ico;
  },
  estado(texto) { $('#vozEstado').textContent = texto; },

  /* ---------- la voz del teléfono ---------- */
  ponerVolumen() { if (Android.vozVolumen) Android.vozVolumen(Sonido.lector); },
  /* Al soltar la barra del volumen: si está leyendo, repite la frase con el volumen nuevo; si no, dice una de prueba. */
  async probarVolumen() {
    if (this.sonando) { this.empezarEn(this.pagina, this.frase); return; }
    if (this.activo || !await this.prepararVoz()) return;
    this.ponerVolumen();
    Android.vozHablar('volumen:' + Date.now(), T('Así se oye el lector.'), IDIOMA, 1);
  },
  prepararVoz() {
    if (this.voz === 'lista') return Promise.resolve(true);
    if (!this.esperaVoz) {
      this.esperaVoz = new Promise(listo => {
        this.vozLista = listo;
        setTimeout(() => listo(false), 15000);
        Android.vozIniciar();
      }).then(ok => { this.esperaVoz = null; return ok; });
    }
    return this.esperaVoz;
  },
  async sinVoz() {
    if (WEB) { avisar(T('No encontré una voz en este aparato para leer el libro.'), 4000); return; }
    const abrir = await Dialogo.preguntar(T('El teléfono necesita una voz'),
      T('Para leer en voz alta hace falta la app <b>«Servicios de voz de Google»</b> (o otra voz) con el idioma del libro. Revisa los ajustes de <b>Texto a voz</b> del teléfono.'),
      [{ texto: T('Cerrar'), clase: 'gris', valor: false }, { texto: T('Abrir ajustes de voz'), valor: true }]);
    if (abrir) Android.vozAjustes();
  },
  async faltaIdioma(codigo, lengua = this.idioma) {
    if (WEB) { WEB.vozAjustes(lengua); return; }
    const nombre = lengua === 'en' ? T('inglés') : T('español');
    const abrir = await Dialogo.preguntar(T('Falta la voz en {idioma}', { idioma: nombre }),
      codigo === -1 ? T('El teléfono tiene que descargar la voz en {idioma} una sola vez. Toca «Descargar la voz» y después inténtalo otra vez.', { idioma: nombre })
        : T('La voz de este teléfono no sabe leer en {idioma}. Puedes elegir otra en los ajustes de Texto a voz.', { idioma: nombre }),
      [{ texto: T('Cerrar'), clase: 'gris', valor: false }, { texto: T(codigo === -1 ? 'Descargar la voz' : 'Abrir ajustes de voz'), valor: true }]);
    if (abrir) { if (codigo === -1) Android.vozInstalar(); else Android.vozAjustes(); }
  },
  alEvento(e) {
    if (!e) return;
    if (e.e === 'lista' || e.e === 'sin-voz') {
      this.voz = e.e;
      if (this.vozLista) { this.vozLista(e.e === 'lista'); this.vozLista = null; }
      return;
    }
    if (e.e === 'pausa-app') {
      if (this.sonando) { this.ficha++; this.sonando = false; this.pintarBotones(); this.estado(T('En pausa · página {p}', { p: this.pagina })); }
      return;
    }
    const [fi, p, i] = String(e.id || '').split(':').map(Number);
    if (fi !== this.ficha || !this.sonando) return;
    const info = this.textos.get(p);
    const f = info && info.frases[i];
    if (!f) return;
    if (e.e === 'palabra') this.resaltar(p, f, { a: f.a + e.a, b: f.a + e.b });
    else if (e.e === 'termina' || e.e === 'error') {
      if (i + 1 < info.frases.length) this.empezarEn(p, i + 1);
      else this.siguientePagina(fi);
    }
  },

  /* ---------- leer ---------- */
  primeraVisible() {
    const L = Lector;
    for (const k of L.enFoco()) { const p = L.paginaDe(k); if (p) return p; }
    return L.actual === 1 ? Math.min(2, L.P) : null; // en la guarda: la primera página
  },
  async empezarEn(p, frase) {
    const ficha = ++this.ficha;
    try { Android.vozParar(); } catch (e) { /* nada */ }
    this.sonando = true;
    this.pagina = p;
    this.pintarBotones();
    let info = this.textos.get(p);
    if (!info) {
      this.estado(T('Buscando las palabras de la página {p}…', { p }));
      try { info = await this.texto(p); } catch (err) {
        console.warn('audiolibro', err);
        if (ficha !== this.ficha) return;
        this.sonando = false; this.pintarBotones();
        this.estado(T('No pude leer esta página'));
        return;
      }
      if (ficha !== this.ficha) return;
    }
    if (!this.idioma) this.idioma = this.detectarIdioma(info.texto);
    this.estado(T('Leyendo · página {p}', { p }));
    if (!info.frases.length) {
      // Página sin palabras (un dibujo): se deja mirar un momento y se sigue.
      this.limpiar();
      await esperar(2500);
      if (ficha === this.ficha) this.siguientePagina(ficha);
      return;
    }
    this.frase = frase < 0 ? info.frases.length - 1 : Math.min(frase, info.frases.length - 1);
    const f = info.frases[this.frase];
    this.resaltar(p, f, null);
    this.ponerVolumen();
    const r = Android.vozHablar(`${ficha}:${p}:${this.frase}`, f.voz, this.idioma, VELOCIDADES[this.velocidad].v);
    if (r !== 1) {
      this.sonando = false; this.pintarBotones();
      this.estado(T('En pausa · página {p}', { p }));
      if (r < 0) this.faltaIdioma(r); else this.sinVoz();
      return;
    }
    // La página siguiente se va preparando mientras tanto.
    if (this.frase >= info.frases.length - 2 && p < Lector.P) this.texto(p + 1).catch(() => {});
  },
  async siguientePagina(ficha, aMano) {
    const L = Lector;
    if (ficha !== this.ficha && !aMano) return;
    if (this.pagina >= L.P) { this.finDelLibro(); return; }
    const sig = this.pagina + 1;
    await this.irAPagina(sig, 0, aMano ? null : ficha);
  },
  async irAPagina(p, frase, ficha) {
    const L = Lector, k = L.indiceDe(p);
    if (ficha == null) ficha = ++this.ficha;
    try { Android.vozParar(); } catch (e) { /* nada */ }
    if (!L.enFoco().includes(k)) {
      this.volteando = true;
      this.limpiar();
      await L.irA(k);
      await esperar(Lupa.abierta ? 350 : ((L.pf && L.pf.getSettings().flippingTime) || 700) + 180);
      this.volteando = false;
    }
    if (ficha !== this.ficha || !this.activo) return;
    this.empezarEn(p, frase);
  },
  finDelLibro() {
    this.parar();
    this.pintarBotones();
    this.limpiar();
    this.estado(T('¡Fin del libro! 🏆'));
    Sonido.tocar('pegar', 0.8);
    avisar(T('¡Fin del libro! 🏆'), 3000);
  },
  /* La hoja se pasó con el dedo: sigue leyendo desde la página que quedó a la vista. */
  alVoltear() {
    if (!this.activo || this.volteando) return;
    // Si la página que se está leyendo sigue a la vista (la vuelta automática terminó tarde), no se interrumpe.
    if (this.sonando && Lector.enFoco().map(k => Lector.paginaDe(k)).includes(this.pagina)) return;
    const estabaSonando = this.sonando;
    this.parar();
    this.limpiar();
    clearTimeout(this.timerVuelta);
    this.timerVuelta = setTimeout(() => {
      if (!this.activo || this.volteando) return;
      const p = this.primeraVisible();
      if (!p) { this.pintarBotones(); this.estado(T('¡Fin del libro! 🏆')); return; }
      this.pagina = p; this.frase = 0;
      if (estabaSonando) this.empezarEn(p, 0);
      else { this.pintarBotones(); this.estado(T('En pausa · página {p}', { p })); }
    }, 650);
  },
  alCerrarLibro() {
    try { if (this.activo) this.cerrar(); } catch (e) { /* nada */ }
    this.textos.clear();
    this.idioma = null;
    const t = this.tarea;
    this.tarea = null; this.doc = null; this.docId = null; this.cargando = null;
    if (t) { try { t.destroy().catch(() => {}); } catch (e) { /* ya estaba cerrado */ } }
  },

  /* ---------- sacar el texto del PDF ---------- */
  pdfjs() {
    if (WEB) return WEB.pdfjs();
    if (!this.lib) {
      this.lib = import('./pdfjs/pdf.mjs').then(m => {
        m.GlobalWorkerOptions.workerSrc = new URL('pdfjs/pdf.worker.mjs', location.href).href;
        return m;
      });
      this.lib.catch(() => { this.lib = null; });
    }
    return this.lib;
  },
  documento() {
    const id = Lector.l.id;
    if (WEB) return WEB.documento(id); // la versión web ya tiene el PDF abierto para dibujar las hojas
    if (this.docId === id && this.cargando) return this.cargando;
    this.docId = id;
    this.cargando = (async () => {
      const lib = await this.pdfjs();
      const largo = Number(Android.pdfTamano(id));
      if (!(largo > 0)) throw new Error('No encontré el PDF');
      const PEDAZO = 1 << 17, TOPE = 1 << 22;
      const transporte = new lib.PDFDataRangeTransport(largo, null);
      // pdf.js pide pedazos del archivo y la app se los da: así no carga el libro entero en memoria.
      transporte.requestDataRange = async (ini, fin) => {
        for (let a = ini; a < fin; a += TOPE) {
          const b = Math.min(fin, a + TOPE);
          const r = await fetch(`/libro/${encodeURIComponent(id)}/trozo?a=${a}&b=${b}`);
          transporte.onDataRange(a, new Uint8Array(await r.arrayBuffer()));
        }
      };
      const tarea = lib.getDocument({
        range: transporte, length: largo, rangeChunkSize: PEDAZO,
        disableAutoFetch: true, disableStream: true, isEvalSupported: false, verbosity: 0,
      });
      const doc = await tarea.promise;
      if (this.docId !== id) { tarea.destroy().catch(() => {}); throw new Error('Se cambió de libro'); }
      this.tarea = tarea;
      this.doc = doc;
      return doc;
    })();
    this.cargando.catch(() => { if (this.docId === id) { this.cargando = null; this.docId = null; } });
    return this.cargando;
  },
  texto(p) {
    if (this.textos.has(p)) return Promise.resolve(this.textos.get(p));
    if (!this.pidiendo) this.pidiendo = new Map();
    if (this.pidiendo.has(p)) return this.pidiendo.get(p);
    const tarea = (async () => {
      const doc = await this.documento();
      const lib = await this.pdfjs();
      if (p < 1 || p > doc.numPages) return { texto: '', piezas: [], frases: [] };
      const pg = await doc.getPage(p);
      const vp = pg.getViewport({ scale: 1 });
      const contenido = await pg.getTextContent();
      const info = armarTexto(contenido.items, vp, lib.Util);
      pg.cleanup();
      this.textos.set(p, info);
      return info;
    })();
    this.pidiendo.set(p, tarea);
    tarea.finally(() => this.pidiendo.delete(p)).catch(() => {});
    return tarea;
  },
  detectarIdioma(t) {
    const es = (t.match(/\b(el|la|los|las|de|del|que|y|en|un|una|para|con|por|es|se|tu)\b/gi) || []).length;
    const en = (t.match(/\b(the|and|of|to|is|in|that|it|for|you|with|on|your|this)\b/gi) || []).length;
    return en > es * 1.3 ? 'en' : 'es';
  },

  /* ---------- resaltar lo que se está leyendo ---------- */
  capa(p) {
    if (Lupa.abierta && Lector.paginaDe(Lupa.k) === p) return $('#lupaHoja .lectura');
    const h = document.querySelector(`#huecoLibro .hoja[data-k="${Lector.indiceDe(p)}"] .lectura`);
    return h;
  },
  limpiar() { $$('.lectura').forEach(c => { c.innerHTML = ''; }); },
  resaltar(p, f, palabra) {
    const info = this.textos.get(p);
    const capa = this.capa(p);
    if (!info || !capa) return;
    if (capa.dataset.frase !== `${p}:${f.a}` || !palabra) {
      $$('.lectura').forEach(c => { if (c !== capa) c.innerHTML = ''; });
      const partes = cajas(info.piezas, f.a, f.b);
      if (partes[0] && !palabra) Lupa.seguir(partes[0]);
      capa.innerHTML = partes.map(c => marca('frase', c)).join('') + '<i class="palabra oculto"></i>';
      capa.dataset.frase = `${p}:${f.a}`;
    }
    const pal = capa.querySelector('.palabra');
    if (!pal) return;
    if (!palabra) { pal.classList.add('oculto'); return; }
    const c = cajas(info.piezas, palabra.a, palabra.b)[0];
    if (!c) return;
    Lupa.seguir(c);
    Object.assign(pal.style, estiloCaja(c));
    pal.classList.remove('oculto');
  },
};

/* ---------- ayudas para armar el texto ---------- */

/* Junta los pedacitos de texto del PDF en un solo texto, saltándose el encabezado y el número de página,
   y lo corta en frases. Cada pieza recuerda dónde está en la hoja (en fracciones de 0 a 1). */
function armarTexto(items, vp, Util) {
  const W = vp.width, H = vp.height;
  const crudos = [];
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const tx = Util.transform(vp.transform, it.transform);
    const alto = Math.hypot(tx[2], tx[3]) || Math.abs(it.height) || 10;
    const x = tx[4], base = tx[5];
    crudos.push({ s: it.str, eol: it.hasEOL, f: it.fontName, x, base, alto, ancho: Math.abs(it.width) * vp.scale });
  }
  // Tamaño de letra más común (pesado por cantidad de letras).
  const tam = [];
  for (const c of crudos) for (let i = 0; i < Math.min(c.s.trim().length, 200); i++) tam.push(c.alto);
  tam.sort((a, b) => a - b);
  const comun = tam.length ? tam[Math.floor(tam.length / 2)] : 10;

  const sirve = c => {
    const arriba = (c.base - c.alto) / H, abajo = c.base / H;
    const enMargen = arriba < 0.06 || abajo > 0.955;
    if (!enMargen) return true;
    const largo = c.s.trim().length;
    return !(largo < 40 || c.alto <= comun * 0.82);
  };

  let texto = '';
  const piezas = [];
  let ant = null;
  for (const c of crudos) {
    if (!c.s.trim()) { if (ant) { if (c.eol) ant.eol = true; if (c.s) ant.esp = true; } continue; }
    if (!sirve(c)) continue;
    // Letras repetidas una encima de otra (efecto de sombra o 3D): se cuentan una sola vez.
    if (ant && c.s === ant.s && Math.abs(c.x - ant.x) < W * 0.02 && Math.abs(c.base - ant.base) < H * 0.02) continue;
    if (ant) {
      const otroRenglon = ant.eol || Math.abs(c.base - ant.base) > Math.max(c.alto, ant.alto) * 0.5;
      if (otroRenglon) {
        const salto = c.base - ant.base;
        const cambioLetra = Math.abs(c.alto - ant.alto) > Math.max(c.alto, ant.alto) * 0.07 || c.f !== ant.f;
        const bloque = salto > Math.max(c.alto, ant.alto) * 1.75 || salto < -ant.alto || cambioLetra;
        if (/-$/.test(texto) && !bloque && /^[a-záéíóúñü]/.test(c.s)) texto = texto.slice(0, -1);
        else texto += bloque ? '\n' : ' ';
      } else if (!/\s$/.test(texto) && !/^\s/.test(c.s) && c.x - (ant.x + ant.ancho) > c.alto * (ant.esp ? 0.08 : 0.22)) { // si el libro trae el espacio escrito, basta una separación pequeña
        texto += ' ';
      }
    }
    const a = texto.length;
    texto += c.s;
    piezas.push({ s: c.s, a, b: texto.length, l: c.x / W, t: (c.base - c.alto * 0.86) / H, w: c.ancho / W, h: (c.alto * 1.12) / H });
    ant = c;
  }
  return { texto, piezas, frases: cortarFrases(texto) };
}

/* Corta el texto en frases: después de . ! ? … y en cada salto de bloque (títulos, recuadros). */
function cortarFrases(texto) {
  const frases = [];
  const fin = /[.!?…]+["»”’')\]]*(?=\s)|\n/g;
  let desde = 0, m;
  const agregar = (a, b) => {
    while (a < b && /\s/.test(texto[a])) a++;
    while (b > a && /\s/.test(texto[b - 1])) b--;
    if (b <= a) return;
    const trozo = texto.slice(a, b);
    if (!/[\p{L}\p{N}]/u.test(trozo)) return;
    // Frases muy largas se cortan en comas para que la voz no se trabe.
    if (trozo.length > 600) {
      const corte = trozo.lastIndexOf(', ', 500);
      if (corte > 100) { agregar(a, a + corte + 1); agregar(a + corte + 1, b); return; }
    }
    // Lo que la voz no debe pronunciar (viñetas, dibujitos) se cambia sin mover las letras de lugar.
    const voz = trozo.replace(/\n/g, ' ').replace(/[•·▪►▸✓✔✗★☆→←]/g, ',')
      .replace(/\p{Extended_Pictographic}\uFE0F?/gu, m => ' '.repeat(m.length));
    frases.push({ a, b, voz });
  };
  while ((m = fin.exec(texto))) {
    const b = m.index + m[0].length;
    agregar(desde, b);
    desde = b;
  }
  agregar(desde, texto.length);
  return frases;
}

/* Qué parte del ancho de un pedazo ocupan sus primeras i letras (se mide con una letra parecida). */
let medidor = null;
function fraccion(s, i) {
  if (i <= 0) return 0;
  if (i >= s.length) return 1;
  if (!medidor) { medidor = document.createElement('canvas').getContext('2d'); medidor.font = '100px Verdana, "DejaVu Sans", sans-serif'; }
  const total = medidor.measureText(s).width;
  return total > 0 ? medidor.measureText(s.slice(0, i)).width / total : i / s.length;
}

/* Rectángulos (uno por renglón) que cubren las letras a..b del texto. */
function cajas(piezas, a, b) {
  const out = [];
  for (const pz of piezas) {
    if (pz.b <= a || pz.a >= b) continue;
    const fa = fraccion(pz.s, Math.max(a, pz.a) - pz.a), fb = fraccion(pz.s, Math.min(b, pz.b) - pz.a);
    const c = { l: pz.l + pz.w * fa, t: pz.t, w: pz.w * (fb - fa), h: pz.h };
    const ult = out[out.length - 1];
    if (ult && Math.abs(ult.t - c.t) < c.h * 0.5 && c.l >= ult.l - 0.01) {
      const der = Math.max(ult.l + ult.w, c.l + c.w);
      ult.t = Math.min(ult.t, c.t); ult.h = Math.max(ult.h, c.h); ult.w = der - ult.l;
    } else out.push(c);
  }
  return out;
}
function estiloCaja(c) {
  const pad = 0.004;
  return {
    left: ((c.l - pad) * 100).toFixed(2) + '%', top: (c.t * 100).toFixed(2) + '%',
    width: ((c.w + pad * 2) * 100).toFixed(2) + '%', height: (c.h * 100).toFixed(2) + '%',
  };
}
function marca(clase, c) {
  const e = estiloCaja(c);
  return `<i class="${clase}" style="left:${e.left};top:${e.top};width:${e.width};height:${e.height}"></i>`;
}
