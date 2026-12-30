'use strict';
/* =========================================================
   Mi Biblioteca — biblioteca y lector de libros
   ========================================================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esperar = ms => new Promise(r => setTimeout(r, ms));
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
function crear(etiqueta, clase, html) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (html != null) e.innerHTML = html;
  return e;
}
function esc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const COLORES = [
  { nombre: 'rojo', c: '#e53935', oscura: true },
  { nombre: 'naranja', c: '#fb8c00' },
  { nombre: 'amarillo', c: '#fdd835' },
  { nombre: 'verde', c: '#43a047', oscura: true },
  { nombre: 'azul', c: '#1e88e5', oscura: true },
  { nombre: 'morado', c: '#8e24aa', oscura: true },
  { nombre: 'rosa', c: '#ec407a', oscura: true },
];
const esOscuro = c => (COLORES.find(x => x.c === c) || {}).oscura;

/* ---------------------------------------------------------
   Puente con Android (en la PC se simula con un servidor de prueba)
   --------------------------------------------------------- */
const NATIVO = typeof window.Android !== 'undefined';
/* En iPhone y iPad no hay Android: web/web.js pone un «Android» de reemplazo, hecho para el navegador. */
const WEB = NATIVO && Android.web ? Android : null;
const Puente = {
  async libros() {
    if (NATIVO) return JSON.parse(await Android.libros());
    const r = await fetch('/api/libros', { cache: 'no-store' });
    const lista = await r.json();
    for (const l of lista) {
      const e = localStorage.getItem('estado-' + l.id);
      if (e) l.estado = JSON.parse(e);
    }
    return lista;
  },
  guardarEstado(l) {
    const t = JSON.stringify(l.crudo);
    if (NATIVO) Android.guardarEstado(l.id, t);
    else localStorage.setItem('estado-' + l.id, t);
  },
  agregarLibro() {
    if (NATIVO) Android.agregarLibro();
    else avisar(T('En la PC de prueba no se pueden agregar libros.'));
  },
  /* Un cuento de la galería: se descarga y se guarda igual que un archivo del teléfono. */
  agregarDeInternet(url) {
    if (NATIVO) Android.agregarDeInternet(url);
    else avisar(T('En la PC de prueba no se pueden agregar libros.'));
  },
  async eliminarLibro(id) {
    if (NATIVO) await Android.eliminarLibro(id);
    else localStorage.removeItem('estado-' + id);
  },
  pantalla(encendida) {
    try { if (NATIVO && Android.pantallaEncendida) Android.pantallaEncendida(!!encendida); } catch (e) { /* nada */ }
  },
  esCompleta() {
    try { return NATIVO ? !!Android.esPantallaCompleta() : localStorage.getItem('pantallaCompleta') === 'si'; } catch (e) { return false; }
  },
  ponerCompleta(activar) {
    try { if (NATIVO) Android.pantallaCompleta(!!activar); else localStorage.setItem('pantallaCompleta', activar ? 'si' : 'no'); } catch (e) { /* nada */ }
  },
  zonaSinGestos(r) {
    try { if (NATIVO && Android.zonaSinGestos) Android.zonaSinGestos(r ? r.left : 0, r ? r.top : 0, r ? r.width : 0, r ? r.height : 0); } catch (e) { /* nada */ }
  },
  recorte() {
    try { if (NATIVO && Android.recorte) return JSON.parse(Android.recorte()); } catch (e) { /* sin datos */ }
    return { l: 0, t: 0, r: 0, b: 0 };
  },
  vibrar(ms) {
    if (typeof Ajustes !== 'undefined' && !Ajustes.vibrar) return;
    try { if (NATIVO) Android.vibrar(ms); else if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* sin vibración */ }
  },
  pagina: (l, pdf, w) => `/libro/${encodeURIComponent(l.id)}/pagina/${pdf}?w=${w}&v=${l.version}`,
  mini: (l, pdf) => `/libro/${encodeURIComponent(l.id)}/miniatura/${pdf}?v=${l.version}`,
  portada: l => `/libro/${encodeURIComponent(l.id)}/portada?v=${l.version}`,
  /* Poner esas imágenes. Android las entrega por su dirección; en la versión web hay que
     dibujarlas primero, así que aparecen un poquito después (web.js se encarga). */
  poner(img, url) { if (WEB) WEB.ponerImagen(img, url); else img.src = url; },
  quitar(img) { if (WEB) WEB.quitarImagen(img); else img.removeAttribute('src'); },
  tiene(img) { return WEB ? WEB.tieneImagen(img) : !!img.getAttribute('src'); },
  ponerFondo(el, url) { if (WEB) WEB.ponerFondo(el, url); else el.style.backgroundImage = `url("${url}")`; },
  /* Las que se escriben dentro de un texto HTML van con data-pag en vez de src. */
  ponerTodas(cont) { $$('img[data-pag]', cont).forEach(i => this.poner(i, i.dataset.pag)); },
};

function normalizar(l) {
  l.crudo = l.estado || {}; // todo lo que se guarda del libro: lo del perfil principal, y en «perfiles» lo de los demás
  l.estado = Perfiles.parte(l.crudo); // la página, los marcadores y las marcas de quien está leyendo
  l.version = l.actualizado || l.agregado || 1;
  if (!l.ancho || !l.alto) { l.ancho = 595; l.alto = 842; }
  return l;
}
const tituloDe = l => l.crudo.tituloPropio || l.titulo || 'Libro';

/* ---------------------------------------------------------
   Sonidos (hojas, ráfaga al ojear, cerrar el libro…)
   --------------------------------------------------------- */
const Sonido = {
  ctx: null, buf: {}, activo: localStorage.getItem('sonido') !== 'no', ultimoTic: 0,
  volumen: parseFloat(localStorage.getItem('volumen') || '0.8'),      // el de los efectos
  lector: parseFloat(localStorage.getItem('volumenLector') || '1'), // el de la voz que lee
  async cargar() {
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { return; }
    const nombres = ['hoja1', 'hoja2', 'hoja3', 'rafaga', 'tic', 'cerrar', 'abrir', 'pegar'];
    await Promise.all(nombres.map(async n => {
      try {
        const r = await fetch('sonidos/' + n + '.mp3');
        this.buf[n] = await this.ctx.decodeAudioData(await r.arrayBuffer());
      } catch (e) { /* sin ese sonido */ }
    }));
  },
  desbloquear() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); },
  tocar(n, vol = 1, vel) {
    if (!this.activo || !this.ctx || !this.buf[n]) return;
    this.desbloquear();
    const s = this.ctx.createBufferSource();
    s.buffer = this.buf[n];
    s.playbackRate.value = vel || (0.93 + Math.random() * 0.14);
    const g = this.ctx.createGain();
    g.gain.value = vol * this.volumen;
    s.connect(g).connect(this.ctx.destination);
    s.start();
  },
  hoja() { this.tocar('hoja' + (1 + Math.floor(Math.random() * 3)), 0.9); },
  /* Roce del lápiz o del resaltador sobre el papel: suena más fuerte cuanto más rápido va el dedo. */
  rayarEmpezar(herr) {
    if (!this.activo || !this.ctx) return;
    this.desbloquear();
    this.rayarFin();
    const ctx = this.ctx;
    if (!this.ruido) {
      const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      let suave = 0;
      for (let i = 0; i < n; i++) {
        const blanco = Math.random() * 2 - 1;
        suave = suave * 0.6 + blanco * 0.4;
        d[i] = (Math.random() < 0.02 ? blanco * 2.2 : suave); // granitos del papel
      }
      this.ruido = b;
    }
    const s = ctx.createBufferSource();
    s.buffer = this.ruido; s.loop = true;
    s.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = herr === 'lapiz' ? 3800 : herr === 'borrador' ? 700 : 1500;
    f.Q.value = herr === 'lapiz' ? 0.8 : 0.5;
    const g = ctx.createGain();
    g.gain.value = 0;
    s.connect(f).connect(g).connect(ctx.destination);
    s.start();
    this.raya = { s, g, max: herr === 'lapiz' ? 0.5 : herr === 'borrador' ? 0.7 : 0.35 };
  },
  rayarVelocidad(v) {
    const r = this.raya;
    if (!r) return;
    r.g.gain.setTargetAtTime(Math.min(1, v / 0.9) * r.max * this.volumen, this.ctx.currentTime, 0.03);
  },
  rayarFin() {
    const r = this.raya;
    if (!r) return;
    this.raya = null;
    r.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    try { r.s.stop(this.ctx.currentTime + 0.3); } catch (e) { /* ya parado */ }
  },
  tic() {
    const t = performance.now();
    if (t - this.ultimoTic < 35) return;
    this.ultimoTic = t;
    this.tocar('tic', 0.5, 0.9 + Math.random() * 0.3);
  },
  alternar() {
    this.activo = !this.activo;
    localStorage.setItem('sonido', this.activo ? 'si' : 'no');
    $('#btnSonido').classList.toggle('apagado', !this.activo);
  },
};

/* ---------------------------------------------------------
   Avisos y diálogos
   --------------------------------------------------------- */
let temporizadorAviso;
/* ---------------------------------------------------------
   PANTALLA COMPLETA: el libro usa toda la pantalla, también la franja de la cámara
   --------------------------------------------------------- */
const Pantalla = {
  completa: false,
  recorte: { l: 0, t: 0, r: 0, b: 0 },
  iniciar() {
    this.completa = Puente.esCompleta();
    this.leerRecorte();
    this.pintar();
    window.alCambiarRecorte = () => { this.leerRecorte(); if (Lector.l) Lector.reconstruir(); };
  },
  leerRecorte() { this.ponerRecorte(Puente.recorte()); },
  ponerRecorte(r) {
    this.recorte = { l: +r.l || 0, t: +r.t || 0, r: +r.r || 0, b: +r.b || 0 };
    const st = document.documentElement.style;
    for (const k of ['l', 't', 'r', 'b']) st.setProperty('--sa-' + k, this.recorte[k] + 'px');
  },
  pintar() {
    document.body.classList.toggle('completa', this.completa);
    const b = $('#btnCompleta');
    b.classList.toggle('activo', this.completa);
    b.dataset.ariaEs = this.completa ? 'Salir de pantalla completa' : 'Pantalla completa';
    b.setAttribute('aria-label', T(b.dataset.ariaEs));
  },
  alternar() {
    this.completa = !this.completa;
    Puente.ponerCompleta(this.completa); // la parte nativa lo anota al instante
    this.leerRecorte();
    this.pintar();
    if (Lector.l) {
      Lector.reconstruir();
      Lector.mostrarBarras(!this.completa);
    }
    avisar(T(this.completa ? 'Pantalla completa: toca el centro de la hoja para ver los botones.' : 'Pantalla normal'));
  },
};

function avisar(texto, ms = 2600) {
  const a = $('#aviso');
  a.textContent = texto;
  a.classList.add('visible');
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => a.classList.remove('visible'), ms);
}
const Dialogo = {
  abierto: false,
  abrir(html, alMontar) {
    const d = $('#dialogo');
    d.onclick = null; // lo que hacían los toques en la ventana anterior no vale para esta
    d.innerHTML = html;
    $('#velo').classList.remove('oculto');
    d.classList.remove('oculto');
    this.abierto = true;
    if (alMontar) alMontar(d);
  },
  cerrar() {
    $('#velo').classList.add('oculto');
    $('#dialogo').classList.add('oculto');
    $('#dialogo').innerHTML = '';
    $('#dialogo').onclick = null;
    this.abierto = false;
  },
  preguntar(titulo, texto, botones) {
    return new Promise(resolver => {
      this.abrir(`<h3>${esc(titulo)}</h3><p>${texto}</p><div class="botones">${botones.map((b, i) =>
        `<button class="btn-grande ${b.clase || ''}" data-i="${i}">${esc(b.texto)}</button>`).join('')}</div>`, d => {
        $$('[data-i]', d).forEach(b => b.onclick = () => { this.cerrar(); resolver(botones[+b.dataset.i].valor); });
      });
    });
  },
};

/* ---------------------------------------------------------
   Color de cada libro (sacado de su portada)
   --------------------------------------------------------- */
function rgbAHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [Math.round(h), s, l];
}
function colorDe(img) {
  try {
    const c = document.createElement('canvas');
    c.width = 24; c.height = 34;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, 24, 34);
    const d = x.getImageData(0, 0, 24, 34).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      const w = 0.15 + (mx - mn) / 255;
      r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; n += w;
    }
    const [h, s] = rgbAHsl(r / n, g / n, b / n);
    return {
      oscuro: `hsl(${h}, ${Math.round(limitar(s * 1.1, 0.25, 0.6) * 100)}%, 25%)`,
      claro: `hsl(${h}, ${Math.round(limitar(s, 0.2, 0.42) * 100)}%, 76%)`,
    };
  } catch (e) {
    return { oscuro: '#2e5d2e', claro: '#a9cfa0' };
  }
}

/* ---------------------------------------------------------
   BIBLIOTECA
   --------------------------------------------------------- */
