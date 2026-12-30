/* ---------------------------------------------------------
   AMIGOS: dos personas que ya tienen la app se conectan con la ID de una de ellas.
   1. Ana comparte su ID (o el enlace, que lleva a amigo.html). 2. Beto la escribe y a Ana le cae la solicitud.
   3. Ana acepta y los dos quedan conectados. Mientras no acepte, no se pueden mandar nada.
   Los nombres y los mensajes viajan cerrados de aparato a aparato (cifrado.js); EducaT-e solo guarda el sobre
   cerrado hasta que el otro lo recoge (google/Permisos.gs).
   La lista de amigos y las llaves viven en este aparato, en la base 'amigos'. Solo los adultos entran aquí.
   --------------------------------------------------------- */
const PAGINA_AMIGO = 'https://contacto319.github.io/mi-biblioteca/amigo.html', ENLACE_AMIGO = PAGINA_AMIGO + '#';
const AMIGOS_MAXIMOS = 50;
const Amigos = {
  yo: null, d: null, base: null, viendo: null, eligiendo: false, reloj: null, recogiendo: null, ultima: 0, sinRed: false,

  /* ---------- lo guardado en este aparato ---------- */
  abrirBase() {
    return this.base || (this.base = new Promise((si, no) => {
      const p = indexedDB.open('amigos', 1);
      p.onupgradeneeded = () => p.result.createObjectStore('cosas');
      p.onsuccess = () => { p.result.onclose = () => { this.base = null; }; si(p.result); }; // a veces iOS la cierra: se abre otra vez
      p.onerror = () => { this.base = null; no(p.error); };
    }));
  },
  async guardado(clave) {
    const b = await this.abrirBase();
    return new Promise((si, no) => { const p = b.transaction('cosas').objectStore('cosas').get(clave); p.onsuccess = () => si(p.result); p.onerror = () => no(p.error); });
  },
  async poner(clave, valor) {
    const b = await this.abrirBase();
    return new Promise((si, no) => { const t = b.transaction('cosas', 'readwrite'); t.objectStore('cosas').put(valor, clave); t.oncomplete = () => si(); t.onerror = t.onabort = () => no(t.error); });
  },
  guardar() { return this.poner('datos', this.d); },
  async leer() {
    if (this.d) return;
    this.yo = await this.guardado('yo') || null;
    this.d = { lista: [], enviadas: [], recibidas: [], bloqueados: [], vistos: {}, hecho: [], ultimo: 0, publicada: false, libros: [], mandados: [], entregados: [], ...(this.yo && await this.guardado('datos')) };
    Envios.limpiar();
  },
  /* La primera vez crea las llaves y la ID; después solo comprueba que el servidor la conozca. */
  async preparar() {
    await this.leer();
    if (!this.yo) {
      const yo = await Cifrado.crear();
      await this.poner('yo', yo);
      this.yo = yo;
    }
    if (this.d.publicada) return;
    const r = await this.pedir({ a: 'llave', amigo: this.yo.id, llave: this.yo.llave });
    if (!r.bien) throw new Error(r.error || 'llave');
    this.d.publicada = true;
    await this.guardar();
  },
  async pedir(que) {
    let r = null;
    try { r = await Permiso.preguntar(que); } catch (e) { /* sin internet */ }
    this.sinRed = !r;
    return r || { error: 'red' };
  },
  /* Se borró la cuenta: las llaves y los amigos también. */
  async olvidar() {
    clearInterval(this.reloj);
    try { await this.poner('yo', null); await this.poner('datos', null); } catch (e) { /* nada */ }
    this.yo = this.d = null;
    Envios.limpiar();
    localStorage.removeItem('invito');
    this.cerrar();
  },

  /* ---------- arranque ---------- */
  iniciar() {
    $('[data-cerrar-amigos]').onclick = () => this.atras();
    if (!Cifrado.hay()) return;
    window.alInvitar = id => this.llegoInvitacion(id);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.mirar(20); });
    setInterval(() => { if (!document.hidden) this.mirar(Envios.enCamino(15) ? 7 : 180); }, 8000);
    setTimeout(() => this.mirar(0), 1500);
  },
  /* Mira si llegó algo, solo si ya usa Amigos: al abrir la app, al volver a ella y cada 3 minutos. Con la lista abierta o con un libro viniendo en partes, más seguido. */
  async mirar(segundos) {
    if (!Permiso.aprobado()) return;
    try {
      await this.leer();
      if (this.yo && Date.now() - this.ultima >= segundos * 1000) await this.recoger();
      this.avisito();
      this.preguntar().then(() => Envios.pendientes()).catch(e => console.warn('amigos', e));
    } catch (e) { console.warn('amigos', e); }
  },
  nombreMio: () => (Registro.datos() || {}).nombre || Ajustes.nombre || T('Alguien'),
  limpio: t => String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || T('Sin nombre'),
  uno(id) { return this.d && this.d.lista.find(a => a.id === id); },
  numero() { return this.d.ultimo = Math.max(this.d.ultimo + 1, Date.now()); }, // siempre sube: un mensaje viejo repetido no sirve

  /* ---------- mandar ---------- */
  async mandar(amigo, datos) {
    const sobre = await Cifrado.cerrarMensaje(this.yo, amigo.llave, { ...datos, n: this.numero() });
    await this.guardar();
    return this.pedir({ a: 'mandar', amigo: amigo.id, sobre });
  },
  /* Devuelve '' si salió bien o el texto del problema. */
  async solicitar(texto) {
    const id = Cifrado.buscarId(texto);
    if (!id) return T('Esa ID no está completa. Son 12 letras y números, por ejemplo {e}.', { e: '7K4P-2XQ9-M3TF' });
    try { await this.preparar(); } catch (e) { return this.problema(e); }
    if (id === this.yo.id) return T('Esa es tu propia ID. Escribe la de la otra persona.');
    if (this.uno(id)) return T('{nombre} ya está en tu lista.', { nombre: this.uno(id).nombre });
    if (this.d.lista.length >= AMIGOS_MAXIMOS) return T('Ya tienes {n} amigos, el máximo.', { n: AMIGOS_MAXIMOS });
    const pidio = this.d.recibidas.find(x => x.id === id);
    if (pidio) { await this.aceptar(id); return ''; } // los dos se buscaron a la vez
    const r = await this.pedir({ a: 'buscar', amigo: id });
    if (!r.llave) return this.problema(r);
    try {
      if (await Cifrado.idDe(r.llave) !== id) throw new Error('falsa'); // la llave que llegó no es la de esa ID
      const s = Cifrado.aTexto(crypto.getRandomValues(new Uint8Array(12)));
      const sobre = await Cifrado.cerrarSolicitud(this.yo, r.llave, { nombre: this.nombreMio(), s, n: this.numero() });
      const m = await this.pedir({ a: 'mandar', amigo: id, sobre });
      if (!m.bien) return this.problema(m);
      this.d.bloqueados = this.d.bloqueados.filter(x => x !== id);
      this.d.enviadas = [...this.d.enviadas.filter(x => x.id !== id), { id, llave: r.llave, s, fecha: Date.now() }];
      await this.guardar();
      return '';
    } catch (e) { return this.problema(e); }
  },
  problema(e) {
    const que = e.error || e.message;
    console.warn('amigos', que);
    return T(que === 'red' ? 'No pude conectarme. Revisa el internet e inténtalo otra vez.'
      : que === 'noexiste' ? 'No encontré a nadie con esa ID. Revísala con la otra persona.'
      : que === 'falsa' ? 'Por seguridad no la agregué: la llave que llegó no es de esa ID.'
      : que === 'lleno' ? 'Esa persona tiene muchas solicitudes sin ver. Inténtalo más tarde.'
      : 'No se pudo por ahora. Inténtalo más tarde.');
  },

  /* ---------- responder ---------- */
  async aceptar(id) {
    const x = this.d.recibidas.find(y => y.id === id);
    if (!x) return;
    const r = await this.mandar(x, { t: 'acepto', s: x.s, nombre: this.nombreMio() });
    if (!r.bien) { avisar(this.problema(r), 4500); return; }
    this.d.recibidas = this.d.recibidas.filter(y => y !== x);
    this.agregar(x, x.nombre);
    await this.guardar();
    Sonido.tocar('abrir', 0.6);
    avisar(T('Listo: tú y {nombre} ya están conectados.', { nombre: x.nombre }), 3800);
    this.pintar();
  },
  agregar(x, nombre) {
    this.d.enviadas = this.d.enviadas.filter(y => y.id !== x.id);
    if (!this.uno(x.id)) this.d.lista.push({ id: x.id, llave: x.llave, nombre: this.limpio(nombre), desde: Date.now(), comprobado: false });
  },
  /* A la otra persona no se le avisa. Si vuelve a pedirlo, le sale de nuevo, menos si se bloqueó. */
  async rechazar(id, bloquear) {
    this.d.recibidas = this.d.recibidas.filter(x => x.id !== id);
    if (bloquear) this.d.bloqueados = [...new Set([...this.d.bloqueados, id])];
    await this.guardar();
    this.pintar();
  },
  async quitar(id, bloquear) {
    const a = this.uno(id);
    if (!a) return;
    this.mandar(a, { t: 'quitar' }); // si no hay internet, el otro se entera cuando intente mandarle algo
    this.d.lista = this.d.lista.filter(x => x !== a);
    Envios.soltar(id);
    if (bloquear) this.d.bloqueados = [...new Set([...this.d.bloqueados, id])];
    await this.guardar();
    this.viendo = null;
    this.pintar();
  },

  /* ---------- recoger lo que llegó ---------- */
  recoger() {
    return this.recogiendo || (this.recogiendo = (async () => {
      this.ultima = Date.now();
      const r = await this.pedir({ a: 'recoger', quitar: this.d.hecho });
      if (!r.sobres) return;
      const antes = JSON.stringify(this.d);
      const hecho = this.d.hecho; // lo de la vez pasada ya se borró en el servidor
      this.d.hecho = [];
      for (const x of r.sobres) {
        if (!hecho.includes(x.i)) {
          try { await this.llego(String(x.s)); } catch (e) { console.warn('sobre que no abre', e && e.message); } // roto o falso: se tira
        }
        this.d.hecho.push(x.i);
      }
      if (JSON.stringify(this.d) !== antes) { await this.guardar(); if (this.abierto() && !this.escribiendo()) this.pintar(); }
    })().finally(() => { this.recogiendo = null; }));
  },
  async llego(sobre) {
    if (sobre.startsWith('S1.')) {
      const x = await Cifrado.abrirSolicitud(this.yo, sobre);
      if (this.d.bloqueados.includes(x.id) || x.id === this.yo.id || !this.nuevo(x.id, x.datos.n)) return;
      const pide = { id: x.id, llave: x.llave, nombre: this.limpio(x.datos.nombre), s: String(x.datos.s).slice(0, 40), fecha: Date.now() };
      // Ya éramos amigos (el otro me quitó y volvió) o yo también le pedí a él: no hace falta preguntar.
      if (this.uno(x.id) || this.d.enviadas.some(y => y.id === x.id)) {
        this.agregar(pide, pide.nombre);
        await this.mandar(pide, { t: 'acepto', s: pide.s, nombre: this.nombreMio() });
        return;
      }
      this.d.recibidas = [...this.d.recibidas.filter(y => y.id !== x.id), pide].slice(-20);
      return;
    }
    for (const a of [...this.d.lista, ...this.d.enviadas]) {
      let m;
      try { m = await Cifrado.abrirMensaje(this.yo, a.llave, sobre); } catch (e) { continue; } // no es de esta persona
      if (!this.nuevo(a.id, m.n)) return;
      if (m.t === 'acepto') {
        const envie = this.d.enviadas.find(x => x.id === a.id && x.s === m.s);
        if (!envie) return; // no responde a nada que yo haya pedido
        this.agregar(envie, m.nombre);
        if (this.abierto()) avisar(T('Listo: tú y {nombre} ya están conectados.', { nombre: this.limpio(m.nombre) }), 3800);
        else this.d.aceptaron = [...(this.d.aceptaron || []), a.id]; // se le cuenta al entrar
      } else if (m.t === 'quitar') {
        this.d.lista = this.d.lista.filter(x => x.id !== a.id);
        Envios.soltar(a.id);
      } else if (this.uno(a.id)) Envios.llego(a, m); // libros: solo de quien ya es amigo
      return;
    }
    throw new Error('de nadie');
  },
  nuevo(id, n) {
    if (typeof n !== 'number' || !(n > (this.d.vistos[id] || 0)) || n > Date.now() + 2 * 864e5) return false; // un sobre viejo repetido
    this.d.vistos[id] = n;
    return true;
  },

  /* El puntito rojo del botón de Ajustes. */
  porResponder() { return this.d ? this.d.recibidas.length + this.d.libros.filter(x => !x.pedido && !x.si).length : 0; },
  avisito() { $('#btnAjustes').classList.toggle('con-aviso', this.porResponder() > 0); },

  /* ---------- las ventanas de aviso: salen en la librera, a un adulto ---------- */
  libre() { return !!this.d && !Dialogo.abierto && !Lector.l && Perfiles.esAdulto() && !Perfiles.abierta() && !Registro.abierto() && !Terminos.abierto() && !Permiso.abierto() && !this.abierto(); },
  async preguntar() {
    if (!this.libre()) return;
    const nuevo = (this.d.aceptaron || []).map(id => this.uno(id)).find(Boolean);
    if (nuevo) {
      this.d.aceptaron = this.d.aceptaron.filter(id => id !== nuevo.id);
      await this.guardar();
      Sonido.tocar('abrir', 0.6);
      await Dialogo.preguntar(T('{nombre} aceptó tu solicitud', { nombre: nuevo.nombre }), T('Ya están conectados. Lo encuentras en Ajustes, en Amigos.'), [{ texto: T('Listo'), valor: true }]);
      return this.preguntar();
    }
    const x = this.d.recibidas.find(y => !y.vista);
    if (!x) { if (await Envios.preguntar()) this.preguntar(); return; }
    x.vista = true;
    await this.guardar();
    Sonido.tocar('tic', 0.6);
    const que = await Dialogo.preguntar(T('{nombre} quiere agregarte', { nombre: x.nombre }),
      T('Si aceptas, se podrán pasar libros. Acepta solo si conoces a esta persona.') + `<br><small>ID ${Cifrado.bonita(x.id)}</small>`,
      [{ texto: T('Rechazar'), clase: 'gris', valor: 'no' }, { texto: T('Aceptar'), valor: 'si' }]);
    if (que === 'si') await this.aceptar(x.id); else if (que === 'no') await this.rechazar(x.id);
  },

  /* ---------- INVITAR A UN AMIGO: abre WhatsApp con el mensaje ya escrito y ahí se elige a quién ----------
     Un solo enlace: la página reconoce el teléfono y ofrece la descarga para Android o para iPhone y iPad. */
  async invitar() {
    if (this.invitando || !await Perfiles.permiso()) return;
    this.invitando = true;
    try {
      const lista = () => !!(this.d && this.d.publicada);
      if (Cifrado.hay()) {
        await this.leer().catch(e => console.warn('amigos', e));
        if (!lista()) { // la primera vez hay que crear la ID, y eso tarda: después se pide un toque más, que el iPhone exige para salir a otra app
          avisar(T('Preparando tu invitación…'), 6000);
          await this.preparar().catch(e => console.warn('amigos', e)); // sin internet va el enlace solo, sin la ID
          $('#aviso').classList.remove('visible');
          if (!await Dialogo.preguntar(T('Tu invitación está lista'), T('Se abrirá WhatsApp para que elijas a quién mandársela.'),
            [{ texto: T('Cancelar'), clase: 'gris', valor: false }, { texto: T('Abrir WhatsApp'), valor: true }])) return;
        }
      }
      const id = lista() ? Cifrado.bonita(this.yo.id) : '';
      const texto = '📚 ' + T('Te invito a Mi Biblioteca, para leer libros como si fueran de papel y pasárnoslos.') + '\n\n' + T('Descárgala aquí, para Android, iPhone o iPad:') + '\n' + PAGINA_AMIGO + '?nueva' + (id && '#' + id) +
        (id && '\n\n' + T('Cuando la tengas, agrégame con mi ID:') + ' ' + id);
      if (NATIVO) Android.mandarWhatsApp(texto); else this.copiar(texto);
    } finally { this.invitando = false; }
  },

  /* ---------- el enlace para quien ya tiene la app ---------- */
  compartirId() {
    const id = Cifrado.bonita(this.yo.id);
    const texto = T('Agrégame en Mi Biblioteca para pasarnos libros.') + '\n\n' + T('Toca aquí:') + ' ' + ENLACE_AMIGO + id + '\n\n' + T('O escribe mi ID en la app:') + ' ' + id;
    if (NATIVO) Android.compartirTexto(texto); else this.copiar(texto);
  },
  async copiar(texto) {
    let bien = true;
    try { await navigator.clipboard.writeText(texto); } catch (e) { // Android no siempre deja: se copia a la antigua
      const t = document.createElement('textarea');
      t.value = texto;
      t.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(t);
      t.select();
      bien = document.execCommand('copy');
      t.remove();
    }
    avisar(T(bien ? 'ID copiada.' : 'No la pude copiar. Escríbela a mano.'));
  },
  /* Se tocó el enlace de alguien. Si todavía no tiene permiso, la ID queda guardada para cuando lo tenga. */
  async llegoInvitacion(texto) {
    const id = Cifrado.buscarId(texto);
    if (!id) return;
    localStorage.setItem('invito', id);
    if (this.abierto()) this.pintar(); else if (!this.invitado() && Permiso.aprobado() && Perfiles.actual && !Terminos.abierto()) this.abrir(); // si está un niño, pide la clave
  },
  /* Llegó con el enlace de alguien: se abre Amigos con la ID puesta en cuanto haya un adulto en la librera. */
  invitado() {
    if (!localStorage.getItem('invito') || !Cifrado.hay() || !Permiso.aprobado() || !Perfiles.esAdulto() || Perfiles.abierta() || Terminos.abierto() || Dialogo.abierto || this.abierto()) return false;
    this.abrir();
    return true;
  },

  /* ---------- la pantalla ---------- */
  abierto() { return !$('#amigos').classList.contains('oculto'); },
  escribiendo() { const i = $('#amigoId'); return !!i && (document.activeElement === i || !!i.value); },
  async abrir() {
    if (!Cifrado.hay()) { avisar(T('Este aparato no puede usar Amigos: su sistema es muy antiguo.'), 4500); return; }
    if (!await Perfiles.permiso()) return;
    this.viendo = null;
    this.eligiendo = false;
    $('#amigos').classList.remove('oculto');
    $('#amigosLista').innerHTML = `<p>${T('Preparando tu ID…')}</p>`;
    let mal = '';
    try { await this.preparar(); } catch (e) { mal = this.problema(e); }
    this.pintar(mal);
    clearInterval(this.reloj);
    const hasta = Date.now() + 10 * 6e4;
    const ver = () => { if (this.abierto() && !document.hidden && Date.now() < hasta && this.d && this.d.publicada) this.recoger().then(() => Envios.pendientes()).catch(e => console.warn('amigos', e)); };
    this.reloj = setInterval(ver, 8000);
    ver();
  },
  cerrar(callado) { clearInterval(this.reloj); $('#amigos').classList.add('oculto'); $('#amigosLista').innerHTML = ''; if (this.d && !callado) this.preguntar(); },
  atras() {
    if (this.eligiendo) { this.eligiendo = false; this.pintar(); } else if (this.viendo) { this.viendo = null; this.pintar(); } else this.cerrar();
  },

  pintar(mal) {
    this.avisito();
    if (!this.abierto()) return;
    const c = $('#amigosLista');
    if (this.viendo && this.uno(this.viendo)) {
      const a = this.uno(this.viendo);
      if (this.eligiendo) Envios.elegirLibro(a, c); else this.pintarUno(a);
      return;
    }
    if (!this.yo || !this.d.publicada) {
      c.innerHTML = `<p>${mal || T('Preparando tu ID…')}</p><button class="btn-grande" data-otra>${T('Intentar otra vez')}</button>`;
      $('[data-otra]', c).onclick = () => this.abrir();
      return;
    }
    const { lista, recibidas, enviadas } = this.d, invito = localStorage.getItem('invito');
    const persona = (x, detalle, cola) => `<div class="amigo"><span class="amigo-cara">${esc([...(x.nombre || '?')][0].toUpperCase())}</span><div class="amigo-texto"><b>${esc(x.nombre || Cifrado.bonita(x.id))}</b><small>${detalle}</small></div>${cola}</div>`;
    c.innerHTML = `
      ${recibidas.map(x => `<div class="amigo-pide">${persona(x, T('Quiere agregarte') + ' · ' + Cifrado.bonita(x.id), '')}
        <div class="botones"><button class="btn-grande gris" data-no="${x.id}">${T('Rechazar')}</button><button class="btn-grande" data-si="${x.id}">${T('Aceptar')}</button></div></div>`).join('')}
      ${Envios.tarjetas()}
      <div class="atajos">${Ajustes.atajo('amigoInvitar', '💌', 'Invitar a un amigo', T('Mándale la app por WhatsApp'), 'ancho')}</div>
      <div class="amigo-id"><small>${T('Tu ID')}</small><b>${Cifrado.bonita(this.yo.id)}</b>
        <button class="btn-grande" data-compartir>${T('📤 Compartir mi ID')}</button>
        <button class="registro-enlace" data-copiar>${T('Copiarla')}</button></div>
      <form id="amigoForma" novalidate><label for="amigoId">${T('¿Te pasaron una ID?')}</label>
        <div class="amigo-fila"><input id="amigoId" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="400" placeholder="7K4P-2XQ9-M3TF" value="${invito ? Cifrado.bonita(invito) : ''}">
        <button type="submit" class="btn-grande">${T('Agregar')}</button></div>
        <p id="amigoError" role="alert"></p></form>
      <h3>${T('Mis amigos')}</h3>
      ${lista.length || enviadas.length ? '' : `<p>${T('Todavía no hay nadie. Invita a un amigo o escribe la ID de otra persona.')}</p>`}
      ${lista.map(x => `<button class="amigo-puerta" data-ver="${x.id}">${persona(x, x.comprobado ? '✅ ' + T('Seguridad comprobada') : T('Conectados'), '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg>')}</button>`).join('')}
      ${enviadas.map(x => persona(x, '⏳ ' + T('Esperando a que acepte'), `<button class="registro-enlace" data-anular="${x.id}">${T('Quitar')}</button>`)).join('')}
      <p class="amigo-nota">🔒 ${T('Lo que se manden va cifrado de extremo a extremo: solo lo pueden abrir los dos aparatos. EducaT-e no lo puede leer.')}</p>`;
    const cada = (dato, hacer) => $$(`[data-${dato}]`, c).forEach(b => { b.onclick = () => hacer(b.dataset[dato], b); });
    Envios.conectar(c);
    cada('si', (id, b) => { b.disabled = true; this.aceptar(id).finally(() => { b.disabled = false; }); });
    cada('no', id => this.preguntarRechazo(id));
    cada('ver', id => { this.viendo = id; this.pintar(); });
    cada('anular', async id => { this.d.enviadas = this.d.enviadas.filter(x => x.id !== id); await this.guardar(); this.pintar(); });
    $('#amigoInvitar', c).onclick = () => this.invitar();
    cada('compartir', () => this.compartirId());
    cada('copiar', () => this.copiar(Cifrado.bonita(this.yo.id)));
    const f = $('#amigoForma'), i = $('#amigoId');
    i.oninput = () => { $('#amigoError').textContent = ''; localStorage.removeItem('invito'); };
    f.onsubmit = async e => {
      e.preventDefault();
      const b = $('button', f);
      if (b.disabled) return;
      i.blur();
      b.disabled = true;
      $('#amigoError').textContent = T('Buscando…');
      const error = await this.solicitar(i.value);
      b.disabled = false;
      if (error) { $('#amigoError').textContent = error; return; }
      localStorage.removeItem('invito');
      i.value = '';
      this.pintar();
      if (this.d.enviadas.length) avisar(T('Solicitud enviada. Cuando la acepte, quedarán conectados.'), 4200);
    };
  },
  async preguntarRechazo(id) {
    const x = this.d.recibidas.find(y => y.id === id);
    if (!x) return;
    const que = await Dialogo.preguntar(T('¿Rechazar a {nombre}?', { nombre: x.nombre }), T('No se le avisa. Si la bloqueas, tampoco podrá volver a pedirlo.'),
      [{ texto: T('Cancelar'), clase: 'gris', valor: null }, { texto: T('Rechazar y bloquear'), clase: 'rojo', valor: 'bloquear' }, { texto: T('Rechazar'), valor: 'no' }]);
    if (que) await this.rechazar(id, que === 'bloquear');
  },
  async pintarUno(a) {
    const c = $('#amigosLista'), numero = await Cifrado.seguridad(this.yo.llave, a.llave);
    c.innerHTML = `<div class="amigo-id"><span class="amigo-cara grande">${esc([...a.nombre][0].toUpperCase())}</span><h3>${esc(a.nombre)}</h3><small>ID ${Cifrado.bonita(a.id)}</small>
        ${Envios.disponible() ? `<button class="btn-grande" data-libro>${T('📖 Mandarle un libro')}</button>` : ''}</div>
      <h3>${T('Número de seguridad')}</h3><p class="amigo-numero">${numero}</p>
      <p>${T('Si quieres estar del todo seguro, llama a {nombre} y comparen este número. Si en los dos aparatos es igual, nadie más está en medio.', { nombre: esc(a.nombre) })}</p>
      <button class="btn-grande${a.comprobado ? ' gris' : ''}" data-comprobar>${T(a.comprobado ? '✅ Ya lo comparamos' : 'Es igual en los dos')}</button>
      <button class="registro-enlace rojo" data-quitar>${T('Quitar a {nombre} de mis amigos', { nombre: esc(a.nombre) })}</button>`;
    const l = $('[data-libro]', c);
    if (l) l.onclick = () => { this.eligiendo = true; this.pintar(); };
    $('[data-comprobar]', c).onclick = async () => { a.comprobado = !a.comprobado; await this.guardar(); this.pintar(); };
    $('[data-quitar]', c).onclick = async () => {
      const que = await Dialogo.preguntar(T('¿Quitar a {nombre}?', { nombre: a.nombre }), T('Ya no se podrán pasar libros. Para volver a conectarse habrá que mandar otra solicitud.'),
        [{ texto: T('Cancelar'), clase: 'gris', valor: null }, { texto: T('Quitar y bloquear'), clase: 'rojo', valor: 'bloquear' }, { texto: T('Quitar'), valor: 'si' }]);
      if (que) this.quitar(a.id, que === 'bloquear');
    };
  },
};
