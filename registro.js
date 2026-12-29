/* ---------------------------------------------------------
   REGISTRO: la primera vez que se abre la app se pide una cuenta de Google o un correo, y el nombre.
   Con el nombre se pinta el letrero («La biblioteca de Ana») y con los dos se pide permiso para usar la app (permiso.js).
   La casilla es aparte: solo si la persona la marca, entra en la lista de novedades de EducaT-e (Registros.java).
   En 'registro', envio es: 'no' (no aceptó), 'pendiente' (falta mandarlo) o 'enviado'.
   --------------------------------------------------------- */
const Registro = {
  paso: null,        // null (cerrado) | 'elegir' | 'nombre'
  via: null,         // 'google' | 'correo'
  correo: '',
  cancelable: false, // true cuando se abre desde Ajustes para cambiar los datos

  datos() { try { return JSON.parse(localStorage.getItem('registro')) || null; } catch (e) { return null; } },
  abierto() { return this.paso !== null; },

  iniciar() {
    window.alCuenta = r => this.alCuenta(r);
    window.alEnviarRegistro = bien => this.alEnviar(bien);
    setTimeout(() => this.enviar(), 4000); // por si la vez pasada no había internet
    if (!this.datos() || !Permiso.pedido()) this.abrir(false);
  },
  abrir(cancelable) {
    this.cancelable = cancelable;
    $('#registro').classList.remove('oculto');
    this.elegir();
  },
  cerrar() {
    this.paso = null;
    $('#registro').classList.add('oculto');
    $('#registroTarjeta').innerHTML = '';
  },
  /* Botón «atrás» del teléfono. Devuelve false si debe salir de la app. */
  atras() {
    if (this.paso === 'nombre') { this.elegir(); return true; }
    if (this.cancelable) { this.cancelar(); return true; }
    return false;
  },

  cancelar() { this.cerrar(); if (!Permiso.aprobado()) Permiso.mostrar(); },

  /* ---------- paso 1: cómo registrarse ---------- */
  elegir() {
    this.paso = 'elegir';
    $('#registro').classList.remove('escribiendo');
    const c = $('#registroTarjeta');
    c.innerHTML = `<div class="registro-dibujo">📚</div>
      <h2>${T('¡Te damos la bienvenida!')}</h2>
      <p>${T('Regístrate para pedir permiso de usar la app. La biblioteca llevará tu nombre.')}</p>
      ${WEB ? '' : `<button class="btn-registro" data-via="google"><span>👤</span>${T('Usar mi cuenta de Google')}</button>`}
      <button class="btn-registro" data-via="correo"><span>✉️</span>${T('Escribir mi correo')}</button>
      ${this.cancelable ? `<button class="registro-enlace" data-cancelar>${T('Cancelar')}</button>` : ''}
      <small>🔒 ${T('Para darte permiso se envían a EducaT-e tu nombre, tu correo y el tipo de aparato. Tus libros no se envían, salvo los que tú le mandes a un amigo, y esos van cerrados: nadie más los puede abrir. Si eres menor de edad, que lo haga tu mamá o tu papá.')} <button class="enlace-chico" data-privacidad>${T('Leer la política de privacidad')}</button></small>`;
    $('[data-privacidad]', c).onclick = () => Privacidad.abrir();
    $$('[data-via]', c).forEach(b => { b.onclick = () => this.usar(b.dataset.via); });
    const x = $('[data-cancelar]', c);
    if (x) x.onclick = () => this.cancelar();
  },
  usar(via) {
    const d = this.datos();
    this.via = via;
    this.correo = (d && d.correo) || '';
    if (via !== 'google') { this.pedirNombre(); return; }
    if (NATIVO && Android.elegirCuenta) Android.elegirCuenta();
    else avisar(T('Las cuentas de Google solo se pueden elegir en el teléfono.'));
  },
  /* Lo llama Android con la cuenta que se tocó en la lista del teléfono. */
  alCuenta(r) {
    if (this.paso !== 'elegir') return;
    if (r && r.correo) { this.via = 'google'; this.correo = r.correo; this.pedirNombre(); return; }
    if (r && r.error) avisar(T('No pude abrir tus cuentas de Google. Puedes escribir tu correo.'), 3600);
  },

  /* ---------- paso 2: el nombre ---------- */
  nombreDelCorreo(correo) {
    const parte = (correo.split('@')[0] || '').replace(/\d+/g, ' ').split(/[\s._+-]+/).find(x => x.length > 1) || '';
    if (/^(contacto|info|ventas|admin|correo|mail|hola|soporte|contact|sales|hello)$/i.test(parte)) return '';
    return parte.charAt(0).toUpperCase() + parte.slice(1, 20).toLowerCase();
  },
  pedirNombre() {
    this.paso = 'nombre';
    const c = $('#registroTarjeta');
    const acepto = Terminos.aceptados();
    const nombre = Ajustes.nombre || (this.via === 'google' ? this.nombreDelCorreo(this.correo) : '');
    c.innerHTML = `<div class="registro-letrero"><b id="registroVista"></b></div>
      <h2>${T('¿Cómo te llamas?')}</h2>
      ${this.via === 'google' ? `<p class="registro-cuenta">✓ ${esc(this.correo)}</p>` : ''}
      <form id="registroForma" novalidate>
        ${this.via === 'correo' ? `<label for="registroCorreo">${T('Tu correo')}</label>
          <input id="registroCorreo" type="email" inputmode="email" autocomplete="email" autocapitalize="off" maxlength="80" placeholder="${T('nombre@correo.com')}" value="${esc(this.correo)}" aria-describedby="registroCorreoAviso"><div id="registroCorreoAviso" role="status"></div>` : ''}
        <label for="registroNombre">${T('Tu nombre')}</label>
        <input id="registroNombre" type="text" autocomplete="given-name" autocapitalize="words" maxlength="20" value="${esc(nombre)}">
        ${acepto ? '' : `<label class="registro-permiso"><input id="registroTerminos" type="checkbox"><span>${T('Soy mayor de edad y acepto los términos y condiciones.')}
          <i><button type="button" class="enlace-chico" data-terminos>${T('Leer los términos (opcional)')}</button></i></span></label>`}
        <label class="registro-permiso"><input id="registroPermiso" type="checkbox"${this.acepto() ? ' checked' : ''}>
          <span>${T('Acepto que <b>EducaT-e</b> guarde mi nombre y mi correo para avisarme de libros y novedades.')}
          <i>${T('Es opcional: el permiso para usar la app no depende de esto.')}</i></span></label>
        <p id="registroError" role="alert"></p>
        <button type="submit" class="btn-grande">${T(Permiso.aprobado() ? 'Guardar' : 'Pedir permiso para entrar')}</button>
        <button type="button" class="registro-enlace" data-volver>${T('Volver')}</button>
      </form>`;
    const campo = $('#registroNombre', c), correo = $('#registroCorreo', c);
    const vista = () => { $('#registroVista', c).textContent = Ajustes.letrero(campo.value.trim()); };
    campo.oninput = vista;
    vista();
    // Se queda arriba hasta cambiar de paso: si se moviera al tocar un botón, el toque se perdería.
    $$('input:not([type=checkbox])', c).forEach(i => i.addEventListener('focus', () => $('#registro').classList.add('escribiendo')));
    $('#registroForma', c).addEventListener('input', () => { $('#registroError').textContent = ''; });
    $('[data-volver]', c).onclick = () => this.elegir();
    if (!acepto) $('[data-terminos]', c).onclick = e => { e.preventDefault(); Terminos.abrir(); };
    if (correo) this.vigilar(correo);
    $('#registroForma', c).onsubmit = async e => {
      e.preventDefault();
      if (this.revisando) return;
      if (correo) {
        this.revisando = true;
        const r = await this.revisarCorreo(correo);
        this.revisando = false;
        if (this.paso !== 'nombre' || !correo.isConnected) return; // se fue de esta pantalla mientras se revisaba
        if (r.bien === false) { this.falta(correo, 'Corrige el correo para seguir.'); return; }
        this.correo = correo.value.trim();
      }
      if (!campo.value.trim()) { this.falta(campo, 'Escribe tu nombre para ponerlo en el letrero.'); return; }
      if (!acepto) {
        if (!$('#registroTerminos', c).checked) { this.falta($('#registroTerminos', c), 'Para seguir, acepta los términos y condiciones.'); return; }
        Terminos.aceptar();
      }
      const permiso = $('#registroPermiso', c);
      this.guardar(campo.value, !!permiso && permiso.checked);
    };
  },
  /* El correo se pone rojo o verde solo, un momento después de dejar de escribir. */
  vigilar(correo) {
    let reloj;
    const limpiar = () => { correo.classList.remove('mal', 'bien'); $('#registroCorreoAviso').innerHTML = ''; };
    correo.addEventListener('input', () => {
      clearTimeout(reloj);
      limpiar();
      if (/@[^\s@]+\.[^\s@]{2,}/.test(correo.value)) reloj = setTimeout(() => this.revisarCorreo(correo), 700);
    });
    correo.addEventListener('blur', () => { clearTimeout(reloj); if (correo.value.trim()) this.revisarCorreo(correo); });
    if (correo.value) this.revisarCorreo(correo);
  },
  async revisarCorreo(correo) {
    const texto = correo.value, r = await Correo.revisar(texto), caja = $('#registroCorreoAviso');
    if (!caja || correo.value !== texto) return r; // siguió escribiendo
    correo.classList.toggle('mal', r.bien === false);
    correo.classList.toggle('bien', r.bien === true && !r.dudoso);
    correo.setAttribute('aria-invalid', r.bien === false);
    caja.className = r.bien === false ? 'mal' : r.dudoso ? '' : 'bien';
    const html = (r.texto ? (r.bien === false ? '✗ ' : '✓ ') + esc(r.texto) : '') +
      (r.cambio ? ` <button type="button" class="enlace-chico">${T('¿Quisiste escribir {correo}?', { correo: esc(r.cambio) })}</button>` : '');
    if (caja.dataset.html === html && caja.innerHTML) return r; // si se volviera a pintar al tocar la sugerencia, el toque se perdería
    caja.innerHTML = html;
    caja.dataset.html = html;
    const b = $('button', caja);
    if (b) b.onclick = () => { correo.value = r.cambio; $('#registroError').textContent = ''; this.revisarCorreo(correo); };
    return r;
  },
  revisando: false,
  falta(campo, texto) {
    $('#registroError').textContent = T(texto);
    campo.focus();
  },
  acepto() { const d = this.datos(); return !!d && (d.envio === 'enviado' || d.envio === 'pendiente'); },
  guardar(nombre, acepta) {
    if (document.activeElement) document.activeElement.blur(); // esconde el teclado
    Ajustes.guardarNombre(nombre);
    const antes = this.datos() || {}, correo = this.correo;
    // Si ya se mandó esto mismo, no se repite en la lista.
    const igual = antes.envio === 'enviado' && antes.correo === correo && antes.nombre === Ajustes.nombre;
    localStorage.setItem('registro', JSON.stringify({
      via: this.via, nombre: Ajustes.nombre, correo, fecha: new Date().toISOString().slice(0, 10),
      envio: !acepta ? 'no' : igual ? 'enviado' : 'pendiente',
    }));
    this.cerrar();
    this.enviar();
    if (Permiso.aprobado()) avisar(T('¡Hola, {nombre}! Esta es tu biblioteca.', { nombre: Ajustes.nombre }), 3200);
    Permiso.pedir();
  },

  /* ---------- la lista de EducaT-e (solo con permiso) ---------- */
  enviando: false,
  enviar() {
    const d = this.datos();
    if (this.enviando || !d || d.envio !== 'pendiente' || !NATIVO || !Android.enviarRegistro) return;
    this.enviando = true;
    this.mandado = d.nombre + '|' + d.correo;
    Android.enviarRegistro(d.nombre, d.correo);
  },
  alEnviar(bien) {
    this.enviando = false;
    const d = this.datos();
    if (!d || d.envio !== 'pendiente') return;
    if (d.nombre + '|' + d.correo !== this.mandado) { this.enviar(); return; } // cambió los datos mientras se mandaban
    if (!bien) return; // se vuelve a intentar al abrir la app
    d.envio = 'enviado';
    localStorage.setItem('registro', JSON.stringify(d));
  },
};