let LIBROS = [];
const Biblioteca = {
  anchoPintado: 0, libreras: [], visibles: [], cual: 0, tipo: 'todos', quieta: 'todos',
  async cargar(resaltarId) {
    try {
      LIBROS = (await Puente.libros()).map(normalizar);
    } catch (e) {
      LIBROS = [];
    }
    LIBROS.sort((a, b) => (b.agregado || 0) - (a.agregado || 0));
    this.pintar(resaltarId);
  },
  /* Las libreras: todos los libros y, al lado, una por cada tipo que se use. */
  armar() {
    const libros = this.visibles = LIBROS.filter(l => Perfiles.puedeVer(l)), tipos = Tipos.usados(libros);
    const r = [{ id: 'todos', nombre: '📚 ' + T(Perfiles.esAdulto() ? 'Todos mis libros' : 'Mis libros'), libros }];
    for (const t of tipos) r.push({ id: t, nombre: Tipos.dibujo(t) + ' ' + Tipos.nombre(t), libros: libros.filter(l => l.crudo.tipo === t) });
    const sin = libros.filter(l => !l.crudo.tipo);
    if (!Perfiles.esAdulto() && tipos.length === 1 && !sin.length) return r.slice(0, 1); // saldría dos veces lo mismo
    if (tipos.length && sin.length && Perfiles.esAdulto()) r.push({ id: 'sin', nombre: '❔ ' + T('Sin clasificar'), libros: sin });
    return r;
  },
  pintar(resaltarId) {
    const cont = $('#estantes'), bib = $('#biblioteca');
    const arriba = bib.scrollTop, adulto = Perfiles.esAdulto();
    this.libreras = this.armar();
    if (resaltarId) this.tipo = 'todos';
    this.cual = Math.max(0, this.libreras.findIndex(x => x.id === this.tipo));
    this.tipo = this.libreras[this.cual].id;
    cont.innerHTML = '';
    const W = bib.clientWidth || window.innerWidth, H = window.innerHeight;
    this.anchoPintado = window.innerWidth;
    // Cuatro libros por estante en el teléfono; más si la pantalla es ancha.
    const sep = Math.round(limitar(W * 0.026, 9, 26));
    const ancho = Math.floor(limitar((W - 44 - 3 * sep) / 4, 56, Math.min(150, Math.max(100, H * 0.32))));
    const altoMax = Math.round(ancho * 1.42);
    const porFila = Math.max(4, Math.floor((W - 44 + sep) / (ancho + sep)));
    const extras = adulto ? [{ agregar: true }, { galeria: true }] : [];
    const filasMin = Math.max(2, Math.ceil((H - 150) / (altoMax + 62)));
    const filas = Math.max(filasMin, ...this.libreras.map(x => Math.ceil((x.libros.length + extras.length) / porFila)));
    cont.style.setProperty('--alto-fila', (altoMax + 4) + 'px');
    cont.style.setProperty('--separacion', sep + 'px');
    cont.classList.toggle('chicos', ancho < 104);
    for (const x of this.libreras) {
      const mueble = crear('div', 'mueble');
      mueble.dataset.tipo = x.id;
      const items = x.libros.map(l => ({ l })).concat(extras);
      for (let f = 0; f < filas; f++) {
        const estante = crear('div', 'estante');
        const fila = crear('div', 'fila' + (items.length > f * porFila ? ' con-libros' : ''));
        for (const it of items.slice(f * porFila, (f + 1) * porFila)) {
          if (it.agregar) fila.appendChild(this.tarjetaAgregar(ancho, Math.round(ancho * 1.414)));
          else if (it.galeria) fila.appendChild(this.tarjetaGaleria(ancho, Math.round(ancho * 1.414)));
          else fila.appendChild(this.tarjetaLibro(it.l, ancho, it.l.id === resaltarId));
        }
        estante.appendChild(fila);
        estante.appendChild(crear('div', 'tabla'));
        mueble.appendChild(estante);
      }
      cont.appendChild(mueble);
    }
    const nl = this.visibles.length;
    if (!nl) {
      const av = crear('div', 'aviso-vacio', !adulto ? T('📚 <b>Todavía no hay libros para ti.</b><br>Pídele a una persona adulta que elija cuáles puedes leer.') : WEB ? T('📚 <b>Tu biblioteca todavía está vacía.</b><br>Toca el espacio con el <b>+</b> y elige un libro: <b>PDF, EPUB, Kindle, Word, cómics</b> y más. ' +
        'Si te lo enviaron por WhatsApp, primero ábrelo, toca compartir y elige <b>«Guardar en Archivos»</b>. O empieza con los <b>cuentos gratis</b> 🎁.') : T('📚 <b>Tu biblioteca todavía está vacía.</b><br>Cuando te envíen un libro por WhatsApp, tócalo y elige ' +
        '<b>«Guardar en Mi Biblioteca»</b>. También puedes tocar el espacio con el <b>+</b> para buscarlo en el teléfono, o empezar con los <b>cuentos gratis</b> 🎁.'));
      cont.firstChild.insertBefore(av, cont.firstChild.children[adulto ? 1 : 0] || null);
    }
    const marcas = this.visibles.reduce((s, l) => s + l.estado.marcadores.length, 0);
    $('#cuenta').textContent = nl === 0 ? T('Aquí aparecerán tus libros') :
      T(nl === 1 ? '1 libro' : '{n} libros', { n: nl }) + (marcas ? ' · ' + T(marcas === 1 ? '1 marcador' : '{n} marcadores', { n: marcas }) : '');
    this.pintarNav();
    cont.scrollLeft = this.cual * cont.clientWidth;
    bib.scrollTop = arriba;
  },

  /* ---------- pasar de una librera a otra ---------- */
  iniciar() {
    const cont = $('#estantes');
    let quieto;
    cont.addEventListener('scroll', () => {
      const n = limitar(Math.round(cont.scrollLeft / (cont.clientWidth || 1)), 0, this.libreras.length - 1);
      if (n !== this.cual) { this.cual = n; this.tipo = this.libreras[n].id; this.pintarNav(); }
      clearTimeout(quieto);
      quieto = setTimeout(() => {
        if (this.quieta === this.tipo) return;
        this.quieta = this.tipo;
        $('#biblioteca').scrollTo({ top: 0, behavior: 'smooth' }); // la otra librera se empieza a ver desde arriba
      }, 140);
    }, { passive: true });
    $('#navLibreras').onclick = e => {
      const b = e.target.closest('[data-paso]');
      if (b) this.ir(this.cual + +b.dataset.paso);
    };
  },
  ir(n) {
    if (n < 0 || n >= this.libreras.length) return;
    const cont = $('#estantes');
    cont.scrollTo({ left: n * cont.clientWidth, behavior: 'smooth' });
    Sonido.tocar('tic', 0.5);
  },
  pintarNav() {
    const nav = $('#navLibreras'), n = this.libreras.length;
    nav.classList.toggle('oculto', n < 2);
    if (n < 2) return;
    nav.innerHTML = `<button data-paso="-1" aria-label="${T('Librera anterior')}"${this.cual ? '' : ' disabled'}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button>
      <div aria-live="polite"><b>${esc(this.libreras[this.cual].nombre)}</b><span>${this.libreras.map((x, i) => `<i${i === this.cual ? ' class="si"' : ''}></i>`).join('')}</span></div>
      <button data-paso="1" aria-label="${T('Librera siguiente')}"${this.cual < n - 1 ? '' : ' disabled'}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></button>`;
  },
  /* El dibujo de un libro en la librera que se está viendo (el mismo libro también está en «Todos»). */
  elemento(id) {
    const s = `.libro-estante[data-id="${CSS.escape(id)}"]`, m = $$('#estantes .mueble')[this.cual];
    return (m && $(s, m)) || $(s);
  },
  tarjetaLibro(l, ancho, resaltar) {
    const alto = Math.round(ancho * l.alto / l.ancho);
    const grosor = Math.round(limitar(l.paginas / 7, 12, 30) * ancho / 150);
    const el = crear('div', 'libro-estante' + (resaltar ? ' recien' : ''));
    el.dataset.id = l.id;
    el.style.setProperty('--w', ancho + 'px');
    el.style.setProperty('--h', alto + 'px');
    el.style.setProperty('--g', grosor + 'px');
    if (l.color) el.style.setProperty('--color', l.color.oscuro);
    const p = l.estado.separador || l.estado.ultimaPagina || 1, P = l.paginas, corta = ancho < 104 && String(p).length + String(P).length > 4;
    let placa;
    if (l.estado.nuevo) placa = T(ancho < 104 ? '¡NUEVO!' : 'Sin abrir');
    else if (p >= P) placa = T('¡Terminado! 🏆');
    else placa = `${T(corta ? '{p} de {P}' : 'Pág. {p} de {P}', { p, P })}<i><b style="width:${Math.round(p / P * 100)}%"></b></i>`;
    el.innerHTML = `<div class="sombra-suelo"></div>
      <div class="libro3d">
        <div class="cara trasera"></div><div class="cara cantos"></div><div class="cara arriba"></div>
        <div class="cara lomo"><span>${esc(tituloDe(l))}</span></div>
        ${l.estado.separador ? `<div class="separador-estante">${Separador.dibujo()}</div>` : ''}
        <div class="cara frente"><img alt="" draggable="false"><div class="brillo"></div>${l.estado.nuevo ? '<div class="cinta-nuevo">' + T('¡NUEVO!') + '</div>' : ''}</div>
      </div>
      <div class="placa${l.estado.nuevo ? ' nueva' : ''}">${placa}</div>`;
    const img = $('.frente img', el);
    img.onload = () => {
      if (!l.color) l.color = colorDe(img);
      el.style.setProperty('--color', l.color.oscuro);
    };
    Puente.poner(img, Puente.portada(l));
    presionable(el, () => abrirLibro(l, el), () => { if (Perfiles.esAdulto()) menuLibro(l); else abrirLibro(l, el); });
    return el;
  },
  tarjetaAgregar(ancho, alto) {
    const el = crear('button', 'agregar', '<b>+</b>' + T('Agregar libro'));
    el.style.setProperty('--w', ancho + 'px');
    el.style.setProperty('--h', alto + 'px');
    el.addEventListener('click', () => Puente.agregarLibro());
    return el;
  },
  tarjetaGaleria(ancho, alto) {
    const el = crear('button', 'agregar gratis', '<b>🎁</b>' + T('Cuentos gratis'));
    el.style.setProperty('--w', ancho + 'px');
    el.style.setProperty('--h', alto + 'px');
    el.addEventListener('click', () => Galeria.abrir());
    return el;
  },
};

/** Distingue un toque de mantener presionado (para el menú del libro). */
function presionable(el, alTocar, alMantener) {
  let x0 = 0, y0 = 0, timer = null, largo = false, activo = false;
  el.addEventListener('pointerdown', e => {
    activo = true; largo = false; x0 = e.clientX; y0 = e.clientY;
    el.classList.add('tocado');
    timer = setTimeout(() => {
      largo = true; activo = false;
      el.classList.remove('tocado');
      Puente.vibrar(25);
      alMantener();
    }, 600);
  });
  el.addEventListener('pointermove', e => {
    if (activo && Math.hypot(e.clientX - x0, e.clientY - y0) > 12) {
      activo = false; clearTimeout(timer); el.classList.remove('tocado');
    }
  });
  const fin = cancelado => {
    clearTimeout(timer);
    if (!activo) { el.classList.remove('tocado'); return; }
    activo = false;
    if (!largo && !cancelado) setTimeout(() => { el.classList.remove('tocado'); alTocar(); }, 110);
    else el.classList.remove('tocado');
  };
  el.addEventListener('pointerup', () => fin(false));
  el.addEventListener('pointercancel', () => fin(true));
  el.addEventListener('contextmenu', e => e.preventDefault());
}

function menuLibro(l) {
  Dialogo.abrir(`<h3>${esc(tituloDe(l))}</h3>
    <p>${T('{n} páginas', { n: l.paginas })} · ${T(l.estado.marcadores.length === 1 ? '1 marcador' : '{n} marcadores', { n: l.estado.marcadores.length })}</p>
    <div class="menu-libro">
      <button class="btn-grande" data-a="abrir">${T('📖 Abrir el libro')}</button>
      <button class="btn-grande gris" data-a="tipo">${T(Perfiles.hayNinos() ? '🏷️ Tipo y edad' : '🏷️ Tipo de libro')}</button>
      ${Envios.disponible() ? `<button class="btn-grande gris" data-a="amigo">${LOGO_COMPARTIR}${T('Compartir')}</button>` : ''}
      <button class="btn-grande gris" data-a="nombre">${T('✏️ Cambiar el nombre')}</button>
      <button class="btn-grande rojo" data-a="quitar">${T('🗑️ Quitar de la biblioteca')}</button>
      <button class="btn-grande gris" data-a="cancelar">${T('Cancelar')}</button>
    </div>`, d => {
    d.onclick = async e => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const a = b.dataset.a;
      Dialogo.cerrar();
      if (a === 'abrir') {
        const el = Biblioteca.elemento(l.id);
        if (el) abrirLibro(l, el);
      } else if (a === 'nombre') cambiarNombre(l);
      else if (a === 'tipo') Tipos.elegir(l);
      else if (a === 'amigo') Envios.aQuien(l);
      else if (a === 'quitar') {
        const ok = await Dialogo.preguntar(T('¿Quitar este libro?'),
          T('Se borrará <b>{titulo}</b> de este teléfono, junto con sus marcadores. Lo puedes volver a agregar cuando quieras.', { titulo: esc(tituloDe(l)) }),
          [{ texto: T('Cancelar'), clase: 'gris', valor: false }, { texto: T('Sí, quitar'), clase: 'rojo', valor: true }]);
        if (ok) {
          await Puente.eliminarLibro(l.id);
          await Biblioteca.cargar();
          avisar(T('Libro quitado de la biblioteca'));
        }
      }
    };
  });
}

function cambiarNombre(l) {
  Dialogo.abrir(`<h3>${T('Cambiar el nombre')}</h3>
    <label for="nuevoNombre">${T('Nombre del libro en la biblioteca')}</label>
    <input id="nuevoNombre" type="text" maxlength="60" value="${esc(tituloDe(l))}">
    <div class="botones">
      <button class="btn-grande gris" data-a="original">${T('Nombre original')}</button>
      <button class="btn-grande" data-a="guardar">${T('Guardar')}</button>
    </div>`, d => {
    const entrada = $('#nuevoNombre', d);
    $('[data-a=original]', d).onclick = () => { l.crudo.tituloPropio = ''; Puente.guardarEstado(l); Dialogo.cerrar(); Biblioteca.pintar(); };
    $('[data-a=guardar]', d).onclick = () => {
      const t = entrada.value.trim();
      l.crudo.tituloPropio = t && t !== l.titulo ? t : '';
      Puente.guardarEstado(l);
      Dialogo.cerrar();
      Biblioteca.pintar();
    };
  });
}

/* ---------------------------------------------------------
   ABRIR Y CERRAR UN LIBRO (con animación)
   --------------------------------------------------------- */
let animando = false;
async function abrirLibro(l, el) {
  if (!Permiso.aprobado()) { Permiso.mostrar(); return; }
  if (Lector.l || animando) return;
  animando = true;
  Sonido.desbloquear();
  const img = $('.frente img', el);
  if (!l.color && img.complete && img.naturalWidth) l.color = colorDe(img);
  const r = img.getBoundingClientRect();
  const clon = crear('img', 'clon-portada');
  clon.src = img.src;
  Object.assign(clon.style, {
    left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px',
    transform: 'perspective(900px) rotateY(24deg)',
  });
  document.body.appendChild(clon);
  const lector = $('#lector');
  lector.classList.add('entrando');
  lector.classList.remove('oculto');
  Lector.abrir(l);
  Puente.pantalla(Ajustes.encendida);
  const destino = Lector.rectPortada();
  Sonido.tocar('abrir', 0.7);
  await esperar(30);
  clon.style.transition = 'all .5s cubic-bezier(.25,.8,.25,1)';
  Object.assign(clon.style, {
    left: destino.left + 'px', top: destino.top + 'px', width: destino.width + 'px', height: destino.height + 'px',
    transform: 'none',
  });
  await esperar(380);
  lector.classList.remove('entrando');
  await esperar(330);
  clon.remove();
  // Mientras se lee, la librera se apaga: sus libros en 3D gastaban más memoria de dibujo que el libro abierto,
  // y en algunos teléfonos no alcanzaba: la hoja parpadeaba al pasarla.
  document.body.classList.add('libro-abierto');
  if (l.estado.nuevo) { l.estado.nuevo = false; Puente.guardarEstado(l); }
  animando = false;
  const sep = l.estado.separador;
  const p = sep || l.estado.ultimaPagina || 1;
  if (!localStorage.getItem('ayudaVista')) {
    $('#ayudaLector').classList.remove('oculto');
  } else if (p > 1) {
    await esperar(120);
    Lector.irA(Lector.indiceDe(p));
    if (sep) avisar(T('Se abrió donde dejaste el separador: página {p}.', { p: sep }), 3200);
  }
}

async function cerrarLibro(sinAnimacion) {
  const L = Lector, l = L.l;
  if (!l || animando) return;
  Marcar.cerrar();
  Marcar.pila = [];
  Diccionario.cerrar();
  try { Audiolibro.alCerrarLibro(); } catch (e) { console.warn('audiolibro', e); }
  animando = true;
  clearTimeout(L.timerGuardar);
  l.estado.ultimaPagina = L.paginaActual();
  Puente.guardarEstado(l);
  Lupa.cerrar(true);
  Cuadricula.cerrar();
  PanelMarcadores.cerrar();
  Dialogo.cerrar();
  $('#ayudaLector').classList.add('oculto');
  document.body.classList.remove('libro-abierto');
  Biblioteca.pintar();
  const lector = $('#lector');
  if (!sinAnimacion) {
    Sonido.tocar('cerrar', 0.9);
    const clon = crear('img', 'clon-portada');
    Puente.poner(clon, Puente.portada(l));
    const destino = L.rectPortada();
    Object.assign(clon.style, { left: destino.left + 'px', top: destino.top + 'px', width: destino.width + 'px', height: destino.height + 'px' });
    document.body.appendChild(clon);
    lector.classList.add('entrando');
    await esperar(40);
    const el = $('.frente img', Biblioteca.elemento(l.id) || document.createElement('i'));
    if (el) {
      const r = el.getBoundingClientRect();
      clon.style.transition = 'all .45s cubic-bezier(.4,0,.2,1)';
      Object.assign(clon.style, {
        left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px',
        transform: 'perspective(900px) rotateY(24deg)',
      });
    }
    await esperar(470);
    clon.remove();
  }
  lector.classList.add('oculto');
  lector.classList.remove('entrando');
  L.cerrar();
  Puente.pantalla(false);
  Puente.zonaSinGestos(null);
  animando = false;
}

/* ---------------------------------------------------------
   LECTOR
   --------------------------------------------------------- */
function cubeta(px) {
  for (const c of [600, 900, 1200, 1600]) if (px <= c * 1.1) return c;
  return 1600;
}
function capas(n, dir) {
  const s = [];
  for (let i = 1; i <= n; i++) s.push(`${dir * i}px ${(i * 0.45).toFixed(1)}px 0 ${i % 2 ? '#e6dfcf' : '#cbc1ab'}`);
  if (n) s.push(`${dir * (n + 1)}px ${((n + 1) * 0.45).toFixed(1)}px 3px rgba(0,0,0,.35)`);
  return s.join(',') || 'none';
}

