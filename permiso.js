/* ---------------------------------------------------------
   PERMISO: cada dispositivo pide permiso una vez y EducaT-e lo aprueba desde un correo (google/Permisos.gs).
   - El código de cada dispositivo solo lo ve EducaT-e, en el correo y en la hoja: aquí no se muestra ni se guarda.
   - Se mandan el nombre, el correo, el tipo de aparato y un número al azar de este dispositivo. Nunca los libros.
   - Ya aprobado se lee sin internet; cada vez que hay conexión se confirma que el permiso sigue, y a los 30 días sin conexión se pide una.
   - Si se quita el permiso solo se cierra la app: los libros, marcadores y marcas no se borran.
   - Antes de avisarle a EducaT-e se comprueba el correo: el programa de Google manda ahí un código de 6 números y la persona lo escribe aquí.
   En 'permiso', estado es: 'porPedir' (falta mandarlo), 'correo' (falta el código), 'pendiente', 'aprobado', 'rechazado' o 'bloqueado'.
   --------------------------------------------------------- */
const SERVIDOR_PERMISOS = 'https://script.google.com/macros/s/AKfycbxjURBMjiSeER6T6nwC-NLcZprGkxxg0v-le2xeEUWryx3DCOrWRxyKY_8ihnWsbznD/exec';
const DIAS_SIN_INTERNET = 30;
const Permiso = {
  reloj: null, esperando: 0, ocupado: false, sinRed: false, revisado: 0,

  datos() { try { return JSON.parse(localStorage.getItem('permiso')) || {}; } catch (e) { return {}; } },
  guardar(cambios) {
    const d = { ...this.datos(), ...cambios };
    localStorage.setItem('permiso', JSON.stringify(d));
    return d;
  },
  /* El número de este dispositivo: al azar, no dice nada de la persona ni del teléfono. */
  id() {
    let { id } = this.datos();
    if (!/^[0-9a-f]{40}$/.test(id || '')) {
      id = [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join('');
      this.guardar({ id });
    }
    return id;
  },
  aparato() {
    const ua = navigator.userAgent;
    if (/iPhone|iPod/.test(ua)) return 'iPhone';
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
    const m = /Android [\d.]+; (.+?)(?: Build\/|; wv\)|\) AppleWebKit)/.exec(ua);
    if (/Android/.test(ua)) return 'Android' + (m && m[1].length > 1 && !/^wv$/.test(m[1]) ? ' · ' + m[1].trim() : '');
    return 'Computadora';
  },
  pedido() { return !!this.datos().estado; },
  vencido(d = this.datos()) { const dias = (Date.now() - (d.visto || 0)) / 864e5; return dias > DIAS_SIN_INTERNET || dias < -2; },
  aprobado() { const d = this.datos(); return d.estado === 'aprobado' && !this.vencido(d); },
  abierto() { return !$('#permiso').classList.contains('oculto'); },

  iniciar() {
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.pedido() && (this.abierto() || Date.now() - this.revisado > 6 * 36e5)) this.revisar(); });
    window.addEventListener('online', () => { if (this.pedido() && (this.abierto() || this.sinRed)) this.revisar(); });
    if (!this.pedido()) return; // el registro está abierto: al terminarlo se pide
    if (!this.aprobado()) this.mostrar();
    this.revisar();
  },
  /* Al terminar el registro o al cambiar el nombre o el correo. */
  pedir() {
    const d = this.datos();
    this.guardar({ estado: d.estado || 'porPedir', falta: true });
    if (!this.aprobado()) this.mostrar();
    this.revisar();
  },

  /* Se borró la cuenta: este aparato olvida el registro y el permiso, y vuelve a la bienvenida.
     Si estaba bloqueado conserva su número, para que borrar la cuenta no quite el bloqueo. */
  async olvidar(queda) {
    const id = this.id();
    clearTimeout(this.reloj);
    if (Lector.l) await cerrarLibro(true);
    localStorage.removeItem('permiso');
    localStorage.removeItem('registro');
    localStorage.removeItem('terminos');
    if (queda) this.guardar({ id });
    this.sinRed = false;
    Ajustes.cerrar(); // guarda lo escrito en el nombre: por eso va antes de vaciarlo
    Ajustes.guardarNombre('');
    Perfiles.olvidar();
    Amigos.olvidar();
    $('#permiso').classList.add('oculto');
    Registro.abrir(false);
  },

  async preguntar(que, segundos = 25) {
    const corte = new AbortController(), t = setTimeout(() => corte.abort(), segundos * 1000);
    try {
      const r = await fetch(SERVIDOR_PERMISOS, { // como texto simple: así el navegador deja leer la respuesta de Google
        method: 'POST', credentials: 'omit', cache: 'no-store', signal: corte.signal,
        body: JSON.stringify({ id: this.id(), version: Actualizacion.version().nombre || '', terminos: Terminos.aceptados() ? TERMINOS : undefined, comprobar: true, idioma: IDIOMA, ...que }),
      });
      return await r.json();
    } finally { clearTimeout(t); }
  },
  async revisar() {
    if (this.ocupado) return;
    this.ocupado = true;
    clearTimeout(this.reloj);
    const reg = Registro.datos() || {}, enviado = reg.nombre + '|' + reg.correo;
    const pide = this.datos().falta || this.datos().estado === 'porPedir';
    let r = null;
    try {
      r = await this.preguntar(pide ? { a: 'pedir', nombre: reg.nombre, correo: reg.correo, aparato: this.aparato(), invito: this.invito() } : { a: 'estado' });
    } catch (e) { /* sin internet */ }
    this.ocupado = false;
    this.sinRed = !r || !!r.error;
    if (r && r.estado === 'desconocido') this.guardar({ estado: 'porPedir', falta: true }); // se borró de la lista: se pide otra vez
    else if (r && ['correo', 'pendiente', 'aprobado', 'rechazado', 'bloqueado'].includes(r.estado)) {
      const antes = this.datos().estado, ahora = Registro.datos() || {};
      this.revisado = Date.now();
      this.guardar({ estado: r.estado, codigo: undefined /* lo guardaba la 1.13 */, visto: Date.now(), falta: pide ? ahora.nombre + '|' + ahora.correo !== enviado : false });
      if (r.estado === 'correo' && r.mandado === false) this.sinMandar = true; else if (r.mandado) this.sinMandar = false;
      if (r.estado === 'aprobado') { if (this.abierto()) this.entrar(antes !== 'aprobado'); return; }
    }
    if (!this.aprobado()) this.mostrar();
  },
  entrar(primeraVez) {
    clearTimeout(this.reloj);
    this.esperando = 0;
    $('#permiso').classList.add('oculto');
    $('#permisoTarjeta').innerHTML = '';
    Sonido.tocar('abrir', 0.7);
    Tipos.preguntarPendiente();
    setTimeout(() => Amigos.invitado(), 1200);
    avisar(T(primeraVez ? '¡Hola, {nombre}! Esta es tu biblioteca.' : 'Listo, ya puedes seguir leyendo.', { nombre: Ajustes.nombre }), 3200);
  },

  invito: () => localStorage.getItem('invito') || undefined,

  /* ---------- el código que llega al correo ---------- */
  sinMandar: false,
  pintarCodigo() {
    const correo = (Registro.datos() || {}).correo || '', c = $('#permisoTarjeta');
    if ($('#codigoForma', c) && $('#codigoForma', c).dataset.correo === correo) return; // que no se borre lo que está escribiendo
    c.innerHTML = `<div class="registro-dibujo">✉️</div>
      <h2>${T('Comprueba tu correo')}</h2>
      <p>${T('Mandamos un código de 6 números a <b>{correo}</b>. Escríbelo aquí para saber que el correo es tuyo.', { correo: esc(correo) })}</p>
      <form id="codigoForma" novalidate><input id="codigo" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" aria-label="${T('Código de 6 números')}" placeholder="000000">
        <p id="codigoError" role="alert"></p>
        <button type="submit" class="btn-grande">${T('Comprobar')}</button></form>
      <small>${T('Tarda unos segundos en llegar. Si no lo ves, busca en Spam o correo no deseado.')}</small>
      <button class="registro-enlace" data-otro>${T('Mandar otro código')}</button>
      <button class="registro-enlace" data-cambiar>${T('El correo está mal: cambiarlo')}</button>`;
    const f = $('#codigoForma', c), i = $('#codigo', c), error = t => { const e = $('#codigoError', c); if (e) e.textContent = t; };
    f.dataset.correo = correo;
    if (this.sinMandar) error(T('No pude mandar el código. Inténtalo más tarde o usa otro correo.'));
    i.oninput = () => { i.value = i.value.replace(/\D/g, '').slice(0, 6); error(''); if (i.value.length === 6) f.requestSubmit(); };
    f.onsubmit = async e => {
      e.preventDefault();
      if (this.probando) return;
      if (i.value.length !== 6) { error(T('Son 6 números.')); return; }
      this.probando = true;
      error(T('Revisando…'));
      let r = null;
      try { r = await this.preguntar({ a: 'codigo', codigo: i.value, invito: this.invito() }); } catch (x) { /* sin internet */ }
      this.probando = false;
      if (r && r.estado && r.estado !== 'correo') { i.blur(); this.guardar({ estado: r.estado, visto: Date.now(), falta: false }); this.esperando = Date.now(); if (r.estado === 'aprobado') this.entrar(true); else this.mostrar(); return; }
      if (r) i.value = '';
      error(T(!r ? 'No pude conectarme. Revisa el internet e inténtalo otra vez.' : r.error === 'codigo' ? 'Ese no es el código. Revísalo e inténtalo otra vez.' : 'Ese código ya no sirve. Pide otro.'));
    };
    $('[data-otro]', c).onclick = async () => {
      error(T('Mandando…'));
      let r = null;
      try { r = await this.preguntar({ a: 'otro' }); } catch (x) { /* sin internet */ }
      this.sinMandar = !!r && r.mandado === false && !r.espera;
      error(!r ? T('No pude conectarme. Revisa el internet e inténtalo otra vez.') : r.mandado ? T('Listo, te mandamos otro. Usa el más nuevo.') : r.espera ? T('Acabamos de mandarte uno. Espera {n} segundos para pedir otro.', { n: r.espera }) : T('No pude mandar el código. Inténtalo más tarde o usa otro correo.'));
    };
    $('[data-cambiar]', c).onclick = () => this.cambiar();
  },
  async cambiar() { if (!await Perfiles.permiso()) return; clearTimeout(this.reloj); $('#permiso').classList.add('oculto'); Registro.abrir(true); },

  /* ---------- la pantalla de espera ---------- */
  mostrar() {
    if (Registro.abierto()) return;
    if (Lector.l) cerrarLibro(true);
    if (!this.abierto()) this.esperando = Date.now();
    const d = this.datos(), e = d.estado;
    if (e === 'correo') { clearTimeout(this.reloj); this.pintarCodigo(); $('#permiso').classList.remove('oculto'); return; }
    const [dibujo, titulo, texto] =
      e === 'aprobado' ? ['📶', 'Conéctate a internet un momento', 'Hace más de 30 días que la app no se conecta. Solo necesita confirmar tu permiso; tus libros siguen aquí.']
      : e === 'pendiente' ? ['⏳', 'Tu solicitud fue enviada', 'Cuando EducaT-e la apruebe, la app se abre sola. Puedes cerrarla y volver más tarde.']
      : e === 'rechazado' ? ['🔒', 'Tu solicitud no fue aprobada', 'Si crees que es un error, comunícate con EducaT-e y di tu nombre y tu correo.']
      : e === 'bloqueado' ? ['🔒', 'Este dispositivo no tiene permiso', 'Tus libros y marcadores siguen guardados. Comunícate con EducaT-e y di tu nombre y tu correo.']
      : ['✉️', 'Enviando tu solicitud…', 'La primera vez se necesita internet.'];
    $('#permisoTarjeta').innerHTML = `<div class="registro-dibujo">${dibujo}</div>
      <h2>${T(titulo)}</h2><p>${T(texto)}</p>
      <p id="permisoRed" role="status">${this.sinRed ? T('No pude conectarme. Revisa el internet; lo intento otra vez en un momento.') : ''}</p>
      <button class="btn-grande" data-revisar>${T(e === 'porPedir' ? 'Intentar otra vez' : 'Revisar ahora')}</button>
      ${e === 'porPedir' || e === 'pendiente' ? `<button class="registro-enlace" data-cambiar>${T('Cambiar mi nombre o mi correo')}</button>` : ''}
      ${e === 'porPedir' ? '' : `<button class="registro-enlace" data-borrar>${T('Borrar mi cuenta y mis datos')}</button>`}
      ${Actualizacion.nueva ? `<button class="registro-enlace" data-version>${T('¡Hay una versión nueva ({v})!', { v: esc(Actualizacion.nueva.version) })}</button>` : ''}`;
    $('#permiso').classList.remove('oculto');
    const boton = (s, f) => { const b = $(s, $('#permisoTarjeta')); if (b) b.onclick = f; };
    boton('[data-revisar]', async () => {
      $('#permisoRed').textContent = T('Revisando…');
      await this.revisar();
      if (this.abierto() && !this.sinRed && this.datos().estado === 'pendiente') $('#permisoRed').textContent = T('Todavía no está aprobada.');
    });
    boton('[data-cambiar]', () => this.cambiar());
    boton('[data-borrar]', () => Privacidad.borrar());
    boton('[data-version]', () => Actualizacion.ofrecer());
    // Al principio pregunta seguido, para abrirse casi al instante; después, con calma.
    const min = (Date.now() - this.esperando) / 6e4;
    clearTimeout(this.reloj);
    this.reloj = setTimeout(() => { if (!document.hidden) this.revisar(); }, min < 3 ? 10000 : min < 20 ? 30000 : 120000);
  },
};
