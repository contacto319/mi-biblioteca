/* ---------------------------------------------------------
   PASARSE LIBROS ENTRE AMIGOS: siempre directo dentro de la app, nunca por WhatsApp ni correo. Se manda una copia y cada quien se queda con la suya. Las marcas no van.
   1. El libro se parte en pedazos y cada uno se cierra aquí con una llave nueva, que solo sirve para este envío.
   2. Los pedazos cerrados pasan por el programa de Google, que los guarda en la memoria unas 6 horas y luego se borran solos
      (Permisos.gs, envio_). La llave va aparte, dentro de un mensaje cifrado entre los dos: allá no se pueden abrir.
   3. Al otro le sale la ventana para recibirlo. Si llegó tarde, su app lo pide de nuevo y esta lo vuelve a mandar sola.
   Usa los amigos y el buzón de amigos.js. En 'datos' (base 'amigos'): libros (por recibir), mandados y entregados.
   --------------------------------------------------------- */
/* El logo de compartir: dos libros que se cambian. */
const LOGO_COMPARTIR = '<svg class="logo-compartir" viewBox="0 0 64 64" aria-hidden="true"><g transform="translate(19 38) rotate(-8) scale(1.12)"><path d="M-10-14h17a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3h-17z" fill="#ef8b2c"/><path d="M-10-14h3.5v28H-10a3 3 0 0 1-3-3v-22a3 3 0 0 1 3-3z" fill="#b8610f"/><rect x="-3" y="-8.5" width="9.5" height="5.5" rx="1" fill="#fff3cf"/><path d="M-10 10.5h20" stroke="#fff3cf" stroke-width="2.2"/></g><g transform="translate(46 28) rotate(8) scale(1.12)"><path d="M-10-14h17a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3h-17z" fill="#8a55c7"/><path d="M-10-14h3.5v28H-10a3 3 0 0 1-3-3v-22a3 3 0 0 1 3-3z" fill="#5f3492"/><rect x="-3" y="-8.5" width="9.5" height="5.5" rx="1" fill="#fff3cf"/><path d="M-10 10.5h20" stroke="#fff3cf" stroke-width="2.2"/></g><path d="M12 15c5-7 13-9 21-6M27 3.5l7 5.7-6.5 6.3" fill="none" stroke="#46b552" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M52 51c-5 7-13 9-21 6M37 62.5l-7-5.7 6.5-6.3" fill="none" stroke="#3d9bea" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const Envios = {
  MAXIMO: 25 * 1024 * 1024,
  TROZO: 74984,   // cerrado y escrito en letras da 100 000, lo que cabe en cada casilla de Google
  JUNTOS: 8,      // pedazos en cada viaje
  A_LA_VEZ: 3,    // viajes al mismo tiempo
  ocupado: false, alTerminar: null,

  disponible: () => Cifrado.hay() && NATIVO && (WEB ? !!Android.recibirLibro : !!Android.recibirTrozo),
  megas: n => (n / 1048576 < 0.1 ? 0.1 : n / 1048576).toLocaleString(IDIOMA === 'en' ? 'en-US' : 'es-SV', { maximumFractionDigits: 1 }) + ' MB',
  titulo: t => String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || T('Sin nombre'),

  /* ---------- piezas ---------- */
  /* De dónde se leen los bytes del libro: en Android, del archivo; en el iPhone, de lo guardado. */
  async fuente(l) {
    if (WEB) {
      const f = await Android.archivoPara(l.id, tituloDe(l));
      return { tamano: f.size, leer: async (a, b) => new Uint8Array(await f.slice(a, b).arrayBuffer()) };
    }
    return {
      tamano: Number(Android.pdfTamano(l.id)),
      leer: async (a, b) => {
        const r = await fetch(`/libro/${encodeURIComponent(l.id)}/trozo?a=${a}&b=${b}`);
        if (!r.ok) throw new Error('leer');
        return new Uint8Array(await r.arrayBuffer());
      },
    };
  },
  /* Un viaje al servidor. Si se corta, lo intenta otras dos veces. */
  async insistir(que, t) {
    for (let n = 0; ; n++) {
      let r = null;
      try { r = await Permiso.preguntar(que, 90); } catch (e) { /* sin internet, o Google estaba ocupado */ }
      if (r && r.error !== 'ocupado') {
        if (r.error) throw new Error(r.error);
        return r;
      }
      if (n === 2) throw new Error('red');
      await new Promise(s => setTimeout(s, 1000 + 2000 * n));
      if (t && t.alto) throw new Error('cancelado');
    }
  },
  /* Reparte los pedazos en varios viajes a la vez. */
  async enViajes(partes, t, hacer) {
    let sigue = 0, hechos = 0;
    const uno = async () => {
      while (sigue < partes) {
        if (t.alto) throw new Error('cancelado');
        const i = sigue, c = Math.min(this.JUNTOS, partes - i);
        sigue += c;
        await hacer(i, c);
        hechos += c;
        t.avance(hechos / partes);
      }
    };
    try { await Promise.all(Array.from({ length: this.A_LA_VEZ }, uno)); } catch (e) { sigue = partes; throw e; }
  },
  /* La ventana con la barra. «Atrás» la quita, pero el envío sigue. */
  ventana(titulo, libro) {
    const t = { alto: false, avance: x => { const b = $('#envioBarra'); if (b) b.style.width = Math.round(x * 100) + '%'; } };
    Dialogo.abrir(`<h3>${esc(titulo)}</h3><p>${esc(libro)}</p><div class="barra-descarga"><b id="envioBarra"></b></div>
      <p><small>${T('No cierres la app hasta que termine.')}</small></p><button class="btn-grande gris" data-parar>${T('Cancelar')}</button>`, d => {
      $('[data-parar]', d).onclick = () => { t.alto = true; Dialogo.cerrar(); };
    });
    return t;
  },
  quitarVentana() { if ($('#envioBarra')) Dialogo.cerrar(); },

  /* ---------- mandar ---------- */
  /* Desde el menú de un libro: ¿a quién? */
  async aQuien(l) {
    if (!await Perfiles.permiso()) return;
    try { await Amigos.leer(); } catch (e) { console.warn('amigos', e); return; }
    const lista = Amigos.d.lista;
    if (!lista.length) {
      const ir = await Dialogo.preguntar(T('Primero agrega a un amigo'), T('Invita a alguien por WhatsApp o escribe su ID. Cuando acepte, le mandas libros directo desde la app.'),
        [{ texto: T('Ahora no'), clase: 'gris', valor: false }, { texto: T('Ir a Amigos'), valor: true }]);
      if (ir) Amigos.abrir();
      return;
    }
    Dialogo.abrir(`<h3>${T('¿A quién se lo mandas?')}</h3><p>${esc(tituloDe(l))}</p>
      <div class="menu-libro envio-lista">${lista.map(a => `<button class="btn-grande" data-para="${a.id}">${esc(a.nombre)}</button>`).join('')}</div>
      <button class="btn-grande gris" data-no>${T('Cancelar')}</button>`, d => {
      $('[data-no]', d).onclick = () => Dialogo.cerrar();
      $$('[data-para]', d).forEach(b => { b.onclick = () => { Dialogo.cerrar(); this.mandar(Amigos.uno(b.dataset.para), l); }; });
    });
  },
  /* La primera vez recuerda qué se puede compartir. */
  async aceptaAviso() {
    if (localStorage.getItem('avisoCompartir')) return true;
    const si = await Dialogo.preguntar(T('Antes de compartir'),
      T('Comparte solo libros tuyos, gratuitos o que tengas permiso de compartir. Compartir libros con derechos de autor puede ser ilegal, y quien lo envía es responsable.'),
      [{ texto: T('Cancelar'), clase: 'gris', valor: false }, { texto: T('Entendido'), valor: true }]);
    if (si) localStorage.setItem('avisoCompartir', 'si');
    return si;
  },
  async mandar(a, l) {
    if (!a || !await this.aceptaAviso()) return;
    if (this.ocupado) { avisar(T('Espera a que termine el libro anterior.')); return; }
    this.ocupado = true;
    const lid = Cifrado.aTexto(crypto.getRandomValues(new Uint8Array(16))), t = this.ventana(T('Mandando a {nombre}…', { nombre: a.nombre }), tituloDe(l));
    let mal = '', tamano = 0;
    try {
      await this.subir(a, l, lid, t);
      Amigos.d.mandados = [...Amigos.d.mandados, { lid, para: a.id, libro: l.id, titulo: this.titulo(tituloDe(l)) }].slice(-40);
      await Amigos.guardar();
    } catch (e) { mal = e.message || 'error'; tamano = e.tamano; console.warn('envío', mal); }
    this.ocupado = false;
    this.quitarVentana();
    if (!mal) {
      Sonido.tocar('pegar', 0.8);
      avisar(T('Listo. A {nombre} le saldrá el libro cuando entre a su app.', { nombre: a.nombre }), 4500);
    } else if (mal === 'grande') this.muyGrande(tamano);
    else if (mal !== 'cancelado') avisar(this.problema(mal, a.nombre), 5000);
  },
  async subir(a, l, lid, t) {
    const f = await this.fuente(l);
    if (!(f.tamano > 0)) throw new Error('leer');
    if (f.tamano > this.MAXIMO) throw Object.assign(new Error('grande'), { tamano: f.tamano });
    const partes = Math.ceil(f.tamano / this.TROZO), { envio } = await this.insistir({ a: 'envio', amigo: a.id, partes }, t);
    const clave = Cifrado.aTexto(crypto.getRandomValues(new Uint8Array(32))), k = await Cifrado.llaveDeLibro(clave), atado = lid + '|' + partes;
    await this.enViajes(partes, t, async (i, c) => {
      const b = await f.leer(i * this.TROZO, Math.min(f.tamano, (i + c) * this.TROZO)), trozos = [];
      for (let j = 0; j < c; j++) trozos.push(await Cifrado.cerrarPieza(k, b.subarray(j * this.TROZO, (j + 1) * this.TROZO), i + j, atado));
      await this.insistir({ a: 'subir', envio, i, trozos }, t);
    });
    if (t.alto) throw new Error('cancelado');
    if (!Amigos.uno(a.id)) throw new Error('noexiste'); // se quitaron mientras se mandaba
    const r = await Amigos.mandar(a, { t: 'libro', lid, envio, clave, partes, tamano: f.tamano, titulo: this.titulo(tituloDe(l)), archivo: this.titulo(l.crudo && l.crudo.archivo || tituloDe(l) + '.pdf'), libro: l.id });
    if (!r.bien) throw new Error(r.error || 'red');
  },
  problema(que, nombre) {
    return T(que === 'red' ? 'Se cortó el internet. Inténtalo otra vez.'
      : que === 'noexiste' ? '{nombre} ya no tiene esa ID. Pídele la nueva y agrégala otra vez.'
      : que === 'muchos' ? 'Ya mandaste muchos libros seguidos. Inténtalo dentro de unas horas.'
      : que === 'lleno' ? '{nombre} tiene muchos avisos sin ver. Inténtalo más tarde.'
      : 'No se pudo por ahora. Inténtalo más tarde.', { nombre });
  },
  muyGrande(tamano) {
    return Dialogo.preguntar(T('Este libro es muy grande'), T('Se pueden mandar libros de hasta 25 MB. Este pesa {m}.', { m: this.megas(tamano) }), [{ texto: T('Listo'), valor: true }]);
  },
  /* Alguien no alcanzó a recogerlo y lo pidió otra vez: se manda solo, sin ventana. */
  async pendientes() {
    const y = !this.ocupado && Amigos.d && Amigos.d.mandados.find(x => x.otra), a = y && Amigos.uno(y.para);
    if (!y) return;
    const l = LIBROS.find(x => x.id === y.libro), fuera = () => { Amigos.d.mandados = Amigos.d.mandados.filter(x => x !== y); };
    if (!a) { fuera(); await Amigos.guardar(); return; }
    this.ocupado = true;
    try {
      if (!l) { fuera(); await Amigos.mandar(a, { t: 'yano', lid: y.lid }); return; }
      avisar(T('Mandando otra vez «{titulo}» a {nombre}…', { titulo: y.titulo, nombre: a.nombre }), 3500);
      await this.subir(a, l, y.lid, { alto: false, avance() {} });
      y.otra = false;
    } catch (e) {
      console.warn('envío', e.message);
      y.fallos = (y.fallos || 0) + 1;
      if (y.fallos >= 5) fuera();
    } finally {
      this.ocupado = false;
      await Amigos.guardar();
    }
  },

  /* ---------- lo que llega de un amigo (lo llama Amigos.llego, ya descifrado) ---------- */
  llego(a, m) {
    const d = Amigos.d, lid = String(m.lid || '');
    if (!/^[\w-]{22}$/.test(lid)) return;
    if (m.t === 'libro') {
      const x = { lid, de: a.id, envio: String(m.envio), clave: String(m.clave), partes: m.partes, tamano: m.tamano, titulo: this.titulo(m.titulo), archivo: this.titulo(m.archivo), libro: String(m.libro || '').slice(0, 80) };
      if (!/^[0-9a-f]{32}$/.test(x.envio) || !/^[\w-]{43}$/.test(x.clave) || !Number.isInteger(x.tamano) || x.tamano < 1 || x.tamano > this.MAXIMO || x.partes !== Math.ceil(x.tamano / this.TROZO)) return;
      const otros = d.libros.filter(y => !(y.lid === lid && y.de === a.id));
      if (otros.length < 20) d.libros = [...otros, x];
      return;
    }
    const mio = d.mandados.find(y => y.lid === lid && y.para === a.id);
    if (m.t === 'quiero' && mio) mio.otra = true;
    else if (m.t === 'tengo' && mio) {
      d.mandados = d.mandados.filter(y => y !== mio);
      d.entregados = [...d.entregados, { nombre: a.nombre, titulo: mio.titulo }].slice(-10);
    } else if (m.t === 'yano') {
      const x = d.libros.find(y => y.lid === lid && y.de === a.id);
      if (x) { x.yano = true; x.vista = false; }
    }
  },
  /* Dejaron de ser amigos: lo que estaba en camino se olvida. */
  soltar(id) {
    const d = Amigos.d;
    d.libros = d.libros.filter(x => x.de !== id);
    d.mandados = d.mandados.filter(x => x.para !== id);
  },
  detalle(x) { return T('De {nombre}', { nombre: (Amigos.uno(x.de) || {}).nombre || '' }) + ' · ' + this.megas(x.tamano); },

  /* La ventana al entrar. Devuelve true si mostró algo. */
  async preguntar() {
    const d = Amigos.d;
    if (d.entregados.length) {
      const e = d.entregados.shift();
      await Amigos.guardar();
      avisar(T('{nombre} ya recibió «{titulo}».', e), 4200);
    }
    const x = d.libros.find(y => !y.vista && !this.ocupado);
    if (!x) return false;
    x.vista = true;
    const nombre = (Amigos.uno(x.de) || {}).nombre || '';
    if (x.yano) {
      d.libros = d.libros.filter(y => y !== x);
      await Amigos.guardar();
      await Dialogo.preguntar(T('Ese libro ya no está'), T('{nombre} ya no tiene «{titulo}» en su biblioteca.', { nombre: esc(nombre), titulo: esc(x.titulo) }), [{ texto: T('Listo'), valor: true }]);
      return true;
    }
    await Amigos.guardar();
    Sonido.tocar('tic', 0.6);
    const ya = LIBROS.some(l => l.id === x.libro);
    const que = await Dialogo.preguntar(T('{nombre} te mandó un libro', { nombre }),
      `<b>${esc(x.titulo)}</b><br>${this.megas(x.tamano)}${ya ? `<br><small>${T('Ya tienes uno con ese nombre. Si lo recibes, te quedan los dos.')}</small>` : ''}`,
      [{ texto: T('No, gracias'), clase: 'gris', valor: 'no' }, { texto: T('Recibir'), valor: 'si' }]);
    if (que === 'si') await this.recibir(x.lid); else if (que === 'no') await this.noQuiero(x.lid);
    return true;
  },
  /* A quien lo mandó no se le avisa. */
  async noQuiero(lid) {
    const x = Amigos.d.libros.find(y => y.lid === lid);
    if (!x) return;
    Amigos.d.libros = Amigos.d.libros.filter(y => y !== x);
    await Amigos.guardar();
    Amigos.pedir({ a: 'recibido', envio: x.envio });
    Amigos.pintar();
  },

  /* ---------- recibir ---------- */
  async recibir(lid) {
    const d = Amigos.d, x = d.libros.find(y => y.lid === lid), a = x && Amigos.uno(x.de);
    if (!a) return;
    if (this.ocupado) { avisar(T('Espera a que termine el libro anterior.')); return; }
    this.ocupado = true;
    const t = this.ventana(T('Recibiendo el libro…'), x.titulo);
    let mal = '';
    try {
      const k = await Cifrado.llaveDeLibro(x.clave), atado = x.lid + '|' + x.partes, trozos = [];
      await this.enViajes(x.partes, t, async (i, c) => {
        const r = await this.insistir({ a: 'bajar', envio: x.envio, i, c }, t);
        if (!Array.isArray(r.trozos) || r.trozos.length !== c) throw new Error('vencido');
        for (let j = 0; j < c; j++) {
          try { trozos[i + j] = await Cifrado.abrirPieza(k, String(r.trozos[j]), i + j, atado); } catch (e) { throw new Error('roto'); }
        }
      });
      if (t.alto) throw new Error('cancelado');
      if (trozos.reduce((n, b) => n + b.length, 0) !== x.tamano) throw new Error('roto');
      this.quitarVentana();
      await this.entregar(trozos, x.archivo);
    } catch (e) { mal = e.message || 'error'; console.warn('recibir', mal); }
    this.ocupado = false;
    this.quitarVentana();
    if (!mal || mal === 'roto') d.libros = d.libros.filter(y => y.lid !== lid);
    if (!mal) {
      Amigos.mandar(a, { t: 'tengo', lid });
      Amigos.pedir({ a: 'recibido', envio: x.envio });
    } else if (mal === 'vencido') { // pasaron más de 6 horas: la app de quien lo mandó lo vuelve a mandar cuando la abra
      const r = await Amigos.mandar(a, { t: 'quiero', lid });
      x.pedido = !!r.bien;
      avisar(r.bien ? T('Pasó mucho tiempo y ya no está en camino. Se lo pedí otra vez a {nombre}: te llegará cuando abra su app.', { nombre: a.nombre }) : this.problema('red'), 6500);
    } else if (mal === 'roto') avisar(T('El libro llegó dañado y no lo guardé. Pídele a {nombre} que lo mande otra vez.', { nombre: a.nombre }), 5500);
    else if (mal !== 'cancelado' && mal !== 'importar') avisar(this.problema(mal, a.nombre), 5000); // si no se pudo guardar, ya lo dijo alImportar
    await Amigos.guardar();
    Amigos.pintar();
  },
  /* Lo pone en la librera por el mismo camino que cualquier PDF. Nunca reemplaza uno que ya esté. */
  async entregar(trozos, archivo) {
    const nombre = archivo.replace(/[\\/:*?"<>|]/g, ' ').replace(/(\.pdf)?$/i, '.pdf'), fin = new Promise(s => { this.alTerminar = s; });
    if (WEB) Android.recibirLibro(new File(trozos, nombre, { type: 'application/pdf' }));
    else {
      for (let i = 0; i < trozos.length; i++) if (!Android.recibirTrozo(i === 0, Cifrado.aTexto(trozos[i]))) throw new Error('espacio');
      Android.recibirListo(nombre);
    }
    if ((await fin).estado === 'error') throw new Error('importar');
  },
  importado(info) { if (info.estado !== 'copiando' && this.alTerminar) { const f = this.alTerminar; this.alTerminar = null; f(info); } },

  /* ---------- en la pantalla de Amigos ---------- */
  tarjetas() {
    return Amigos.d.libros.map(x => `<div class="amigo-pide"><div class="amigo"><span class="amigo-cara">📖</span><div class="amigo-texto"><b>${esc(x.titulo)}</b><small>${x.pedido ? '⏳ ' + T('Se lo pedí otra vez a {nombre}', { nombre: esc((Amigos.uno(x.de) || {}).nombre || '') }) : esc(this.detalle(x))}</small></div></div>
      <div class="botones"><button class="btn-grande gris" data-libro-no="${x.lid}">${T(x.pedido ? 'Quitar' : 'No, gracias')}</button>${x.pedido ? '' : `<button class="btn-grande" data-libro-si="${x.lid}">${T('Recibir')}</button>`}</div></div>`).join('');
  },
  conectar(c) {
    $$('[data-libro-si]', c).forEach(b => { b.onclick = () => this.recibir(b.dataset.libroSi); });
    $$('[data-libro-no]', c).forEach(b => { b.onclick = () => this.noQuiero(b.dataset.libroNo); });
  },
  /* Desde un amigo: ¿qué libro? */
  elegirLibro(a, c) {
    const libros = [...LIBROS].sort((x, y) => tituloDe(x).localeCompare(tituloDe(y)));
    c.innerHTML = `<h3>${T('¿Qué libro le mandas a {nombre}?', { nombre: esc(a.nombre) })}</h3>
      ${libros.length ? '' : `<p>${T('Todavía no tienes libros.')}</p>`}
      ${libros.map(l => `<button class="amigo-puerta" data-manda="${esc(l.id)}"><div class="amigo"><img class="envio-portada" alt=""><div class="amigo-texto"><b>${esc(tituloDe(l))}</b><small>${T('{n} páginas', { n: l.paginas })}</small></div><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></div></button>`).join('')}
      <p class="amigo-nota">${T('Se manda una copia: tú te quedas con el tuyo. Tus marcas no van.')}</p>`;
    $$('.envio-portada', c).forEach((img, i) => Puente.poner(img, Puente.portada(libros[i])));
    $$('[data-manda]', c).forEach(b => { b.onclick = () => this.mandar(a, LIBROS.find(l => l.id === b.dataset.manda)); });
  },
};