const Lector = {
  l: null, pf: null, N: 0, P: 0, doble: false, pw: 0, ph: 0, x: 0, y: 0, actual: 0,
  hojas: [], imgs: [], saltando: false, timerBarras: null, timerGuardar: null,
  ultimoToque: 0, timerToque: null, medidaAnterior: '',

  abrir(l) {
    this.l = l;
    this.P = l.paginas;
    this.N = this.P + 3 + (this.P % 2 === 0 ? 1 : 0);
    const color = l.color || { oscuro: '#2e5d2e', claro: '#a9cfa0' };
    const lector = $('#lector');
    lector.style.setProperty('--color', color.oscuro);
    lector.style.setProperty('--color-claro', color.claro);
    lector.style.setProperty('--proporcion', l.ancho / l.alto);
    $('#tituloLector').textContent = tituloDe(l);
    $('#btnSonido').classList.toggle('apagado', !Sonido.activo);
    this.construir(0);
    this.mostrarBarras(true);
  },
  cerrar() {
    if (this.pf) { try { this.pf.destroy(); } catch (e) { /* ya estaba destruido */ } }
    this.pf = null;
    $('#huecoLibro').innerHTML = '';
    $('#pestanasAtras').innerHTML = '';
    $('#pestanasDelante').innerHTML = '';
    this.hojas = []; this.imgs = [];
    this.l = null;
  },

  /* --- numeración: hoja del libro (k) ↔ página del PDF --- */
  tipo(k) {
    if (k === 0) return 'portada';
    if (k === 1) return 'guarda';
    if (k <= this.P) return 'pagina';
    if (k === this.N - 1) return 'contra';
    if (k === this.N - 2) return 'guarda';
    return 'blanca';
  },
  pdfDe(k) { return k === 0 ? 0 : (k >= 2 && k <= this.P ? k - 1 : null); },
  paginaDe(k) { const p = this.pdfDe(k); return p == null ? null : p + 1; },
  indiceDe(pagina) { return pagina <= 1 ? 0 : limitar(pagina, 2, this.P); },
  visibles() {
    const k = this.actual;
    if (!this.doble || k === 0 || k === this.N - 1) return [k];
    const izq = k % 2 === 1 ? k : k - 1;
    return [izq, izq + 1];
  },
  /* Las hojas que se están mirando: la ampliada, si hay zoom, o las que están a la vista. */
  enFoco() { return Lupa.abierta ? [Lupa.k] : this.visibles(); },
  paginaActual() {
    for (const k of this.enFoco()) { const p = this.paginaDe(k); if (p) return p; }
    return this.actual > this.P ? this.P : 1;
  },
  grupoDe(k) { return this.doble ? (k === 0 ? 0 : Math.floor((k + 1) / 2)) : k; },

  /* --- medidas y armado --- */
  medir() {
    const W = window.innerWidth, H = window.innerHeight;
    const r = this.l.alto / this.l.ancho;
    const doble = W > H * 1.08;
    const c = Pantalla.completa, s = Pantalla.recorte;
    // Normal: margen para la tapa y para las pestañas, que asoman 25 px por los lados.
    // Pantalla completa: la hoja va de borde a borde (a lo ancho con una hoja, de arriba abajo con
    // dos); las pestañas pasan a dibujarse por dentro del borde cuando no hay lugar a los lados.
    const mx = c ? (doble ? 30 : 0) : (W < 520 ? 28 : 44);
    const arriba = c ? 0 : 12, abajo = c ? 0 : 30;
    const izq = s.l, der = s.r, sup = s.t, inf = s.b; // en Android son cero fuera de pantalla completa
    const anchoDisp = W - izq - der - 2 * mx;
    const altoDisp = H - sup - inf - arriba - abajo;
    let pw = doble ? Math.min(anchoDisp / 2, altoDisp / r) : Math.min(anchoDisp, altoDisp / r);
    pw = Math.floor(pw);
    const ph = Math.floor(pw * r);
    const cw = doble ? pw * 2 : pw;
    return {
      doble, pw, ph, cw,
      x: Math.round(izq + mx + (anchoDisp - cw) / 2),
      y: Math.round(sup + arriba + (altoDisp - ph) / 2),
    };
  },
  /** Le dice a Android dónde está la hoja, para que el gesto «atrás» no se robe su esquina. */
  avisarZona() {
    Puente.zonaSinGestos({ left: this.x, top: this.y, width: this.cw, height: this.ph });
  },
  rectPortada() {
    return { left: this.x + (this.doble ? this.pw / 2 : 0), top: this.y, width: this.pw, height: this.ph };
  },
  construir(k) {
    if (this.pf) { try { this.pf.destroy(); } catch (e) { /* nada */ } this.pf = null; }
    const m = this.medir();
    Object.assign(this, m);
    this.medidaAnterior = `${m.doble}-${m.pw}-${m.ph}`;
    const conj = $('#conjunto');
    conj.style.transition = 'none';
    Object.assign(conj.style, { left: m.x + 'px', top: m.y + 'px', width: m.cw + 'px', height: m.ph + 'px', fontSize: (m.pw / 17) + 'px' });
    const hueco = $('#huecoLibro');
    hueco.innerHTML = '';
    const cont = crear('div', 'libro-flip');
    hueco.appendChild(cont);
    this.anchoImg = cubeta(m.pw * (window.devicePixelRatio || 1));
    this.hojas = this.crearHojas();
    this.pf = new St.PageFlip(cont, {
      width: m.pw, height: m.ph, size: 'fixed', autoSize: false, usePortrait: true, showCover: true,
      drawShadow: true, maxShadowOpacity: 0.6, flippingTime: 800, mobileScrollSupport: false,
      startPage: k, disableFlipByClick: true, showPageCorners: true, swipeDistance: 24,
      startZIndex: 0, useMouseEvents: true, clickEventForward: true,
    });
    this.pf.loadFromHTML(this.hojas);
    this.unaSolaCapa(cont);
    this.avisarZona();
    this.pf.on('flip', e => this.alVoltear(e.data));
    this.pf.on('changeState', e => this.alEstado(e.data));
    this.instalarSoltar();
    this.actual = k;
    this.cargarCerca(k);
    this.decorar();
    conj.offsetWidth; // aplica sin animación
    conj.style.transition = '';
  },
  /* En Android todo el libro se dibuja junto, en una sola capa. La librería ponía cada hoja y cada sombra
     en su propia capa (translate3d): con una pantalla grande y rápida se acababa la memoria de dibujo y el
     libro desaparecía por un instante. Las tapas duras sí giran en 3D y quedan como estaban. */
  unaSolaCapa(cont) {
    if (!NATIVO || WEB) return;
    cont.classList.add('una-capa');
    const plano = e => { e.style.transform = e.style.transform.replace(/translate3d\(([^,]+),([^,]+),[^)]*\)/, 'translate($1,$2)'); };
    const envolver = (cosa, nombre, elemento) => {
      const molde = cosa && Object.getPrototypeOf(cosa);
      if (!molde || typeof molde[nombre] !== 'function' || molde[nombre].plano) return;
      const original = molde[nombre];
      molde[nombre] = function (...a) { original.apply(this, a); plano(this[elemento]); };
      molde[nombre].plano = true;
    };
    const dibujo = this.pf.getRender();
    envolver(this.pf.getPageCollection().getPages()[0], 'drawSoft', 'element');
    envolver(dibujo, 'drawInnerShadow', 'innerShadow');
    envolver(dibujo, 'drawOuterShadow', 'outerShadow');
  },
  /* Al soltar la hoja a medio pasar: como un libro de verdad, si ya pasó la mitad
     o el dedo iba rápido hacia ese lado, termina de pasar; si no, regresa. */
  instalarSoltar() {
    const fc = this.pf && this.pf.flipController;
    if (!fc || typeof fc.animateFlippingTo !== 'function' || typeof fc.getBoundsRect !== 'function') return;
    const lector = this;
    // Arreglo de la librería: con una sola página a la vista, «hoja anterior» tocaba fuera
    // de la esquina y no hacía nada (ni al tocar el borde izquierdo ni al saltar hacia atrás).
    fc.flipPrev = function (esquina) {
      const r = this.render.getRect();
      this.flip({ x: r.left + 10, y: esquina === 'top' ? 1 : r.height - 2 });
    };
    // Otro arreglo: la librería elegía «siguiente» o «anterior» por el lugar del dedo en su primer aviso de
    // movimiento; si el aviso llegaba tarde, pasaba la hoja al revés. Ahora manda hacia dónde va el dedo.
    const doblar = fc.fold, segunLugar = fc.getDirectionByPoint;
    let sentido = null;
    fc.fold = function (p) {
      sentido = this.calc === null ? lector.sentidoDedo() : null;
      try { doblar.call(this, p); } finally { sentido = null; }
    };
    fc.getDirectionByPoint = function (p) { return sentido === null ? segunLugar.call(this, p) : sentido; };
    fc.stopMove = function () {
      if (this.calc === null) return;
      const pos = this.calc.getPosition();
      const rect = this.getBoundsRect();
      const y = this.calc.getCorner() === 'bottom' ? rect.height : 0;
      const adelante = this.calc.getDirection() === 0;
      const v = lector.velocidadDedo() * (adelante ? -1 : 1); // px/ms hacia donde se pasa la hoja
      const pasa = pos.x <= 0 || v > 0.35 || (pos.x <= rect.pageWidth * 0.55 && v > -0.12);
      if (pasa) this.animateFlippingTo(pos, { x: -rect.pageWidth, y }, true);
      else this.animateFlippingTo(pos, { x: rect.pageWidth, y }, false);
    };
  },
  /* 0: el dedo va hacia la izquierda (hoja siguiente); 1: hacia la derecha (anterior); null: todavía no se sabe. */
  sentidoDedo() {
    const r = this.rastro || [];
    const dx = r.length > 1 ? r[r.length - 1].x - r[0].x : 0;
    return Math.abs(dx) < 4 ? null : dx < 0 ? 0 : 1;
  },
  velocidadDedo() {
    const r = this.rastro || [], ahora = performance.now();
    const recientes = r.filter(p => ahora - p.t < 110);
    if (recientes.length < 2) return 0;
    const a = recientes[0], b = recientes[recientes.length - 1];
    return b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
  },
  reconstruir() {
    if (!this.l) return;
    const m = this.medir();
    if (`${m.doble}-${m.pw}-${m.ph}` === this.medidaAnterior) {
      // Mismo tamaño: solo se acomoda el libro en su nuevo lugar (por ejemplo, al salir de pantalla completa).
      if (m.x !== this.x || m.y !== this.y) {
        this.x = m.x; this.y = m.y;
        Object.assign($('#conjunto').style, { left: m.x + 'px', top: m.y + 'px' });
        this.avisarZona();
        Separador.colocar();
      }
      return;
    }
    const k = this.actual;
    this.construir(k);
  },
  crearHojas() {
    const l = this.l, hojas = [];
    this.imgs = [];
    for (let k = 0; k < this.N; k++) {
      const t = this.tipo(k);
      const h = crear('div', 'hoja');
      h.dataset.k = k;
      if (t === 'portada') {
        h.dataset.density = 'hard';
        h.classList.add('tapa-dura');
        h.innerHTML = '<img class="img-pag" alt="" draggable="false"><div class="lectura"></div><div class="brillo-tapa"></div>';
      } else if (t === 'guarda') {
        h.dataset.density = 'hard';
        h.innerHTML = '<div class="guarda"></div><div class="lomo-sombra"></div>';
      } else if (t === 'contra') {
        h.dataset.density = 'hard';
        h.classList.add('tapa-dura');
        h.innerHTML = `<div class="contra"><div class="contra-titulo">${esc(tituloDe(l))}</div>` +
          (l.autor ? `<div class="contra-autor">${esc(l.autor)}</div>` : '') +
          '<div class="contra-sello">📚</div></div><div class="brillo-tapa"></div>';
      } else if (t === 'blanca') {
        h.innerHTML = '<div class="lomo-sombra"></div>';
      } else {
        // La miniatura va en su propia capa: la librería reescribe el estilo de la hoja en cada cuadro.
        h.innerHTML = '<div class="mini-pag"></div><img class="img-pag" alt="" draggable="false">' +
          `<svg class="trazos" viewBox="0 0 1000 ${Trazos.alto()}" preserveAspectRatio="none"></svg><div class="lectura"></div><div class="lomo-sombra"></div>`;
        Trazos.pintarEn(h.querySelector('svg.trazos'), this.paginaDe(k));
      }
      const img = h.querySelector('img');
      if (img) img.onerror = () => Puente.quitar(img);
      this.imgs[k] = img;
      hojas.push(h);
    }
    return hojas;
  },
  cargarCerca(k) {
    const l = this.l;
    for (let i = 0; i < this.N; i++) {
      const pdf = this.pdfDe(i);
      if (pdf == null) continue;
      const d = i - k, h = this.hojas[i], img = this.imgs[i];
      if (d >= -30 && d <= 36) this.ponerMini(i);
      if (!img) continue;
      if (d >= -4 && d <= 7) {
        if (!Puente.tiene(img)) Puente.poner(img, Puente.pagina(l, pdf, this.anchoImg));
      } else if ((d < -14 || d > 18) && Puente.tiene(img)) {
        Puente.quitar(img);
      }
    }
  },

  ponerMini(i) {
    const h = this.hojas[i], pdf = this.pdfDe(i);
    if (!h || pdf == null || h.dataset.mini) return;
    const capa = h.querySelector('.mini-pag');
    if (!capa) return;
    h.dataset.mini = '1';
    Puente.ponerFondo(capa, Puente.mini(this.l, pdf));
  },

  /* --- eventos del libro --- */
  alVoltear(k) {
    this.actual = k;
    this.cargarCerca(k);
    this.decorar();
    if (Marcar.activo) Marcar.actualizar();
    Audiolibro.alVoltear();
    Diccionario.alVoltear();
    this.l.estado.ultimaPagina = this.paginaActual();
    clearTimeout(this.timerGuardar);
    this.timerGuardar = setTimeout(() => Puente.guardarEstado(this.l), 400);
  },
  alEstado(s) {
    if (s === 'flipping' && !this.saltando) Sonido.hoja();
  },
  terminarVuelta() {
    try { if (this.pf && this.pf.getState() !== 'read') this.pf.getRender().finishAnimation(); } catch (e) { /* nada */ }
  },
  cancelarDoblez() {
    try {
      if (this.pf && this.pf.getState() !== 'read') {
        this.pf.userStop({ x: 0, y: 0 }, true);
        this.pf.flipController.stopMove();
      }
    } catch (e) { /* nada que cancelar */ }
  },
  async irA(k) {
    if (!this.pf) return;
    k = limitar(k, 0, this.N - 1);
    if (Lupa.abierta) {
      const c = Lupa.cercana(k);
      if (c != null) { Sonido.hoja(); Lupa.ir(c); return; }
      Lupa.cerrar();
    }
    const ga = this.grupoDe(this.actual), gd = this.grupoDe(k);
    if (ga === gd) return;
    if (Math.abs(gd - ga) === 1) { this.terminarVuelta(); this.pf.flip(k); return; }
    this.saltando = true;
    const st = this.pf.getSettings(), t0 = st.flippingTime;
    const pasos = limitar(Math.round(Math.abs(gd - ga) / 10), 2, 6);
    const desde = this.actual;
    const objetivos = [];
    for (let i = 1; i <= pasos; i++) objetivos.push(i === pasos ? k : Math.round(desde + (k - desde) * i / pasos));
    await this.precargarMiniaturas(objetivos);
    Sonido.tocar('rafaga', 0.85);
    for (let i = 1; i <= pasos; i++) {
      const kk = objetivos[i - 1];
      st.flippingTime = i === pasos ? 450 : 150;
      this.cargarCerca(kk);
      // Si el teléfono va lento, la hoja anterior puede seguir en el aire: se termina antes de
      // pedir la siguiente; si no, la librería cuenta mal y se pasa una página de más.
      this.terminarVuelta();
      this.pf.flip(kk);
      await esperar(i === pasos ? 470 : 165);
    }
    st.flippingTime = t0;
    this.saltando = false;
  },

  /* Abre el libro en otra hoja sin animación (cuando está debajo del zoom). */
  ponerEn(k) {
    this.terminarVuelta();
    this.pf.turnToPage(k);
    if (!this.visibles().includes(k)) this.alVoltear(k);
  },

  /** Carga las miniaturas de las hojas que se verán al pasar rápido (máximo ¼ de segundo de espera). */
  precargarMiniaturas(objetivos) {
    const promesas = [];
    for (const kk of objetivos) {
      for (const i of [kk - 2, kk - 1, kk, kk + 1, kk + 2]) {
        const pdf = this.pdfDe(i);
        if (pdf == null || i < 0 || i >= this.N) continue;
        const url = Puente.mini(this.l, pdf);
        this.ponerMini(i);
        promesas.push(new Promise(r => { const im = new Image(); im.onload = im.onerror = r; Puente.poner(im, url); }));
      }
    }
    return Promise.race([Promise.all(promesas), esperar(260)]);
  },

  /* --- tapas, cantos, cinta y pestañas alrededor de las hojas --- */
  decorar() {
    const { pw, ph, doble, N } = this, k = this.actual;
    const cerrado = k === 0 || k === N - 1;
    let dx = 0;
    if (doble && k === 0) dx = -pw / 2;
    if (doble && k === N - 1) dx = pw / 2;
    $('#conjunto').style.transform = `translateX(${dx}px)`;

    const maxCapas = Math.round(limitar(pw / 45, 4, 9));
    const vis = this.visibles();
    const leido = limitar(vis[0] / (N - 1), 0, 1);
    this.capasDer = cerrado ? 0 : Math.max(1, Math.round(maxCapas * (1 - leido)));
    this.capasIzq = cerrado || !doble ? 0 : Math.max(1, Math.round(maxCapas * leido));
    const pDer = $('#pilaDer'), pIzq = $('#pilaIzq');
    const xDer = doble ? pw : 0;
    Object.assign(pDer.style, { left: xDer + 'px', top: '0px', width: pw + 'px', height: ph + 'px', boxShadow: capas(this.capasDer, 1) });
    Object.assign(pIzq.style, { left: '0px', top: '0px', width: pw + 'px', height: ph + 'px', boxShadow: capas(this.capasIzq, -1) });
    const bordeABorde = Pantalla.completa && !doble;
    pDer.style.display = this.capasDer && !bordeABorde ? '' : 'none';
    pIzq.style.display = this.capasIzq ? '' : 'none';

    const tapa = $('#tapa');
    const b = maxCapas + 4;
    let rect;
    if (k === 0) rect = [doble ? pw : 0, 0, pw, ph];
    else if (k === N - 1) rect = [0, 0, pw, ph];
    else if (doble) rect = [-b, -b * 0.6, 2 * pw + 2 * b, ph + b * 1.6];
    else rect = [-3, -b * 0.6, pw + b + 3, ph + b * 1.6];
    Object.assign(tapa.style, { left: rect[0] + 'px', top: rect[1] + 'px', width: rect[2] + 'px', height: rect[3] + 'px' });
    tapa.classList.toggle('sencilla', !doble || cerrado);
    tapa.style.display = Pantalla.completa ? 'none' : '';

    const cinta = $('#cinta');
    const xc = k === 0 ? (doble ? pw : 0) + pw * 0.16 : (doble ? pw + pw * 0.07 : pw * 0.1);
    Object.assign(cinta.style, { left: xc + 'px', top: (ph - 10) + 'px', height: (26 + (cerrado ? 4 : b * 0.6)) + 'px' });
    cinta.style.display = k === N - 1 ? 'none' : '';
    Separador.colocar();

    this.pintarPestanas();
    $('#paginaLector').textContent = this.textoPagina();
    const conMarca = this.enFoco().some(i => { const p = this.paginaDe(i); return p && Marcadores.de(p); });
    $('#btnMarcar').classList.toggle('activo', conMarca);
    Ojear.actualizar();
  },
  textoPagina() {
    if (this.actual === 0) return T('Portada');
    if (this.actual === this.N - 1) return T('Contraportada');
    const ps = this.enFoco().map(k => this.paginaDe(k)).filter(p => p && p > 1);
    if (!ps.length) return T(this.actual > this.P ? 'Final del libro' : 'Guarda del libro');
    return ps.length === 2 ? T('Págs. {a} y {b} de {P}', { a: ps[0], b: ps[1], P: this.P }) : T('Página {p} de {P}', { p: ps[0], P: this.P });
  },
  pintarPestanas(nuevaPagina) {
    const atras = $('#pestanasAtras'), delante = $('#pestanasDelante');
    atras.innerHTML = ''; delante.innerHTML = '';
    if (!this.l) return;
    const { pw, ph, doble, N } = this, k = this.actual, vis = this.visibles();
    const soloDerecha = k === 0 || !doble;
    const bordeDer = doble ? (k === N - 1 ? pw : 2 * pw) : pw;
    const bordeIzq = doble && k === 0 ? pw : 0;
    const alto = Math.max(36, ph * 0.1);
    // En pantalla completa con una hoja no hay mesa a los lados: la pestaña va por dentro del borde.
    const adentro = Pantalla.completa && !doble;
    const ANCHO = adentro ? 20 : 34, ASOMA = adentro ? 0 : 25;
    for (const m of Marcadores.lista()) {
      const kb = this.indiceDe(m.pagina);
      const top = ph * 0.035 + (m.ranura % 8) * ph * 0.118;
      let lado, x, capa;
      if (vis.includes(kb)) {
        lado = doble && vis.length === 2 && kb === vis[0] ? 'izq' : 'der';
        x = lado === 'der' ? bordeDer - (ANCHO - ASOMA) : bordeIzq - ASOMA;
        capa = delante;
      } else if (kb > vis[vis.length - 1]) {
        lado = 'der';
        x = adentro ? bordeDer - ANCHO : bordeDer + this.capasDer - (ANCHO - ASOMA);
        capa = adentro ? delante : atras;
      } else {
        if (soloDerecha && k === 0) continue;
        lado = 'izq';
        x = adentro ? bordeIzq : bordeIzq - this.capasIzq - ASOMA;
        capa = adentro ? delante : atras;
      }
      const tab = crear('div', `pestana ${lado === 'izq' ? 'izq' : ''} ${esOscuro(m.color) ? 'oscura' : 'clara'}` +
        (adentro ? ' adentro' : '') + (m.pagina === nuevaPagina ? ' nueva' : ''));
      Object.assign(tab.style, { left: x + 'px', top: top + 'px', height: alto + 'px', width: ANCHO + 'px' });
      tab.style.setProperty('--c', m.color);
      tab.innerHTML = `<span>${esc(m.nota || T('pág. {p}', { p: m.pagina }))}</span>`;
      tab.title = (m.nota ? m.nota + ' · ' : '') + T('Página {p}', { p: m.pagina });
      tab.addEventListener('click', ev => {
        ev.stopPropagation();
        if (vis.includes(kb)) Marcadores.dialogo(m.pagina);
        else this.irA(kb);
      });
      capa.appendChild(tab);
    }
  },

  /* --- toques sobre la mesa y el libro --- */
  configurarToques() {
    const escena = $('#escena');
    const punteros = new Map();
    escena.addEventListener('pointerdown', e => {
      if (e.target.closest('.pestana, #separador')) return;
      Sonido.desbloquear();
      punteros.set(e.pointerId, { x: e.clientX, y: e.clientY, t: Date.now() });
      if (punteros.size === 2 && this.l) {
        const pts = [...punteros.values()];
        punteros.clear();
        this.cancelarDoblez();
        const cx = (pts[0].x + pts[1].x) / 2, cy = (pts[0].y + pts[1].y) / 2;
        Lupa.abrir(this.paginaEnX(cx), { x: cx, y: cy, escala: 2 });
      }
    });
    escena.addEventListener('pointerup', e => {
      const p = punteros.get(e.pointerId);
      punteros.delete(e.pointerId);
      if (!p || e.target.closest('.pestana')) return;
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12 || Date.now() - p.t > 450) return;
      const x = e.clientX, y = e.clientY;
      setTimeout(() => this.toque(x, y), 0);
    });
    escena.addEventListener('pointercancel', e => punteros.delete(e.pointerId));
    // Rastro del dedo para saber hacia dónde y qué tan rápido soltó la hoja.
    window.addEventListener('pointerdown', e => { this.rastro = [{ x: e.clientX, t: performance.now() }]; }, { capture: true, passive: true });
    window.addEventListener('pointermove', e => {
      if (!this.rastro) return;
      this.rastro.push({ x: e.clientX, t: performance.now() });
      if (this.rastro.length > 12) this.rastro.shift();
    }, { capture: true, passive: true });
  },
  toque(x, y) {
    if (!this.pf || Lupa.abierta || animando) return;
    if (this.pf.getState() !== 'read') return; // la librería ya pasó la hoja (esquina o deslizamiento)
    const W = window.innerWidth, esquina = y < window.innerHeight / 2 ? 'top' : 'bottom';
    const zona = x / W;
    if (zona < 0.24) { this.pf.flipPrev(esquina); return; }
    if (zona > 0.76) { this.pf.flipNext(esquina); return; }
    const ahora = Date.now();
    if (ahora - this.ultimoToque < 330) {
      clearTimeout(this.timerToque);
      this.ultimoToque = 0;
      Lupa.abrir(this.paginaEnX(x), { x, y, escala: 2.2 });
      return;
    }
    this.ultimoToque = ahora;
    clearTimeout(this.timerToque);
    this.timerToque = setTimeout(() => this.mostrarBarras(!this.barrasVisibles), 300);
  },
  paginaEnX(x) {
    const v = this.visibles();
    if (v.length === 1) return v[0];
    const r = $('#conjunto').getBoundingClientRect();
    return x < r.left + r.width / 2 ? v[0] : v[1];
  },
  mostrarBarras(v) {
    this.barrasVisibles = v;
    $('#lector').classList.toggle('sin-barras', !v);
    clearTimeout(this.timerBarras);
    if (v) this.timerBarras = setTimeout(() => { if (!Ojear.arrastrando) this.mostrarBarras(false); }, 6000);
  },
};

/* ---------------------------------------------------------
   OJEAR: barra con el canto del libro para pasar rápido
   --------------------------------------------------------- */
const Ojear = {
  arrastrando: false, p: 0, k: 0,
  iniciar() {
    const pista = $('#ojear');
    pista.addEventListener('pointerdown', e => {
      if (!Lector.l) return;
      try { pista.setPointerCapture(e.pointerId); } catch (err) { /* puntero simulado */ }
      this.arrastrando = true;
      this.p = 0;
      $('#ojearVista').classList.remove('oculto');
      this.mover(e);
      Lector.mostrarBarras(true);
    });
    pista.addEventListener('pointermove', e => { if (this.arrastrando) this.mover(e); });
    const fin = () => {
      if (!this.arrastrando) return;
      this.arrastrando = false;
      $('#ojearVista').classList.add('oculto');
      Lector.irA(this.k);
      Lector.mostrarBarras(true);
    };
    pista.addEventListener('pointerup', fin);
    pista.addEventListener('pointercancel', fin);
  },
  mover(e) {
    const L = Lector;
    const r = $('#ojear').getBoundingClientRect();
    const f = limitar((e.clientX - r.left) / r.width, 0, 1);
    const p = Math.max(1, Math.round(1 + f * (L.P - 1)));
    $('#ojearDedo').style.left = (f * 100) + '%';
    if (p === this.p) return;
    this.p = p;
    this.k = L.indiceDe(p);
    Sonido.tic();
    const vista = $('#ojearVista');
    const barra = $('#barraInf').getBoundingClientRect();
    vista.style.left = limitar(e.clientX - barra.left, 66, barra.width - 66) + 'px';
    Puente.poner($('img', vista), Puente.mini(L.l, p - 1));
    $('span', vista).textContent = p === 1 ? T('Portada') : T('Página {p}', { p });
  },
  actualizar() {
    const L = Lector;
    if (!L.l || this.arrastrando) return;
    const p = L.paginaActual();
    $('#ojearDedo').style.left = ((p - 1) / Math.max(1, L.P - 1) * 100) + '%';
    $('#ojearMarcas').innerHTML = Marcadores.lista().map(m =>
      `<i style="left:${((m.pagina - 1) / Math.max(1, L.P - 1) * 100).toFixed(2)}%;background:${m.color}"></i>`).join('');
    $('#ojearTexto').textContent = T(Marcadores.lista().length ?
      'Desliza para ojear · las rayitas de colores son tus marcadores' : 'Desliza para ojear el libro');
  },
};

/* ---------------------------------------------------------
   LUPA (zoom): la hoja ampliada (pellizcar, arrastrar, doble toque).
   Es parte del lector: el lápiz, los marcadores, el separador y el audiolibro trabajan sobre ella,
   y el libro que está debajo se mueve a la misma página. Lector.enFoco() dice qué hoja se está mirando.
   --------------------------------------------------------- */
const Lupa = {
  abierta: false, k: 0, esc: 1, tx: 0, ty: 0, base: null, punteros: new Map(), gesto: null, ultimoToque: 0, tocada: 0,
  abrir(k, op = {}) {
    const L = Lector;
    if (!L.l) return;
    k = this.cercana(k);
    if (k == null) return;
    if (op.escala) op.punto = this.puntoDe(k, op.x, op.y);
    this.abierta = true;
    this.punteros.clear();
    this.gesto = null;
    $('#lupa').classList.remove('oculto');
    $('#lector').classList.add('con-zoom');
    $('#btnLupa').classList.add('activo');
    this.ir(k, op);
    if (!Marcar.activo && !Diccionario.activo) L.mostrarBarras(true); // así se ve que los botones siguen ahí
  },
  /* Qué parte de la hoja (de 0 a 1) está debajo del dedo en el libro, para que al ampliar siga ahí. */
  puntoDe(k, x, y) {
    const h = Lector.hojas[k] && Lector.hojas[k].getBoundingClientRect();
    if (!h || !h.width || !h.height) return { x: 0.5, y: 0.5 };
    return { x: limitar((x - h.left) / h.width, 0, 1), y: limitar((y - h.top) / h.height, 0, 1) };
  },
  /* La hoja con dibujo más próxima (las guardas y la contraportada no se amplían). */
  cercana(k) {
    const L = Lector;
    return [k, k + 1, k - 1, k + 2, k - 2].find(i => i >= 0 && i < L.N && L.pdfDe(i) != null);
  },
  /* Muestra otra hoja sin salir del zoom. */
  ir(k, op = { mantener: true }) {
    const L = Lector;
    this.k = k;
    this.cargar(op);
    if (L.visibles().includes(k)) L.decorar(); else L.ponerEn(k);
    if (Marcar.activo) Marcar.actualizar();
    Audiolibro.alVoltear();
    Diccionario.alVoltear();
  },
  cargar(op = {}) {
    const L = Lector, pdf = L.pdfDe(this.k), img = $('#lupaImg'), hoja = $('#lupaHoja');
    const W = window.innerWidth, H = window.innerHeight, r = L.l.alto / L.l.ancho;
    const ancho = W, antes = this.base, v = this.vista;
    // Al girar el teléfono, el texto queda del mismo tamaño y se sigue viendo la misma parte.
    const giro = op.quieto && antes && v && {
      w: antes.w * this.esc, x: (v.W / 2 - this.tx) / (antes.w * this.esc), y: (v.H / 2 - this.ty) / (antes.h * this.esc),
    };
    this.base = { w: ancho, h: ancho * r }; // tamaño 1: de lado a lado de la pantalla
    this.vista = { W, H };
    hoja.style.width = ancho + 'px';
    hoja.style.height = (ancho * r) + 'px';
    const sv = $('#lupaTrazos');
    sv.setAttribute('viewBox', `0 0 1000 ${Trazos.alto()}`);
    sv.setAttribute('preserveAspectRatio', 'none');
    Trazos.pintarEn(sv, pdf + 1);
    const k = this.k;
    Puente.poner(img, Puente.pagina(L.l, pdf, L.anchoImg));
    const alta = new Image(), grande = Puente.pagina(L.l, pdf, 2200);
    alta.onload = () => { if (this.abierta && this.k === k) Puente.poner(img, grande); };
    Puente.poner(alta, grande);
    const lectura = $('.lectura', hoja);
    lectura.innerHTML = '';
    lectura.dataset.frase = '';
    if (op.mantener) { this.tx = 0; this.ty = H; } // hoja nueva: mismo tamaño, desde arriba a la izquierda
    else if (giro) {
      this.esc = limitar(giro.w / W, 1, this.maxima());
      this.minima = 1;
      this.tx = W / 2 - giro.x * W * this.esc;
      this.ty = H / 2 - giro.y * this.base.h * this.esc;
    } else {
      this.esc = this.minima = 1;
      this.tx = 0;
      this.ty = H; // desde arriba
      if (op.escala) {
        this.esc = limitar(op.escala * Math.min(W, H / r) / W, 1, this.maxima());
        this.tx = op.x - op.punto.x * W * this.esc;
        this.ty = op.y - op.punto.y * this.base.h * this.esc;
      }
    }
    this.aplicar();
    this.adornar();
    $('#lupaPag').textContent = pdf === 0 ? T('Portada') : T('Página {p} de {P}', { p: pdf + 1, P: L.P });
  },
  /* El separador y la pestaña del marcador, si esta hoja los tiene. */
  adornar() {
    if (!this.abierta) return;
    const p = Lector.paginaDe(this.k), s = $('#lupaSep'), b = $('#lupaMarca'), m = Marcadores.de(p);
    if (!s.innerHTML) s.innerHTML = Separador.dibujo();
    s.classList.toggle('oculto', Separador.pagina() !== p);
    b.classList.toggle('oculto', !m);
    if (m) {
      b.textContent = m.nota || '🔖';
      b.style.background = m.color;
      b.style.color = esOscuro(m.color) ? '#fff' : '#2b1a0e';
      b.style.top = (10 + (m.ranura % 8) * 10) + '%';
    }
  },
  zoomEn(x, y, nueva) {
    const px = (x - this.tx) / this.esc, py = (y - this.ty) / this.esc;
    this.esc = nueva;
    this.tx = x - px * nueva;
    this.ty = y - py * nueva;
  },
  /* La parte de la pantalla que tapan la bandeja del lápiz o el reproductor: abajo (la hoja se puede subir)
     o, con el teléfono acostado, a la derecha («lado»: la hoja llena el ancho que queda libre). */
  bordes() {
    const s = Pantalla.recorte, deLado = matchMedia('(orientation: landscape) and (max-height: 560px)').matches;
    const caja = Marcar.activo ? $('#barraMarcar') : Audiolibro.activo ? $('#barraVoz') : null;
    if (Diccionario.activo) return { l: s.l, t: s.t, r: s.r, b: $('#barraDic').offsetHeight, lado: 0 };
    const lado = caja && deLado ? Math.max(0, window.innerWidth - caja.offsetLeft) : 0;
    return { l: s.l, t: s.t, r: lado || s.r, b: caja && !deLado ? caja.offsetHeight + 10 : s.b, lado };
  },
  maxima() { return Math.max(2.5, 6 * Math.min(window.innerWidth, window.innerHeight) / window.innerWidth); },
  aplicar(animar) {
    if (!this.abierta || !this.base) return;
    const m = this.bordes(), W = window.innerWidth, H = window.innerHeight;
    // Si estaba justo de lado a lado, sigue de lado a lado cuando sale o se va la bandeja.
    const minima = (W - m.lado) / this.base.w;
    if (this.esc < minima || this.esc === this.minima) this.zoomEn(0, H / 2, minima);
    this.minima = minima;
    const w = this.base.w * this.esc, h = this.base.h * this.esc;
    const eje = (v, tam, ini, fin) => (tam <= fin - ini ? ini + (fin - ini - tam) / 2 : limitar(v, fin - tam, ini));
    this.tx = this.esc === minima ? 0 : eje(this.tx, w, 0, W - m.lado);
    this.ty = eje(this.ty, h, m.t, H - m.b);
    const el = $('#lupaHoja');
    el.style.transition = animar ? 'transform .3s ease' : 'none';
    el.style.transform = `translate(${this.tx}px, ${this.ty}px) scale(${this.esc})`;
  },
  /* Audiolibro: si lo que se está leyendo queda fuera de la vista, la hoja se corre sola (salvo que la persona la esté moviendo). */
  seguir(c) {
    if (!this.abierta || this.punteros.size || Date.now() - this.tocada < 3500) return;
    const m = this.bordes(), W = window.innerWidth, H = window.innerHeight;
    const w = this.base.w * this.esc, h = this.base.h * this.esc;
    const x0 = this.tx + c.l * w, x1 = x0 + c.w * w, y0 = this.ty + c.t * h, y1 = y0 + c.h * h;
    let mover = false;
    if (this.esc > this.minima && (x0 < m.l + 8 || (x1 > W - m.r - 8 && x0 > W * 0.15))) { this.tx += W * 0.12 - x0; mover = true; }
    if (y0 < m.t + 50 || y1 > H - m.b - 30) { this.ty += H * 0.3 - y0; mover = true; }
    if (mover) this.aplicar(true);
  },
  mover(paso) {
    const L = Lector;
    let k = this.k + paso;
    while (k >= 0 && k < L.N && L.pdfDe(k) == null) k += paso;
    if (k < 0 || k >= L.N) return;
    Sonido.hoja();
    this.ir(k);
  },
  cerrar(sinMover) {
    if (!this.abierta) return;
    this.abierta = false;
    $('#lupa').classList.add('oculto');
    $('#lector').classList.remove('con-zoom');
    $('#btnLupa').classList.remove('activo');
    clearTimeout(this.timerToque);
    Puente.quitar($('#lupaImg'));
    if (sinMover || !Lector.l) return;
    Lector.decorar();
    if (Marcar.activo) Marcar.actualizar();
  },

  /* --- los dedos (también los usa el lápiz cuando se apoyan dos) --- */
  bajar(e) {
    this.punteros.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: Date.now() });
    this.empezarGesto();
  },
  arrastrar(e) {
    const p = this.punteros.get(e.pointerId), g = this.gesto;
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (!g) return;
    this.tocada = Date.now();
    const pts = [...this.punteros.values()];
    if (g.tipo === 'pinza' && pts.length >= 2) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const cx = (pts[0].x + pts[1].x) / 2, cy = (pts[0].y + pts[1].y) / 2;
      const nueva = limitar(g.esc * d / g.d, this.minima, this.maxima());
      this.esc = nueva;
      this.tx = cx - (g.cx - g.tx) / g.esc * nueva;
      this.ty = cy - (g.cy - g.ty) / g.esc * nueva;
      this.aplicar();
    } else if (g.tipo === 'mover') {
      this.tx = g.tx + (p.x - g.x);
      this.ty = g.ty + (p.y - g.y);
      this.aplicar();
    }
  },
  soltar(e, conLapiz) {
    const p = this.punteros.get(e.pointerId);
    this.punteros.delete(e.pointerId);
    if (!p) return;
    if (this.punteros.size) { this.empezarGesto(); return; }
    this.gesto = null;
    if (conLapiz) return;
    const dx = p.x - p.x0, dy = p.y - p.y0;
    if (Math.hypot(dx, dy) < 10 && Date.now() - p.t < 300) {
      const ahora = Date.now();
      clearTimeout(this.timerToque);
      if (ahora - this.ultimoToque < 320) {
        this.ultimoToque = 0;
        this.tocada = ahora;
        this.zoomEn(p.x, p.y, this.esc > this.minima * 1.15 ? this.minima : window.innerWidth > window.innerHeight ? 1.6 : 2.5);
        this.aplicar(true);
      } else {
        this.ultimoToque = ahora;
        this.timerToque = setTimeout(() => { if (this.abierta && !Marcar.activo) Lector.mostrarBarras(!Lector.barrasVisibles); }, 320);
      }
    } else if (this.esc <= this.minima * 1.05 && Math.abs(dx) > 60 && Math.abs(dy) < 70) this.mover(dx < 0 ? 1 : -1);
  },
  empezarGesto() {
    const pts = [...this.punteros.values()];
    if (pts.length >= 2) {
      this.gesto = {
        tipo: 'pinza', d: Math.max(20, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)),
        cx: (pts[0].x + pts[1].x) / 2, cy: (pts[0].y + pts[1].y) / 2, esc: this.esc, tx: this.tx, ty: this.ty,
      };
    } else if (pts.length === 1) {
      this.gesto = { tipo: 'mover', x: pts[0].x, y: pts[0].y, tx: this.tx, ty: this.ty };
    }
  },
  iniciar() {
    const lienzo = $('#lupaLienzo');
    lienzo.addEventListener('pointerdown', e => {
      if (e.target.closest('.lupa-tocable')) return;
      try { lienzo.setPointerCapture(e.pointerId); } catch (err) { /* puntero simulado */ }
      this.bajar(e);
    });
    lienzo.addEventListener('pointermove', e => this.arrastrar(e));
    lienzo.addEventListener('pointerup', e => this.soltar(e));
    lienzo.addEventListener('pointercancel', e => this.soltar(e));
    $('#lupaCerrar').onclick = () => this.cerrar();
    $('#lupaAnt').onclick = () => this.mover(-1);
    $('#lupaSig').onclick = () => this.mover(1);
    $('#lupaSep').onclick = () => Separador.preguntarQuitar();
    $('#lupaMarca').onclick = () => Marcadores.dialogo(Lector.paginaDe(this.k));
  },
};

/* ---------------------------------------------------------
   TODAS LAS PÁGINAS (miniaturas)
   --------------------------------------------------------- */
const Cuadricula = {
  abrir() {
    const L = Lector, l = L.l;
    if (!l) return;
    const lista = $('#cuadriculaLista');
    lista.innerHTML = '';
    lista.style.setProperty('--proporcion', l.ancho / l.alto);
    const marcas = new Map(Marcadores.lista().map(m => [m.pagina, m]));
    const actual = L.paginaActual();
    const frag = document.createDocumentFragment();
    for (let p = 1; p <= l.paginas; p++) {
      const m = marcas.get(p);
      const d = crear('button', 'mini' + (p === actual ? ' actual' : ''),
        `<img loading="lazy" alt="" data-pag="${Puente.mini(l, p - 1)}">` +
        (m ? `<i class="mini-marca" style="--c:${m.color}"></i>` : '') + (p === 1 ? T('Portada') : p));
      d.addEventListener('click', () => { this.cerrar(); Lector.irA(Lector.indiceDe(p)); });
      frag.appendChild(d);
    }
    lista.appendChild(frag);
    $('#cuadricula').classList.remove('oculto');
    Puente.ponerTodas(lista);
    Lector.mostrarBarras(false);
    requestAnimationFrame(() => { const a = $('.mini.actual', lista); if (a) a.scrollIntoView({ block: 'center' }); });
  },
  cerrar() { $('#cuadricula').classList.add('oculto'); $('#cuadriculaLista').innerHTML = ''; },
};

/* ---------------------------------------------------------
   MARCADORES
   --------------------------------------------------------- */
const Marcadores = {
  ultimoColor: COLORES[0].c,
  lista() { return Lector.l ? Lector.l.estado.marcadores : []; },
  de(p) { return this.lista().find(m => m.pagina === p); },
  ranuraLibre() {
    const usos = new Array(8).fill(0);
    for (const m of this.lista()) usos[m.ranura % 8]++;
    return usos.indexOf(Math.min(...usos));
  },
  dialogo(paginaFija) {
    const L = Lector;
    const vis = L.enFoco().map(k => L.paginaDe(k)).filter(Boolean);
    let pagina = paginaFija || vis.find(p => this.de(p)) || vis[vis.length - 1];
    if (!pagina) { avisar(T('Abre el libro en una página para poner un marcador.')); return; }
    const pintar = () => {
      const m = this.de(pagina);
      let color = m ? m.color : this.ultimoColor;
      const eleccion = vis.length > 1 && !paginaFija ?
        `<label>${T('¿En cuál página?')}</label><div class="elegir-pagina">${vis.map(p =>
          `<button data-p="${p}" class="${p === pagina ? 'elegido' : ''}">${T('Página {p}', { p })}</button>`).join('')}</div>` :
        `<p>${T('Página <b>{p}</b>', { p: pagina })}</p>`;
      Dialogo.abrir(`<h3>${T(m ? '🔖 Tu marcador' : '🔖 Nuevo marcador')}</h3>${eleccion}
        <label>${T('Color de la pestaña')}</label>
        <div class="colores">${COLORES.map(c =>
          `<button data-c="${c.c}" style="--c:${c.c}" class="${c.c === color ? 'elegido' : ''}" aria-label="${T(c.nombre)}"></button>`).join('')}</div>
        <label for="notaMarcador">${T('¿Qué hay en esta página? (opcional)')}</label>
        <input id="notaMarcador" type="text" maxlength="28" placeholder="${T('Ej.: Granja de hierro')}" value="${esc(m ? m.nota : '')}">
        <div class="botones">
          ${m ? `<button class="btn-grande rojo" data-a="quitar">${T('Quitar')}</button>` : `<button class="btn-grande gris" data-a="cancelar">${T('Cancelar')}</button>`}
          <button class="btn-grande" data-a="guardar">${T(m ? 'Guardar' : 'Poner marcador')}</button>
        </div>`, d => {
        $$('.elegir-pagina button', d).forEach(b => b.onclick = () => { pagina = +b.dataset.p; pintar(); });
        $$('.colores button', d).forEach(b => b.onclick = () => {
          color = b.dataset.c;
          $$('.colores button', d).forEach(x => x.classList.toggle('elegido', x === b));
        });
        const cancelar = $('[data-a=cancelar]', d);
        if (cancelar) cancelar.onclick = () => Dialogo.cerrar();
        const quitar = $('[data-a=quitar]', d);
        if (quitar) quitar.onclick = () => { this.quitar(pagina); Dialogo.cerrar(); };
        $('[data-a=guardar]', d).onclick = () => {
          this.guardar(pagina, color, $('#notaMarcador', d).value.trim());
          Dialogo.cerrar();
        };
      });
    };
    pintar();
  },
  guardar(pagina, color, nota) {
    const lista = this.lista();
    let m = this.de(pagina);
    const nuevo = !m;
    if (!m) { m = { pagina, ranura: this.ranuraLibre(), creado: Date.now() }; lista.push(m); }
    m.color = color;
    m.nota = nota;
    this.ultimoColor = color;
    lista.sort((a, b) => a.pagina - b.pagina);
    Puente.guardarEstado(Lector.l);
    Lector.decorar();
    if (nuevo) {
      Lector.pintarPestanas(pagina);
      Sonido.tocar('pegar', 0.9);
      Puente.vibrar(20);
      avisar(T('🔖 Marcador puesto en la página {p}', { p: pagina }));
    }
    if (!$('#panelMarcadores').classList.contains('oculto')) PanelMarcadores.pintar();
  },
  quitar(pagina) {
    const lista = this.lista();
    const i = lista.findIndex(m => m.pagina === pagina);
    if (i < 0) return;
    lista.splice(i, 1);
    Puente.guardarEstado(Lector.l);
    Lector.decorar();
    avisar(T('Marcador quitado'));
    if (!$('#panelMarcadores').classList.contains('oculto')) PanelMarcadores.pintar();
  },
};

const PanelMarcadores = {
  abrir() {
    this.pintar();
    $('#panelMarcadores').classList.remove('oculto');
    Lector.mostrarBarras(false);
  },
  cerrar() { $('#panelMarcadores').classList.add('oculto'); },
  pintar() {
    const L = Lector, cont = $('#listaMarcadores');
    cont.style.setProperty('--proporcion', L.l.ancho / L.l.alto);
    const lista = Marcadores.lista();
    cont.innerHTML = '';
    if (!lista.length) {
      cont.innerHTML = '<div class="vacio-marcadores">' + T('Todavía no tienes marcadores.<br>Cuando encuentres algo importante, toca el botón de arriba ' +
        'o el 🔖 de la barra y aparecerá una pestaña de color en el borde del libro.') + '</div>';
    }
    for (const m of lista) {
      const fila = crear('div', 'marcador-fila');
      fila.style.setProperty('--c', m.color);
      fila.innerHTML = `<span class="marca-color"></span><img alt="" data-pag="${Puente.mini(L.l, m.pagina - 1)}">
        <div class="marca-texto"><b>${esc(m.nota || T('Sin nombre'))}</b><small>${T('Página {p}', { p: m.pagina })}</small></div>
        <button data-a="editar" aria-label="${T('Editar')}"><svg viewBox="0 0 24 24"><path d="M4 20h4l10-10-4-4L4 16zM13 7l4 4"/></svg></button>
        <button data-a="borrar" aria-label="${T('Quitar')}"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg></button>`;
      fila.addEventListener('click', e => {
        const a = e.target.closest('[data-a]');
        if (a && a.dataset.a === 'borrar') { Marcadores.quitar(m.pagina); return; }
        if (a && a.dataset.a === 'editar') { Marcadores.dialogo(m.pagina); return; }
        this.cerrar();
        Lector.irA(Lector.indiceDe(m.pagina));
      });
      cont.appendChild(fila);
    }
    this.pintarResaltes(cont);
    Puente.ponerTodas(cont);
  },
  pintarResaltes(cont) {
    const L = Lector, pags = Trazos.paginas();
    if (!pags.length) return;
    const tit = crear('h3', 'titulo-resaltes');
    tit.textContent = T('✏️ Frases marcadas');
    cont.appendChild(tit);
    for (const p of pags) {
      const n = Trazos.de(p).length;
      const fila = crear('div', 'marcador-fila resalte-fila');
      fila.innerHTML = `<span class="mini-con-trazos"><img alt="" data-pag="${Puente.mini(L.l, p - 1)}">` +
        `<svg class="trazos" viewBox="0 0 1000 ${Trazos.alto()}" preserveAspectRatio="none"></svg></span>
        <div class="marca-texto"><b>${T('Página {p}', { p })}</b><small>${T(n === 1 ? '1 marca' : '{n} marcas', { n })}</small></div>`;
      Trazos.pintarEn(fila.querySelector('svg'), p);
      fila.addEventListener('click', () => { this.cerrar(); L.irA(L.indiceDe(p)); });
      cont.appendChild(fila);
    }
  },
};

/* ---------------------------------------------------------
   SEPARADOR: un separador de cartón que asoma por arriba del libro.
   Se pone en la página donde vas y el libro se abre ahí la próxima vez.
   --------------------------------------------------------- */
const Separador = {
  pagina() { return (Lector.l && Lector.l.estado.separador) || 0; },
  dibujo() {
    return `<svg class="dibujo" viewBox="0 0 60 260">
      <path d="M2 40Q2 32 10 32H50Q58 32 58 40V260H2Z" fill="#2a8037"/>
      <path d="M2 40Q2 32 10 32H24V260H2Z" fill="#fff" opacity=".1"/>
      <path d="M44 32H50Q58 32 58 40V260H44Z" fill="#000" opacity=".14"/>
      <path d="M7 44Q7 37 13 37H47Q53 37 53 44V255H7Z" fill="none" stroke="#f3e2b3" stroke-width="1.6"/>
      <circle cx="30" cy="47" r="3.6" fill="#0d3313"/>
      <polygon points="30,60 33.5,69.5 43.5,69.8 35.6,75.8 38.4,85.5 30,79.8 21.6,85.5 24.4,75.8 16.5,69.8 26.5,69.5" fill="#ffd54a" stroke="#b8860b" stroke-width=".8"/>
      <path d="M30 47C29 24 50 10 66 22" fill="none" stroke="#c62828" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M30 47C31 26 52 14 66 22" fill="none" stroke="#8e1414" stroke-width="1.4" stroke-linecap="round"/>
      <g class="borla">
        <path d="M63 25L60 52M65 26L63.5 55M67 26L68 55M69 25L72 51M66 26L66 56" stroke="#d32f2f" stroke-width="1.7" stroke-linecap="round" fill="none"/>
        <circle cx="66" cy="23" r="3.6" fill="#b71c1c"/>
        <rect x="61.5" y="27" width="9" height="3.2" rx="1.5" fill="#ffd54a"/>
      </g>
    </svg>`;
  },
  iniciar() {
    const el = $('#separador');
    el.innerHTML = this.dibujo();
    el.addEventListener('click', e => { e.stopPropagation(); this.tocar(); });
    $('#btnSeparador').innerHTML = `<span class="sep-boton">${this.dibujo()}</span>`;
    $('#btnSeparador').onclick = () => this.boton();
  },
  /* Dónde asoma: sobre la página donde está, o por arriba del lado de las hojas que faltan o que ya pasaron. */
  colocar() {
    const L = Lector, el = $('#separador'), p = this.pagina();
    Lupa.adornar();
    if (!L.l || !p || !L.pw) { el.style.display = 'none'; return; }
    const { pw, ph, doble } = L, vis = L.visibles(), kb = L.indiceDe(p);
    const sw = limitar(pw * 0.14, 30, 58), asoma = limitar(ph * 0.1, 32, 64);
    const adentro = $('#conjunto').getBoundingClientRect().top < asoma + 6; // sin mesa arriba: asoma por dentro
    const aqui = vis.includes(kb);
    let x;
    if (aqui) x = (doble && vis.length === 2 ? vis.indexOf(kb) * pw : (doble && L.actual === 0 ? pw : 0)) + pw * 0.68;
    else if (kb > vis[vis.length - 1]) x = (doble ? pw : 0) + pw * 0.68;
    else x = pw * 0.2;
    Object.assign(el.style, {
      display: 'block', left: (x - sw / 2) + 'px', width: sw + 'px',
      top: (adentro ? -2 : -asoma) + 'px', height: (adentro ? asoma * 0.75 : asoma + (aqui ? 22 : 30)) + 'px',
    });
    el.classList.toggle('delante', aqui || adentro);
    el.classList.toggle('lejos', !aqui && adentro);
    el.setAttribute('aria-label', T('Separador en la página {p}', { p }));
  },
  tocar() {
    const L = Lector, p = this.pagina();
    if (!p || animando || hayVentana()) return;
    if (L.visibles().includes(L.indiceDe(p))) this.preguntarQuitar();
    else L.irA(L.indiceDe(p));
  },
  boton() {
    const L = Lector;
    if (!L.l || animando || hayVentana()) return;
    const p = this.pagina();
    if (p && L.enFoco().includes(L.indiceDe(p))) { this.preguntarQuitar(); return; }
    const k = L.enFoco().find(i => L.tipo(i) === 'pagina');
    if (k == null) { avisar(T('Abre el libro en una página para poner el separador.')); return; }
    const pag = L.paginaDe(k);
    L.l.estado.separador = pag;
    Puente.guardarEstado(L.l);
    this.colocar();
    const el = $('#separador');
    el.classList.remove('entrando'); void el.offsetWidth; el.classList.add('entrando');
    Sonido.tocar('hoja2', 0.45, 1.35);
    avisar(T('Pusiste el separador en la página {p}. La próxima vez el libro se abrirá aquí.', { p: pag }), 3600);
  },
  async preguntarQuitar() {
    const p = this.pagina();
    const quitar = await Dialogo.preguntar(T('Tu separador'),
      T('Está en la página <b>{p}</b>. Cuando vuelvas a abrir el libro, se abrirá aquí.', { p }),
      [{ texto: T('Quitarlo'), clase: 'gris', valor: true }, { texto: T('Dejarlo aquí'), valor: false }]);
    if (!quitar || !Lector.l) return;
    delete Lector.l.estado.separador;
    Puente.guardarEstado(Lector.l);
    this.colocar();
    avisar(T('Quitaste el separador. El libro se abrirá en la última página que leíste.'), 3200);
  },
};

/* ---------------------------------------------------------
   MARCAR FRASES: resaltador, lápiz y borrador sobre las hojas,
   como en un libro de verdad. Cada marca se guarda en su página.
   --------------------------------------------------------- */
const TINTAS = {
  resaltador: [
    { id: 'amarillo', c: '#ffe14d' }, { id: 'verde', c: '#a6e86c' }, { id: 'rosa', c: '#ff94ca' },
    { id: 'naranja', c: '#ffb24d' }, { id: 'celeste', c: '#88d7ff' },
  ],
  lapiz: [{ id: 'grafito', c: '#474747' }, { id: 'rojo', c: '#c62828' }, { id: 'azul', c: '#1f5fbf' }],
};
const GROSOR = { resaltador: 26, lapiz: 4.4 };
const SVGNS = 'http://www.w3.org/2000/svg';

/* Las marcas: l.estado.trazos = { "<página>": [ { t: 'r' | 'l', c: color, g: grosor, p: [x0, y0, x1, y1, …] } ] }
   Medidas en milésimas del ancho de la hoja (también la altura), así sirven en cualquier tamaño de pantalla. */
const Trazos = {
  de(pagina) { const t = Lector.l && Lector.l.estado.trazos; return (t && t[pagina]) || []; },
  poner(pagina, lista) {
    const e = Lector.l.estado;
    if (!e.trazos) e.trazos = {};
    if (lista.length) e.trazos[pagina] = lista; else delete e.trazos[pagina];
    clearTimeout(this.timer);
    const l = Lector.l;
    this.timer = setTimeout(() => Puente.guardarEstado(l), 500);
  },
  paginas() {
    const t = Lector.l && Lector.l.estado.trazos;
    return t ? Object.keys(t).map(Number).filter(p => t[p] && t[p].length).sort((a, b) => a - b) : [];
  },
  alto() { return Math.round(1000 * Lector.l.alto / Lector.l.ancho); },
  camino(p) {
    const r = v => Math.round(v * 10) / 10;
    if (p.length <= 2) return `M${p[0]} ${p[1]}h0.1`;
    if (p.length === 4) return `M${p[0]} ${p[1]}L${p[2]} ${p[3]}`;
    let d = `M${p[0]} ${p[1]}`;
    for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${r((p[i] + p[i + 2]) / 2)} ${r((p[i + 1] + p[i + 3]) / 2)}`;
    return d + `L${p[p.length - 2]} ${p[p.length - 1]}`;
  },
  atributos(tr) {
    return { class: tr.t === 'r' ? 'tr-r' : 'tr-l', d: this.camino(tr.p), stroke: `url(#tinta-${tr.c})`, 'stroke-width': tr.g };
  },
  contenido(lista) {
    return lista.map(tr => {
      const a = this.atributos(tr);
      return `<path class="${a.class}" d="${a.d}" stroke="${a.stroke}" stroke-width="${a['stroke-width']}"/>`;
    }).join('');
  },
  pintarEn(svg, pagina) { if (svg) svg.innerHTML = pagina ? this.contenido(this.de(pagina)) : ''; },
  repintar(pagina) {
    const L = Lector, k = L.indiceDe(pagina), h = L.hojas && L.hojas[k];
    if (h) this.pintarEn(h.querySelector('svg.trazos'), pagina);
    if (Lupa.abierta && L.paginaDe(Lupa.k) === pagina) this.pintarEn($('#lupaTrazos'), pagina);
  },
};

/* --- geometría de los trazos --- */
function simplificar(p, eps) { // Douglas-Peucker sobre [x0, y0, x1, y1, …]
  const n = p.length / 2;
  if (n <= 2) return p.slice();
  const guardar = new Uint8Array(n);
  guardar[0] = guardar[n - 1] = 1;
  const pila = [[0, n - 1]];
  while (pila.length) {
    const [a, b] = pila.pop();
    const ax = p[2 * a], ay = p[2 * a + 1], bx = p[2 * b], by = p[2 * b + 1];
    const dx = bx - ax, dy = by - ay, largo = Math.hypot(dx, dy) || 1;
    let peor = -1, dist = 0;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * p[2 * i] - dx * p[2 * i + 1] + bx * ay - by * ax) / largo;
      if (d > dist) { dist = d; peor = i; }
    }
    if (dist > eps && peor > 0) { guardar[peor] = 1; pila.push([a, peor], [peor, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (guardar[i]) out.push(p[2 * i], p[2 * i + 1]);
  return out;
}
function densificar(p, paso) {
  if (p.length <= 2) return p.slice();
  const out = [p[0], p[1]];
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], ay = p[i - 1], bx = p[i], by = p[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / paso));
    for (let j = 1; j <= n; j++) out.push(ax + (bx - ax) * j / n, ay + (by - ay) * j / n);
  }
  return out;
}
const red1 = v => Math.round(v * 10) / 10;

/* --- dibujos de las herramientas (de lado, con la punta a la izquierda) --- */
function dibujoLapiz(cuerpo, mina, w = 130) {
  return `<svg class="dibujo" viewBox="0 0 130 18" style="width:${w}px;height:${w * 18 / 130}px">
    <polygon points="8,6.2 22,1 22,17 8,11.8" fill="#ecc896"/>
    <polygon points="0,9 8,6.2 8,11.8" fill="${mina}"/>
    <rect x="22" y="1" width="86" height="16" fill="${cuerpo}"/>
    <rect x="22" y="1" width="86" height="5" fill="#fff" opacity=".3"/>
    <rect x="22" y="12" width="86" height="5" fill="#000" opacity=".16"/>
    <rect x="108" y=".5" width="10" height="17" fill="#cfcfcf"/>
    <rect x="110" y=".5" width="1.3" height="17" fill="#8d8d8d"/><rect x="114" y=".5" width="1.3" height="17" fill="#8d8d8d"/>
    <rect x="118" y="1" width="12" height="16" rx="2.5" fill="#f2a1af"/>
  </svg>`;
}
function dibujoResaltador(color, w = 130) {
  return `<svg class="dibujo" viewBox="0 0 130 24" style="width:${w}px;height:${w * 24 / 130}px">
    <polygon points="0,9 8,5 8,19 0,15" fill="${color}" stroke="rgba(0,0,0,.28)" stroke-width=".6"/>
    <path d="M8 4L20 2V22L8 20Z" fill="#ececec"/>
    <rect x="20" y="1" width="110" height="22" rx="5" fill="${color}"/>
    <rect x="20" y="1" width="110" height="7" rx="4" fill="#fff" opacity=".38"/>
    <rect x="46" y="8" width="50" height="9" rx="2" fill="#fff" opacity=".8"/>
    <rect x="112" y="1" width="18" height="22" rx="4" fill="#000" opacity=".14"/>
  </svg>`;
}
function dibujoBorrador(w = 64) {
  return `<svg class="dibujo" viewBox="0 0 64 26" style="width:${w}px;height:${w * 26 / 64}px">
    <rect x="0" y="1" width="64" height="24" rx="4" fill="#f4a5b5"/>
    <rect x="0" y="1" width="64" height="7" rx="4" fill="#fff" opacity=".32"/>
    <rect x="25" y="0" width="39" height="26" rx="2" fill="#2f6fd6"/>
    <rect x="25" y="0" width="39" height="8" fill="#fff" opacity=".22"/>
    <rect x="31" y="11" width="27" height="4" rx="2" fill="#fff" opacity=".8"/>
  </svg>`;
}

const Marcar = {
  activo: false, herr: 'resaltador', color: { resaltador: 'amarillo', lapiz: 'grafito' },
  pila: [], puntero: null, pg: null, trazo: null, vivo: null, trabajo: null,
  dedos: new Map(), moviendo: false, // con dos dedos no se dibuja: se mueve y se agranda la hoja
  tinta(herr, id) { return (TINTAS[herr] || []).find(t => t.id === id) || TINTAS[herr][0]; },

  iniciar() {
    const pat = [];
    for (const t of TINTAS.resaltador) {
      pat.push(`<pattern id="tinta-${t.id}" patternUnits="userSpaceOnUse" width="1000" height="56">` +
        `<rect width="1000" height="56" fill="${t.c}"/><image href="img/vetas.png" width="1000" height="56" preserveAspectRatio="none"/></pattern>`);
    }
    for (const t of TINTAS.lapiz) {
      pat.push(`<pattern id="tinta-${t.id}" patternUnits="userSpaceOnUse" width="48" height="48">` +
        `<rect width="48" height="48" fill="${t.c}"/><image href="img/grano.png" width="48" height="48"/></pattern>`);
    }
    $('#defsTintas').innerHTML = `<svg width="0" height="0" style="position:absolute;width:0;height:0"><defs>${pat.join('')}</defs></svg>`;

    $('#btnLapiz').innerHTML = `<span class="lapiz-boton">${dibujoLapiz('#f2b705', '#3a3a3a', 58)}</span>`;
    $('#btnLapiz').onclick = () => this.abrir();
    $('#btnListoMarcar').onclick = () => this.cerrar();
    $('#btnDeshacer').onclick = () => this.deshacer();
    $('#marcarAnt').onclick = () => this.pasar(-1);
    $('#marcarSig').onclick = () => this.pasar(1);
    for (const b of $$('#barraMarcar .herr')) b.onclick = () => this.elegir(b.dataset.h);

    const capa = $('#capaMarcar');
    capa.addEventListener('pointerdown', e => this.empezar(e));
    capa.addEventListener('pointermove', e => this.mover(e));
    capa.addEventListener('pointerup', e => this.terminar(e));
    capa.addEventListener('pointercancel', e => this.terminar(e));
  },

  abrir() {
    const L = Lector;
    if (!L.l || !L.pf) return;
    Audiolibro.pausar();
    if (!L.enFoco().some(k => L.tipo(k) === 'pagina')) L.irA(2); // en la tapa: abre en la primera página
    this.activo = true;
    $('#lector').classList.add('marcando');
    document.body.classList.add('marcando');
    L.mostrarBarras(false);
    this.pintarBandeja();
    Lupa.aplicar(true);
    Sonido.tocar('tic', 0.6, 0.7);
    avisar(T(Lupa.abierta ? 'Con un dedo marcas; con dos dedos mueves la hoja.' :
      this.herr === 'lapiz' ? 'Escribe o subraya con el dedo.' : 'Pasa el dedo sobre la frase para resaltarla.'));
  },
  cerrar() {
    if (!this.activo) return;
    if (this.puntero != null) this.terminar({ pointerId: this.puntero });
    this.dedos.clear();
    this.moviendo = false;
    this.activo = false;
    $('#lector').classList.remove('marcando');
    document.body.classList.remove('marcando');
    $('#puntaHerramienta').style.display = 'none';
    Sonido.rayarFin();
    Lupa.aplicar(true);
    if (Lector.l) Lector.mostrarBarras(true);
  },
  elegir(h) {
    this.herr = h;
    this.pintarBandeja();
    Sonido.tocar('tic', 0.5, 1.1);
  },
  pintarBandeja() {
    const colR = this.tinta('resaltador', this.color.resaltador).c;
    const tL = this.tinta('lapiz', this.color.lapiz);
    for (const b of $$('#barraMarcar .herr')) {
      const h = b.dataset.h;
      b.classList.toggle('elegida', h === this.herr);
      b.innerHTML = h === 'resaltador' ? dibujoResaltador(colR, 78) :
        h === 'lapiz' ? dibujoLapiz(tL.id === 'grafito' ? '#f2b705' : tL.c, tL.c, 78) : dibujoBorrador(50);
    }
    const cont = $('#coloresMarcar');
    cont.innerHTML = '';
    if (this.herr === 'borrador') {
      cont.innerHTML = '<span class="pista-borrador">' + T('Frota sobre lo que quieras borrar') + '</span>';
    } else {
      for (const t of TINTAS[this.herr]) {
        const b = crear('button', 'color-tinta' + (t.id === this.color[this.herr] ? ' elegido' : ''));
        b.style.setProperty('--c', t.c);
        b.setAttribute('aria-label', T(t.id));
        b.onclick = () => { this.color[this.herr] = t.id; this.pintarBandeja(); };
        cont.appendChild(b);
      }
    }
    this.actualizar();
  },
  actualizar() {
    const L = Lector, ps = L.enFoco().map(k => L.paginaDe(k)).filter(p => p && L.tipo(L.indiceDe(p)) === 'pagina');
    $('#marcarPag').textContent = !ps.length ? T('Tapa') : ps.length === 1 ? T('Pág. {p}', { p: ps[0] }) : T('Págs. {a}-{b}', { a: ps[0], b: ps[1] });
    $('#btnDeshacer').disabled = !this.pila.length;
  },
  pasar(paso) {
    const L = Lector;
    if (!L.pf) return;
    if (Lupa.abierta) { Lupa.mover(paso); return; }
    L.terminarVuelta();
    if (paso > 0) L.pf.flipNext('bottom'); else L.pf.flipPrev('bottom');
  },

  /* --- dónde cae el dedo --- */
  paginaEn(x, y) {
    if (Lupa.abierta) {
      const k = Lupa.k, h = $('#lupaHoja').getBoundingClientRect();
      if (Lector.tipo(k) !== 'pagina' || x < h.left || x > h.right || y < h.top || y > h.bottom) return null;
      return { k, pagina: Lector.paginaDe(k), left: h.left, top: h.top, ancho: h.width, svg: $('#lupaTrazos') };
    }
    const L = Lector, r = $('#conjunto').getBoundingClientRect(), v = L.visibles();
    if (y < r.top || y > r.top + L.ph) return null;
    let i = 0, left = r.left;
    if (L.doble && v.length === 2) {
      if (x < r.left || x > r.left + 2 * L.pw) return null;
      i = x < r.left + L.pw ? 0 : 1;
      left = r.left + i * L.pw;
    } else if (x < r.left || x > r.left + L.pw) return null;
    const k = v[i];
    if (L.tipo(k) !== 'pagina') return null;
    return { k, pagina: L.paginaDe(k), left, top: r.top, ancho: L.pw, svg: L.hojas[k].querySelector('svg.trazos') };
  },
  aUnidades(cx, cy) {
    const pg = this.pg;
    return [red1(limitar((cx - pg.left) / pg.ancho * 1000, 0, 1000)), red1(limitar((cy - pg.top) / pg.ancho * 1000, 0, Trazos.alto()))];
  },
  mostrarPunta(x, y) {
    const el = $('#puntaHerramienta');
    if (el.dataset.h !== this.herr + this.color[this.herr]) {
      el.dataset.h = this.herr + this.color[this.herr];
      const tL = this.tinta('lapiz', this.color.lapiz);
      el.innerHTML = this.herr === 'resaltador' ? dibujoResaltador(this.tinta('resaltador', this.color.resaltador).c, 150) :
        this.herr === 'lapiz' ? dibujoLapiz(tL.id === 'grafito' ? '#f2b705' : tL.c, tL.c, 150) : dibujoBorrador(84);
    }
    const giro = this.herr === 'borrador' ? -28 : -52;
    el.style.display = 'block';
    el.style.transform = `translate(${x}px, ${y}px) rotate(${giro}deg)`;
  },

  /* --- el trazo --- */
  /* Se apoyó un segundo dedo: lo que se empezó a dibujar se descarta y la hoja se mueve o se agranda. */
  conDosDedos() {
    this.descartar();
    const ds = [...this.dedos];
    if (!Lupa.abierta) {
      const x = (ds[0][1].x + ds[1][1].x) / 2, y = (ds[0][1].y + ds[1][1].y) / 2;
      Lupa.abrir(Lector.paginaEnX(x), { x, y, escala: 1.15 });
    }
    this.moviendo = true;
    for (const [id, d] of ds) Lupa.bajar({ pointerId: id, clientX: d.x, clientY: d.y });
  },
  descartar() {
    const pg = this.pg;
    this.puntero = null; this.pg = null; this.trazo = null; this.ultimoBorrado = null;
    if (this.vivo) { this.vivo.remove(); this.vivo = null; }
    $('#puntaHerramienta').style.display = 'none';
    Sonido.rayarFin();
    if (pg) Trazos.repintar(pg.pagina);
  },
  empezar(e) {
    this.dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.moviendo) return;
    if (this.dedos.size === 2) { this.conDosDedos(); return; }
    if (this.puntero != null) return; // un solo dedo
    const pg = this.paginaEn(e.clientX, e.clientY);
    if (!pg || !pg.svg) return;
    try { $('#capaMarcar').setPointerCapture(e.pointerId); } catch (err) { /* puntero simulado */ }
    this.puntero = e.pointerId;
    this.pg = pg;
    this.ultimo = { x: e.clientX, y: e.clientY, t: performance.now() };
    this.mostrarPunta(e.clientX, e.clientY);
    Sonido.rayarEmpezar(this.herr);
    const [x, y] = this.aUnidades(e.clientX, e.clientY);
    if (this.herr === 'borrador') {
      this.antes = Trazos.de(pg.pagina).map(tr => ({ ...tr, p: tr.p.slice() }));
      this.trabajo = this.antes.map(tr => ({ ...tr, p: tr.p.slice() }));
      this.cambio = false;
      this.borrarEn(x, y);
      return;
    }
    this.trazo = { t: this.herr === 'lapiz' ? 'l' : 'r', c: this.color[this.herr], g: GROSOR[this.herr], p: [x, y] };
    this.vivo = document.createElementNS(SVGNS, 'path');
    pg.svg.appendChild(this.vivo);
    this.dibujarVivo();
  },
  dibujarVivo() {
    const a = Trazos.atributos(this.trazo);
    for (const k in a) this.vivo.setAttribute(k, a[k]);
  },
  mover(e) {
    const d = this.dedos.get(e.pointerId);
    if (d) { d.x = e.clientX; d.y = e.clientY; }
    if (this.moviendo) { Lupa.arrastrar(e); return; }
    if (e.pointerId !== this.puntero || !this.pg) return;
    const eventos = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (eventos.length ? eventos : [e])) this.agregarPunto(ev.clientX, ev.clientY);
    const ahora = performance.now(), dt = Math.max(1, ahora - this.ultimo.t);
    Sonido.rayarVelocidad(Math.hypot(e.clientX - this.ultimo.x, e.clientY - this.ultimo.y) / dt);
    this.ultimo = { x: e.clientX, y: e.clientY, t: ahora };
    this.mostrarPunta(e.clientX, e.clientY);
    if (this.trazo && !this.pendiente) {
      this.pendiente = true;
      requestAnimationFrame(() => { this.pendiente = false; if (this.trazo) this.dibujarVivo(); });
    }
  },
  agregarPunto(cx, cy) {
    const [x, y] = this.aUnidades(cx, cy);
    if (this.herr === 'borrador') {
      // entre un punto y otro se borra todo el camino, aunque el dedo vaya rápido
      const pa = this.ultimoBorrado || [x, y], n = Math.max(1, Math.ceil(Math.hypot(x - pa[0], y - pa[1]) / 6));
      for (let j = 1; j <= n; j++) this.borrarEn(pa[0] + (x - pa[0]) * j / n, pa[1] + (y - pa[1]) * j / n);
      return;
    }
    const p = this.trazo.p, lx = p[p.length - 2], ly = p[p.length - 1];
    if (Math.hypot(x - lx, y - ly) >= (this.trazo.t === 'l' ? 1.8 : 3)) p.push(x, y);
  },
  borrarEn(x, y) {
    this.ultimoBorrado = [x, y];
    const radio = 17;
    let cambio = false;
    const nueva = [];
    for (const tr of this.trabajo) {
      const margen = radio + (tr.t === 'r' ? tr.g * 0.35 : tr.g / 2);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < tr.p.length; i += 2) {
        x0 = Math.min(x0, tr.p[i]); x1 = Math.max(x1, tr.p[i]); y0 = Math.min(y0, tr.p[i + 1]); y1 = Math.max(y1, tr.p[i + 1]);
      }
      if (x < x0 - margen || x > x1 + margen || y < y0 - margen || y > y1 + margen) { nueva.push(tr); continue; }
      const p = densificar(tr.p, 3);
      let tramo = [], tocado = false;
      const tramos = [];
      for (let i = 0; i < p.length; i += 2) {
        if (Math.hypot(p[i] - x, p[i + 1] - y) <= margen) { tocado = true; if (tramo.length >= 4) tramos.push(tramo); tramo = []; }
        else tramo.push(p[i], p[i + 1]);
      }
      if (tramo.length >= 4) tramos.push(tramo);
      if (!tocado) { nueva.push(tr); continue; }
      cambio = true;
      for (const t of tramos) nueva.push({ ...tr, p: t });
    }
    if (cambio) {
      this.trabajo = nueva;
      this.cambio = true;
      this.pg.svg.innerHTML = Trazos.contenido(nueva);
    }
  },
  terminar(e) {
    this.dedos.delete(e.pointerId);
    if (this.moviendo) {
      Lupa.soltar(e, true);
      if (!this.dedos.size) this.moviendo = false;
      return;
    }
    if (e.pointerId !== this.puntero) return;
    const pg = this.pg;
    this.puntero = null;
    this.pg = null;
    this.ultimoBorrado = null;
    $('#puntaHerramienta').style.display = 'none';
    Sonido.rayarFin();
    if (!pg) return;
    const antes = this.herr === 'borrador' ? this.antes : Trazos.de(pg.pagina);
    if (this.herr === 'borrador') {
      if (!this.cambio) return;
      const limpio = this.trabajo.map(tr => ({ ...tr, p: simplificar(tr.p, tr.t === 'r' ? 1.2 : 0.6).map(red1) }));
      this.guardar(pg.pagina, antes, limpio);
      return;
    }
    const tr = this.trazo;
    this.trazo = null;
    if (this.vivo) { this.vivo.remove(); this.vivo = null; }
    let p = tr.p;
    const xs = p.filter((v, i) => i % 2 === 0), ys = p.filter((v, i) => i % 2 === 1);
    const ancho = Math.max(...xs) - Math.min(...xs), alto = Math.max(...ys) - Math.min(...ys);
    if (tr.t === 'r') {
      if (ancho < 12 && alto < 12) { Trazos.repintar(pg.pagina); return; } // un toque no resalta nada
      // como con una regla: si el dedo fue casi derecho a lo largo del renglón, la marca queda recta
      if (alto <= tr.g * 1.25 && ancho > alto * 2) {
        const yMedio = ys.reduce((a, b) => a + b, 0) / ys.length;
        p = [Math.min(...xs), yMedio, Math.max(...xs), yMedio];
      } else p = simplificar(p, 1.2);
    } else {
      p = p.length <= 2 ? p : simplificar(p, 0.6);
    }
    tr.p = p.map(red1);
    this.guardar(pg.pagina, antes, [...antes, tr]);
  },
  guardar(pagina, antes, despues) {
    this.pila.push({ pagina, antes: antes.map(tr => ({ ...tr, p: tr.p.slice() })) });
    if (this.pila.length > 60) this.pila.shift();
    Trazos.poner(pagina, despues);
    Trazos.repintar(pagina);
    this.actualizar();
  },
  deshacer() {
    const u = this.pila.pop();
    if (!u) return;
    Trazos.poner(u.pagina, u.antes);
    Trazos.repintar(u.pagina);
    const L = Lector;
    if (!L.enFoco().includes(L.indiceDe(u.pagina))) L.irA(L.indiceDe(u.pagina));
    Sonido.tocar('tic', 0.5, 0.8);
    this.actualizar();
  },
};

/* ---------------------------------------------------------
   VERSIONES NUEVAS: la app pregunta en internet si hay una versión nueva
   y la instala (Android pide confirmar). Los libros no salen del teléfono.
   --------------------------------------------------------- */
const DIRECCION_VERSIONES = 'https://github.com/contacto319/biblioteca-oscar/releases/latest/download/version.json';
const Actualizacion = {
  nueva: null, manual: false, descargando: false, esperandoPermiso: false,
  activa() { return NATIVO && !!Android.buscarActualizacion && !DIRECCION_VERSIONES.includes('USUARIO_GITHUB'); },
  iniciar() {
    if (!NATIVO || !Android.versionApp) return;
    window.alBuscarActualizacion = j => this.respuesta(j);
    window.alProgresoActualizacion = p => this.progreso(p);
    window.alErrorActualizacion = m => this.error(m);
    window.alVolver = () => {
      if (this.esperandoPermiso && Android.puedeInstalar()) { this.esperandoPermiso = false; this.instalar(); }
    };
    $('#avisoVersion').onclick = () => this.ofrecer();
    if (this.activa()) setTimeout(() => this.buscar(false), 2500);
  },
  version() { try { return JSON.parse(Android.versionApp()); } catch (e) { return {}; } },
  buscar(manual) {
    if (!this.activa()) { if (manual) avisar(T('Las actualizaciones todavía no están listas.')); return; }
    this.manual = manual;
    if (manual) avisar(T('Buscando una versión nueva…'));
    Android.buscarActualizacion(DIRECCION_VERSIONES);
  },
  respuesta(j) {
    const manual = this.manual;
    this.manual = false;
    if (!j) { if (manual) avisar(T('No pude revisar. ¿El teléfono tiene internet?'), 3200); return; }
    if (j.hay) {
      this.nueva = j;
      $('#avisoVersionTexto').textContent = T('¡Hay una versión nueva ({v})!', { v: j.version });
      $('#avisoVersion').classList.remove('oculto');
      if (Permiso.abierto()) Permiso.mostrar();
      if (Ajustes.abierto() && Ajustes.seccion === 'inicio') Ajustes.pintar();
      if (manual) this.ofrecer();
    } else {
      $('#avisoVersion').classList.add('oculto');
      if (manual) avisar(T('Ya tienes la versión más nueva ({v}).', { v: j.nombreActual }), 3000);
    }
  },
  async acerca() {
    if (Dialogo.abierto) return;
    const v = this.version();
    const buscar = await Dialogo.preguntar(T('Mi biblioteca'),
      T('Versión <b>{v}</b>.<br>Cuando haya una versión nueva aparecerá un aviso aquí arriba, y con un toque se actualiza.', { v: esc(v.nombre || '') }),
      [{ texto: T('Cerrar'), clase: 'gris', valor: false }, { texto: T('Buscar versión nueva'), valor: true }]);
    if (buscar) this.buscar(true);
  },
  async ofrecer() {
    const j = this.nueva;
    if (!j || Dialogo.abierto) return;
    const novedades = j.novedades ? `<span class="novedades">${esc(j.novedades).replace(/\n/g, '<br>')}</span>` : '';
    const ok = await Dialogo.preguntar(T('Versión nueva: {v}', { v: j.version }),
      novedades + T('Tus libros, marcadores, separador y frases marcadas se quedan como están.'),
      [{ texto: T('Después'), clase: 'gris', valor: false }, { texto: T('Actualizar'), valor: true }]);
    if (ok) this.instalar();
  },
  async instalar() {
    const j = this.nueva;
    if (!j || this.descargando) return;
    if (!Android.puedeInstalar()) {
      const abrir = await Dialogo.preguntar(T('Un permiso, solo esta vez'),
        T('Android va a mostrar un ajuste: activa <b>«Permitir de esta fuente»</b> y luego vuelve con la flecha de atrás. La actualización sigue sola.'),
        [{ texto: T('Cancelar'), clase: 'gris', valor: false }, { texto: T('Abrir el ajuste'), valor: true }]);
      if (abrir) { this.esperandoPermiso = true; Android.pedirPermisoInstalar(); }
      return;
    }
    this.descargando = true;
    Dialogo.abrir(`<h3>${T('Descargando la versión {v}…', { v: esc(j.version) })}</h3>
      <div class="barra-descarga"><b id="descargaBarra"></b></div><p id="descargaTexto">${T('Empezando…')}</p>`);
    Android.descargarActualizacion(j.apk);
  },
  progreso(p) {
    const b = $('#descargaBarra'), t = $('#descargaTexto');
    if (b) b.style.width = (p < 0 ? 50 : p) + '%';
    if (t) t.textContent = p >= 100 ? T('Listo. Ahora toca «Actualizar» en el aviso de Android.') : p < 0 ? T('Descargando…') : p + ' %';
    if (p >= 100) setTimeout(() => { if (this.descargando) { this.descargando = false; Dialogo.cerrar(); } }, 2500);
  },
  error(m) {
    this.descargando = false;
    if ($('#descargaBarra')) Dialogo.cerrar();
    avisar(T(m === 'cancelado' ? 'Actualización cancelada. Puedes hacerla cuando quieras desde el aviso.'
      : 'No se pudo actualizar. Revisa el internet e inténtalo otra vez.'), 3800);
  },
};

/* ---------------------------------------------------------
   AJUSTES: idioma, sonido, vibración, pantalla, luz de noche y nombre.
   Se guardan en el teléfono (la pantalla completa la recuerda la parte de Android).
   --------------------------------------------------------- */
/* Estilos que se pueden elegir en Ajustes → Personalización. Los colores y texturas están en estilos.css. */
const LIBRERAS = { oscura: 'Madera oscura', clara: 'Madera clara', marmol: 'Mármol', vidrio: 'Vidrio' };
const MESAS = { cafe: 'Café', clara: 'Clara', marmol: 'Mármol', vidrio: 'Vidrio', verde: 'Verde', azul: 'Azul' };
/* La mesa que combina con cada librera: se pone sola al elegir la librera (después se puede cambiar). */
const MESA_A_JUEGO = { oscura: 'cafe', clara: 'clara', marmol: 'marmol', vidrio: 'vidrio' };

const Ajustes = {
  librera: LIBRERAS[localStorage.getItem('librera')] ? localStorage.getItem('librera') : 'oscura',
  mesa: MESAS[localStorage.getItem('mesa')] ? localStorage.getItem('mesa') : 'cafe',
  vibrar: localStorage.getItem('vibrar') !== 'no',
  noche: localStorage.getItem('noche') === 'si',
  encendida: localStorage.getItem('pantallaEncendida') !== 'no',
  nombre: localStorage.getItem('nombreBiblioteca') || '',
  iniciar() {
    $('#btnAjustes').onclick = () => this.abrir();
    $('.letrero-tabla').addEventListener('click', () => this.abrir());
    $('[data-cerrar-ajustes]').onclick = () => this.cerrar();
    $('#ajVolver').onclick = () => this.ir('inicio');
    // Un toque fuera del panel lo cierra (sin abrir el libro que está detrás).
    document.addEventListener('pointerdown', e => {
      if (this.abierto() && !e.target.closest('#panelAjustes, #dialogo, #velo, #ayudaLector')) this.cerrar();
    }, true);
    document.body.classList.toggle('noche', this.noche);
    // En la 1.7 no había mesa de mármol ni de vidrio: a quien ya tenía esa librera se le pone a juego una sola vez.
    if (!localStorage.getItem('mesaAJuego')) {
      localStorage.setItem('mesaAJuego', 'si');
      if (this.librera === 'marmol' || this.librera === 'vidrio') {
        this.mesa = MESA_A_JUEGO[this.librera];
        localStorage.setItem('mesa', this.mesa);
      }
    }
    this.ponerEstilos();
    this.ponerNombre();
  },
  abierto() { return !$('#panelAjustes').classList.contains('oculto'); },
  abrir() {
    if (Dialogo.abierto || !Perfiles.esAdulto()) return;
    this.seccion = 'inicio';
    this.pintar();
    $('#panelAjustes').classList.remove('oculto');
    document.body.classList.add('con-ajustes');
    Sonido.tocar('tic', 0.5);
  },
  cerrar() {
    const n = $('#ajNombre');
    if (n) this.guardarNombre(n.value);
    $('#panelAjustes').classList.add('oculto');
    document.body.classList.remove('con-ajustes');
  },
  ponerNombre() {
    const p = Perfiles.uno();
    $('#nombreBiblioteca').textContent = document.title = this.letrero(p && p.id !== 'yo' ? p.nombre : this.nombre);
  },
  /* Lo que dice el letrero: con el nombre de la persona o, si no hay, «Mi biblioteca». */
  letrero(nombre) { return nombre ? T('La biblioteca de {nombre}', { nombre }) : T('Mi biblioteca'); },
  guardarNombre(v) {
    const n = (v || '').trim().slice(0, 20);
    if (n === this.nombre) return;
    this.nombre = n;
    localStorage.setItem('nombreBiblioteca', n);
    this.ponerNombre();
  },
  ponerIdioma(id) {
    if (id === IDIOMA) return;
    IDIOMA = id;
    localStorage.setItem('idioma', id);
    traducirPagina();
    this.ponerNombre();
    Biblioteca.pintar();
    if (Actualizacion.nueva) $('#avisoVersionTexto').textContent = T('¡Hay una versión nueva ({v})!', { v: Actualizacion.nueva.version });
    this.pintar();
    avisar(T('Idioma: ' + IDIOMAS[id]));
  },
  ponerEstilos() {
    document.body.dataset.librera = this.librera;
    document.body.dataset.mesa = this.mesa;
  },
  /* Muestras para tocar. tipo: 'librera' o 'mesa' */
  muestras(tipo, estilos) {
    return `<div class="muestras muestras-${tipo}" role="radiogroup">${Object.keys(estilos).map(id =>
      `<button data-${tipo}="${id}" role="radio" aria-checked="${this[tipo] === id}" class="${this[tipo] === id ? 'elegido' : ''}">
        <i class="muestra ${tipo}-${id}"></i>${T(estilos[id])}</button>`).join('')}</div>`;
  },
  elegirEstilo(tipo, id) {
    const cambios = tipo === 'librera' ? { librera: id, mesa: MESA_A_JUEGO[id] } : { [tipo]: id };
    for (const [que, valor] of Object.entries(cambios)) {
      this[que] = valor;
      localStorage.setItem(que, valor);
      // Se cambia la marca sin volver a pintar, para que la lista no salte.
      $$(`#listaAjustes .muestras [data-${que}]`).forEach(b => {
        const si = b.dataset[que] === valor;
        b.classList.toggle('elegido', si);
        b.setAttribute('aria-checked', si);
      });
    }
    this.ponerEstilos();
    Sonido.tocar('tic', 0.5);
  },
  /* Un botón verde de los de arriba. El detalle llega ya traducido. */
  atajo(id, ico, titulo, detalle, clase = '') {
    return `<button id="${id}" class="atajo ${clase}"><span class="ajuste-ico">${ico}</span><span class="ajuste-texto"><b>${T(titulo)}</b><small>${detalle}</small></span></button>`;
  },
  fila(ico, titulo, detalle, control, extra = '') {
    return `<div class="ajuste ${extra}"><span class="ajuste-ico">${ico}</span>
      <div class="ajuste-texto"><b>${T(titulo)}</b>${detalle ? `<small>${T(detalle)}</small>` : ''}</div>${control}</div>`;
  },
  /* Una fila que se toca entera: abre una sección o hace algo. */
  puerta(id, ico, titulo, detalle, extra = '') {
    return `<button id="${id}" class="ajuste puerta ${extra}"><span class="ajuste-ico">${ico}</span>
      <span class="ajuste-texto"><b>${T(titulo)}</b>${detalle ? `<small>${T(detalle)}</small>` : ''}</span><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></button>`;
  },
  puedeVibrar() { return !WEB || !!navigator.vibrate; }, // los iPhone no dejan vibrar desde el navegador
  interruptor(id, encendido) {
    return `<button id="${id}" class="interruptor${encendido ? ' si' : ''}" role="switch" aria-checked="${encendido}" aria-label="${T(encendido ? 'Encendido' : 'Apagado')}"><i></i></button>`;
  },

  /* ---------- los dos volúmenes: salen en General y en el botón 🔊 del libro ---------- */
  sonidos() {
    const barra = (clase, valor, minimo, nombre, apagado) => `<div class="ajuste sub${apagado ? ' apagado' : ''}"><span class="ajuste-ico"></span>
      <input class="${clase}" type="range" min="${minimo}" max="100" step="5" value="${Math.round(valor * 100)}" aria-label="${T(nombre)}"${apagado ? ' disabled' : ''}><output>${Math.round(valor * 100)}%</output></div>`;
    return this.fila('🔊', 'Efectos', 'Las hojas, el separador y los marcadores', this.interruptor('ajSonido', Sonido.activo)) +
      barra('volumen-efectos', Sonido.volumen, 0, 'Volumen de los efectos', !Sonido.activo) +
      (Audiolibro.disponible() ? this.fila('🎧', 'Lector', 'La voz que lee los libros', '') + barra('volumen-lector', Sonido.lector, 10, 'Volumen del lector') : '');
  },
  conectarSonidos(caja, repintar) {
    $('#ajSonido', caja).onclick = () => { Sonido.alternar(); repintar(); Sonido.hoja(); };
    const barra = (s, alMover, alSoltar) => {
      const b = $(s, caja);
      if (!b) return;
      b.oninput = () => { b.nextElementSibling.textContent = b.value + '%'; alMover(b.value / 100); };
      b.onchange = alSoltar;
    };
    barra('.volumen-efectos', v => { Sonido.volumen = v; }, () => { localStorage.setItem('volumen', String(Sonido.volumen)); Sonido.hoja(); });
    barra('.volumen-lector', v => { Sonido.lector = v; }, () => { localStorage.setItem('volumenLector', String(Sonido.lector)); Audiolibro.probarVolumen(); });
  },
  ventanaSonidos() {
    Dialogo.abrir('', d => {
      const pintar = () => {
        d.innerHTML = `<h3>${T('Sonido')}</h3>${this.sonidos()}<div class="botones"><button class="btn-grande" data-listo>${T('Listo')}</button></div>`;
        this.conectarSonidos(d, pintar);
        $('[data-listo]', d).onclick = () => Dialogo.cerrar();
      };
      pintar();
    });
  },

  /* ---------- las secciones ---------- */
  SECCIONES: {
    apariencia: ['🎨', 'Apariencia', 'La librera, la mesa y el letrero'],
    general: ['⚙️', 'General', 'Idioma, sonido y lectura'],
    cuenta: ['👤', 'Cuenta y privacidad', 'Tu registro, tus datos y los términos'],
  },
  seccion: 'inicio',
  ir(cual) {
    const n = $('#ajNombre');
    if (n) this.guardarNombre(n.value);
    this.seccion = cual;
    this.pintar();
    $('#listaAjustes').scrollTop = 0;
    Sonido.tocar('tic', 0.5);
  },
  /* Botón «atrás»: de una sección vuelve al inicio de los Ajustes; desde ahí los cierra. */
  atras() { if (this.seccion === 'inicio') this.cerrar(); else this.ir('inicio'); },
  contenido: {
    inicio() {
      const nombres = Perfiles.lista.length ? [Perfiles.uno('yo'), ...Perfiles.lista].map(p => p.nombre).join(', ') : '';
      const nueva = Actualizacion.nueva, v = Actualizacion.version().nombre || '';
      return `<div class="atajos">` +
        (Actualizacion.activa() ? this.atajo('ajVersion', '🔄', 'Actualizar', nueva ? T('¡Ya salió la {v}!', { v: esc(nueva.version) }) : T('Versión {v}', { v: esc(v) }), nueva ? 'hay' : '') : '') + // en Google Play actualiza la tienda
        this.atajo('ajAyuda', '❓', 'Ayuda', T('Cómo se usa')) + this.atajo('ajInvitar', '💌', 'Invitar a un amigo', T('Mándale la app por WhatsApp'), 'ancho') + `</div><div class="ajuste-grupo-caja">` +
        this.fila('🌙', 'Luz de noche', 'Hojas más cálidas para leer de noche', this.interruptor('ajNoche', this.noche)) +
        this.puerta('ajPerfiles', '👥', 'Perfiles', nombres ? esc(nombres) : 'Uno para cada persona, también para niños') +
        (Cifrado.hay() ? this.puerta('ajAmigos', '👫', 'Amigos', Amigos.porResponder() ? '🔴 Tienes una solicitud' : 'Conéctate con otras personas por su ID') : '') +
        this.puerta('ajOrdenar', '🏷️', 'Ordenar mis libros', Perfiles.hayNinos() ? 'El tipo de cada libro y cuáles pueden ver los niños' : 'El tipo de cada libro arma su propia librera') +
        `</div><div class="ajuste-grupo-caja">` +
        Object.keys(this.SECCIONES).map(s => this.puerta('ajSec-' + s, ...this.SECCIONES[s])).join('') + `</div>`;
    },
    apariencia() {
      return this.fila('📚', 'Estilo de la librera', 'El mueble donde están tus libros', this.muestras('librera', LIBRERAS), 'ancho') +
        this.fila('📖', 'Estilo de la mesa', 'Donde se abre el libro. Combina sola con la librera', this.muestras('mesa', MESAS), 'ancho') +
        (Perfiles.actual !== 'yo' ? '' : this.fila('🪧', 'Nombre de la biblioteca', 'Aparece en el letrero de arriba',
          `<input id="ajNombre" type="text" maxlength="20" value="${esc(this.nombre)}" aria-label="${T('Nombre de la biblioteca')}">`, 'ancho'));
    },
    general() {
      const idiomas = Object.keys(IDIOMAS).map(id =>
        `<button data-idioma="${id}" class="${id === IDIOMA ? 'elegido' : ''}">${IDIOMAS[id]}</button>`).join('');
      return this.fila('🌎', 'Idioma', 'Los textos de la app (los libros no cambian)', `<div class="opciones">${idiomas}</div>`, 'ancho') +
        `<h3 class="ajuste-grupo">${T('Sonido')}</h3><div class="ajuste-grupo-caja">` + this.sonidos() +
        this.puerta('ajVoz', '🗣️', 'Voz del lector', 'Elige quién lee') +
        `</div><h3 class="ajuste-grupo">${T('Lectura')}</h3><div class="ajuste-grupo-caja">` +
        this.fila('🖥️', 'Pantalla completa', 'Hoja de borde a borde y sin barras del teléfono', this.interruptor('ajCompleta', Pantalla.completa)) +
        this.fila('💡', 'Pantalla siempre encendida', 'Que no se apague mientras lees', this.interruptor('ajEncendida', this.encendida)) +
        (this.puedeVibrar() ? this.fila('📳', 'Vibrar', 'Un toquecito al poner un marcador', this.interruptor('ajVibrar', this.vibrar)) : '') + `</div>`;
    },
    cuenta() {
      const v = Actualizacion.version(), reg = Registro.datos(), version = T('Versión {v}', { v: esc(v.nombre || '') });
      return `<div class="ajuste-grupo-caja">` + (Actualizacion.activa() ? '' : this.fila('ℹ️', 'Versión de la app', version, '')) +
        this.puerta('ajRegistro', '👤', 'Tu registro', reg && reg.correo ? esc(reg.correo) : 'Sin correo') +
        (Perfiles.hayNinos() ? this.puerta('ajClave', '🔑', 'Clave de adultos', 'Se pide para salir de un perfil de niños') : '') +
        `</div><div class="ajuste-grupo-caja">` + this.puerta('ajPrivacidad', '🔒', 'Privacidad', 'Qué datos se guardan y para qué') +
        this.puerta('ajTerminos', '📜', 'Términos y condiciones', 'Lo que aceptas al usar la app') +
        this.puerta('ajCreditos', '🔤', 'Créditos', 'Diccionario, letras y piezas libres que usa la app') +
        `</div><div class="ajuste-grupo-caja">` + this.puerta('ajBorrar', '🗑️', 'Borrar mi cuenta y mis datos', 'Tus libros se quedan en este aparato', 'peligro') + `</div>`;
    },
  },
  pintar() {
    const L = $('#listaAjustes'), s = this.SECCIONES[this.seccion];
    $('#ajTitulo').textContent = s ? s[0] + ' ' + T(s[1]) : '⚙️ ' + T('Ajustes');
    $('#ajVolver').classList.toggle('oculto', !s);
    L.innerHTML = this.contenido[this.seccion].call(this);

    $$('[data-idioma]', L).forEach(b => { b.onclick = () => this.ponerIdioma(b.dataset.idioma); });
    $$('.muestras [data-librera]', L).forEach(b => { b.onclick = () => this.elegirEstilo('librera', b.dataset.librera); });
    $$('.muestras [data-mesa]', L).forEach(b => { b.onclick = () => this.elegirEstilo('mesa', b.dataset.mesa); });
    if ($('#ajSonido', L)) this.conectarSonidos(L, () => this.pintar());
    const nom = $('#ajNombre', L);
    if (nom) {
      nom.onchange = () => this.guardarNombre(nom.value);
      nom.onkeydown = e => { if (e.key === 'Enter') nom.blur(); };
    }
    const al = (id, hacer) => { const b = $('#' + id, L); if (b) b.onclick = hacer; };
    const interruptor = (id, que, clave, despues) => al(id, () => {
      this[que] = !this[que];
      localStorage.setItem(clave, this[que] ? 'si' : 'no');
      this.pintar();
      if (despues) despues();
    });
    for (const x of Object.keys(this.SECCIONES)) al('ajSec-' + x, () => this.ir(x));
    interruptor('ajNoche', 'noche', 'noche', () => document.body.classList.toggle('noche', this.noche));
    interruptor('ajEncendida', 'encendida', 'pantallaEncendida');
    interruptor('ajVibrar', 'vibrar', 'vibrar', () => Puente.vibrar(25));
    al('ajCompleta', () => { Pantalla.alternar(); this.pintar(); });
    al('ajOrdenar', () => { this.cerrar(); Ordenar.abrir(); });
    al('ajAmigos', () => { this.cerrar(); Amigos.abrir(); });
    al('ajPerfiles', () => { this.cerrar(); Perfiles.abrir(); });
    al('ajClave', () => Perfiles.crearClave());
    al('ajRegistro', () => { this.cerrar(); Registro.abrir(true); });
    al('ajPrivacidad', () => Privacidad.abrir());
    al('ajTerminos', () => Terminos.abrir());
    al('ajBorrar', () => Privacidad.borrar());
    al('ajVersion', () => Actualizacion.buscar(true));
    al('ajInvitar', () => Amigos.invitar());
    al('ajAyuda', () => $('#ayudaLector').classList.remove('oculto'));
    al('ajVoz', () => { if (Audiolibro.disponible()) Android.vozAjustes(); else avisar(T('El audiolibro funciona en el teléfono.')); });
    al('ajCreditos', () => Dialogo.preguntar(T('Créditos'),
      T('Los significados del diccionario vienen del <b>Wikcionario</b> (es.wiktionary.org y en.wiktionary.org, por medio de kaikki.org) y las palabras más usadas, de <b>FrequencyWords</b>, de Hermit Dave. Están resumidos y adaptados, con licencia <b>CC BY-SA 4.0</b> (creativecommons.org/licenses/by-sa/4.0).<br><br>La pronunciación del inglés viene del <b>CMU Pronouncing Dictionary</b>, © 1993-2015 Carnegie Mellon University.<br><br>Para abrir otros formatos se usan <b>foliate-js</b> (© John Factotum), <b>fflate</b> (© Arjun Barrett), <b>libarchive.js</b> y <b>libarchive</b> (© Tim Kientzle y otros), y las letras <b>Literata</b> y <b>Cousine</b> (SIL OFL 1.1). Las hojas pasan con <b>StPageFlip</b> y los PDF se leen con <b>pdf.js</b>.'),
      [{ texto: T('Listo'), valor: true }]));
  },
};

/* ---------------------------------------------------------
   AYUDAS PARA ANDROID (atrás, importar libros)
   --------------------------------------------------------- */
window.atras = function () {
  if (!$('#importando').classList.contains('oculto')) return true;
  if (Dialogo.abierto) { Dialogo.cerrar(); return true; }
  if (Marcar.activo) { Marcar.cerrar(); return true; }
  if (Diccionario.activo) { Diccionario.atras(); return true; }
  if (!$('#cuadricula').classList.contains('oculto')) { Cuadricula.cerrar(); return true; }
  if (!$('#panelMarcadores').classList.contains('oculto')) { PanelMarcadores.cerrar(); return true; }
  if (!$('#ayudaLector').classList.contains('oculto')) { cerrarAyuda(); return true; }
  if (Privacidad.abierta()) { Privacidad.cerrar(); return true; }
  if (Terminos.abierto()) return Terminos.atras();
  if (Ajustes.abierto()) { Ajustes.atras(); return true; }
  if (Galeria.abierta()) { Galeria.cerrar(); return true; }
  if (Amigos.abierto()) { Amigos.atras(); return true; }
  if (Registro.abierto()) return Registro.atras();
  if (Permiso.abierto()) return false;
  if (Ordenar.abierto()) { Ordenar.cerrar(); return true; }
  if (Perfiles.abierta()) return Perfiles.atras();
  if (Lupa.abierta) { Lupa.cerrar(); return true; }
  if (Audiolibro.activo) { Audiolibro.cerrar(); return true; }
  if (Lector.l) { cerrarLibro(); return true; }
  return false;
};

window.alImportar = async function (info) {
  if (info.estado === 'convertir') { Formatos.deAndroid(info); return; } // no es un PDF: primero se arman sus hojas
  Envios.importado(info);
  const caja = $('#importando');
  if (info.estado === 'copiando') {
    caja.classList.remove('oculto');
    $('#importandoTexto').textContent = T(info.texto || 'Guardando el libro…') + (info.pct != null ? ' ' + info.pct + '%' : '');
    $('#importandoBarra').style.width = (info.pct || 0) + '%';
  } else if (info.estado === 'listo') {
    caja.classList.add('oculto');
    if (Lector.l) await cerrarLibro(true);
    await Biblioteca.cargar(info.id);
    const l = LIBROS.find(x => x.id === info.id);
    if (l && Galeria.pidio === l.id && !l.crudo.tipo) { Tipos.poner(l, 'infantil', 0); Biblioteca.pintar(l.id); } // los cuentos de la galería son para todos
    Galeria.pidio = null;
    Galeria.pintar();
    Sonido.tocar('pegar', 0.8);
    if (l && !l.crudo.tipo && !info.actualizado) Tipos.preguntar(l.id);
    if (l && Perfiles.actual && !Perfiles.puedeVer(l)) { avisar(T('📗 El libro se guardó. Una persona adulta tiene que elegir si lo puedes leer.'), 4500); return; }
    avisar(T(info.actualizado ? '📗 Libro actualizado a la nueva versión. Tus marcadores siguen ahí.' : '📗 ¡Nuevo libro en tu biblioteca!'), 4000);
  } else if (info.estado === 'error') {
    caja.classList.add('oculto');
    avisar(T('No se pudo agregar el libro: {m}', { m: T(info.mensaje || 'error desconocido') }), 5000);
  }
};

function cerrarAyuda() {
  $('#ayudaLector').classList.add('oculto');
  localStorage.setItem('ayudaVista', 'si');
  const e = Lector.l && Lector.l.estado;
  const p = e && (e.separador || e.ultimaPagina);
  if (p > 1) {
    Lector.irA(Lector.indiceDe(p));
    if (e.separador) avisar(T('Se abrió donde dejaste el separador: página {p}.', { p: e.separador }), 3200);
  }
}

/* ---------------------------------------------------------
   INICIO
   --------------------------------------------------------- */
function bloquearLibro() { return Lupa.abierta || hayVentana(); }
function hayVentana() {
  return Marcar.activo || Diccionario.activo || Dialogo.abierto || !$('#cuadricula').classList.contains('oculto') ||
    !$('#panelMarcadores').classList.contains('oculto') || !$('#ayudaLector').classList.contains('oculto');
}

async function iniciar() {
  traducirPagina();
  Pantalla.iniciar();
  Sonido.cargar();
  Lector.configurarToques();
  Ojear.iniciar();
  Lupa.iniciar();
  Marcar.iniciar();
  Separador.iniciar();
  Actualizacion.iniciar();
  Ajustes.iniciar();
  Audiolibro.iniciar();
  Diccionario.iniciar();
  Galeria.iniciar();
  Privacidad.iniciar();
  Biblioteca.iniciar();
  Ordenar.iniciar();
  Perfiles.iniciar();
  Registro.iniciar();
  Permiso.iniciar();
  Terminos.iniciar();
  Amigos.iniciar();

  // Mientras hay una ventana encima, el libro no debe recibir los movimientos del dedo.
  for (const tipo of ['touchmove', 'touchend', 'mousemove', 'mouseup']) {
    window.addEventListener(tipo, e => { if (bloquearLibro() && !e.target.closest('#lupa')) e.stopPropagation(); }, { capture: true, passive: true });
  }
  document.addEventListener('contextmenu', e => { if (!e.target.closest('input')) e.preventDefault(); });
  document.addEventListener('pointerdown', () => Sonido.desbloquear());

  $('#btnVolver').onclick = $('#btnVolver2').onclick = () => cerrarLibro();
  $('#btnMarcar').onclick = () => { Lector.mostrarBarras(true); Marcadores.dialogo(); };
  $('#btnMarcadores').onclick = () => PanelMarcadores.abrir();
  $('#btnMarcarAqui').onclick = () => { PanelMarcadores.cerrar(); Marcadores.dialogo(); };
  $('#btnPaginas').onclick = () => Cuadricula.abrir();
  $('#btnLupa').onclick = () => (Lupa.abierta ? Lupa.cerrar() : Lupa.abrir(Lector.visibles()[Lector.visibles().length - 1]));
  $('#btnSonido').onclick = () => Ajustes.ventanaSonidos();
  $('#btnCompleta').onclick = () => Pantalla.alternar();
  $('#velo').onclick = () => Dialogo.cerrar();
  $('#ayudaLector .btn-grande').onclick = () => cerrarAyuda();
  $$('[data-cerrar]').forEach(b => b.onclick = () => { Cuadricula.cerrar(); PanelMarcadores.cerrar(); });
  $$('#barraSup, #barraInf').forEach(b => b.addEventListener('pointerdown', () => { if (Lector.l) Lector.mostrarBarras(true); }));

  document.addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input')) return;
    if (e.key === 'Escape') window.atras();
    if (Lupa.abierta && !hayVentana() && /^Arrow(Right|Left)$/.test(e.key)) Lupa.mover(e.key === 'ArrowRight' ? 1 : -1);
    if (!Lector.pf || bloquearLibro()) return;
    if (e.key === 'ArrowRight') Lector.pf.flipNext();
    if (e.key === 'ArrowLeft') Lector.pf.flipPrev();
  });

  let timerMedida;
  window.addEventListener('resize', () => {
    clearTimeout(timerMedida);
    timerMedida = setTimeout(() => {
      if (Lector.l) { Lector.reconstruir(); if (Lupa.abierta) Lupa.cargar({ quieto: true }); }
      if (Math.abs(window.innerWidth - Biblioteca.anchoPintado) > 30) Biblioteca.pintar();
    }, 220);
  });

  await Biblioteca.cargar();
  if (NATIVO && Android.listo) Android.listo();
}
document.addEventListener('DOMContentLoaded', iniciar);
