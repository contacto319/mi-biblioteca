/* ---------------------------------------------------------
   PERFILES: varias personas en el mismo aparato.
   - 'yo' es el principal (quien se registró). Los demás están en lista: { id, nombre, cara, edad }; sin edad, es de adulto.
   - Un perfil de niños solo ve los libros a los que un adulto les puso edad (libreras.js), y no puede agregar, quitar,
     compartir ni entrar a Ajustes. Para pasar a un perfil de adulto se pide una clave de 4 números.
   - Cada quien tiene su página, sus marcadores y sus marcas: crudo.perfiles[id] (las del principal están en el propio crudo).
   - Los nombres y las edades se guardan solo en este aparato ('perfiles'). No se mandan a EducaT-e.
   La clave es para que un niño no cambie de perfil: no es una caja fuerte.
   --------------------------------------------------------- */
const CARAS = ['🦊', '🐼', '🦁', '🐸', '🦄', '🐙', '🐰', '🐯', '🚀', '🌻', '⭐', '📚'];
const EDAD_MINIMA = 2, EDAD_MAXIMA = 17;
const INTENTOS = 5;
const MINUTOS_FUERA = 15; // si la app estuvo guardada este rato, vuelve a preguntar quién va a leer
const Perfiles = {
  lista: [], clave: null, cara: '📚', actual: 'yo', editando: false, salio: 0,

  guardar() { localStorage.setItem('perfiles', JSON.stringify({ lista: this.lista, clave: this.clave, cara: this.cara })); },
  iniciar() {
    try {
      const d = JSON.parse(localStorage.getItem('perfiles')) || {};
      this.lista = Array.isArray(d.lista) ? d.lista.filter(p => p && p.id && p.nombre) : [];
      this.clave = d.clave || null;
      this.cara = d.cara || '📚';
    } catch (e) { /* no hay perfiles */ }
    $('#btnPerfil').onclick = () => this.abrir();
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden) { this.salio = Date.now(); return; }
      if (!this.salio || Date.now() - this.salio < MINUTOS_FUERA * 6e4 || !this.hayNinos() || !this.esAdulto()) return;
      await this.soltar();
    });
    if (this.lista.length) { this.actual = null; this.abrir(); }
    this.aplicar();
  },
  uno(id = this.actual) {
    if (id === 'yo') return { id: 'yo', nombre: Ajustes.nombre || T('Adulto'), cara: this.cara };
    return this.lista.find(p => p.id === id) || null;
  },
  esNino: p => !!p && typeof p.edad === 'number',
  hayNinos() { return this.lista.some(this.esNino); },
  esAdulto() { const p = this.uno(); return !!p && !this.esNino(p); },
  puedeVer(l) {
    const p = this.uno();
    if (!p) return false; // todavía no ha dicho quién va a leer
    return !this.esNino(p) || (typeof l.crudo.edad === 'number' && l.crudo.edad <= p.edad);
  },
  /* Lo que este perfil lleva en un libro. */
  parte(crudo) {
    let e = crudo;
    if (this.actual && this.actual !== 'yo') {
      if (!crudo.perfiles) crudo.perfiles = {};
      e = crudo.perfiles[this.actual] = crudo.perfiles[this.actual] || {};
    }
    if (!e.ultimaPagina) e.ultimaPagina = 1;
    if (!Array.isArray(e.marcadores)) e.marcadores = [];
    if (e.nuevo === undefined) e.nuevo = true;
    return e;
  },
  /* Pone la app como le toca al perfil de ahora. */
  aplicar() {
    const p = this.uno();
    document.body.classList.toggle('perfil-nino', !this.esAdulto());
    $('#btnPerfil').textContent = p ? p.cara : '👤';
    for (const l of LIBROS) l.estado = this.parte(l.crudo);
    Ajustes.ponerNombre();
  },
  poner(id) {
    this.actual = id;
    this.aplicar();
    this.cerrar();
    Biblioteca.tipo = 'todos';
    Biblioteca.pintar();
    Sonido.tocar('abrir', 0.6);
    Tipos.preguntarPendiente();
    if (!Amigos.invitado()) Amigos.mirar(180);
  },
  /* Vuelve a preguntar quién va a leer. */
  async soltar() {
    if (Lector.l) await cerrarLibro(true);
    Dialogo.cerrar(); Amigos.cerrar(true); Ordenar.cerrar(); Galeria.cerrar(); Ajustes.cerrar();
    this.actual = null;
    this.aplicar();
    Biblioteca.pintar();
    this.abrir();
  },
  async elegir(id) {
    if (id === this.actual) { this.cerrar(); return; }
    if (!this.esNino(this.uno(id)) && !await this.permiso()) return;
    this.poner(id);
  },

  /* ---------- la pantalla «¿Quién va a leer?» ---------- */
  abierta() { return !$('#perfiles').classList.contains('oculto'); },
  abrir() { this.editando = false; this.pintar(); $('#perfiles').classList.remove('oculto'); },
  cerrar() { $('#perfiles').classList.add('oculto'); },
  /* Botón «atrás». Devuelve false si debe salir de la app. */
  atras() {
    if ($('#perfilForma')) { this.pintar(); return true; }
    if (this.editando) { this.editando = false; this.pintar(); return true; }
    if (!this.actual) return false;
    this.cerrar();
    return true;
  },
  pintar() {
    const todos = [this.uno('yo'), ...this.lista], c = $('#perfilesTarjeta'), candado = this.hayNinos() && !this.esAdulto();
    c.innerHTML = `<h2>${T(this.editando ? '¿Cuál quieres cambiar?' : this.lista.length ? '¿Quién va a leer?' : 'Perfiles')}</h2>
      ${this.lista.length ? '' : `<p>${T('Crea un perfil para cada persona. En los perfiles para niños solo salen los libros que tú elijas para su edad.')}</p>`}
      <div class="perfiles-rejilla">${todos.map(p => `<button data-perfil="${esc(p.id)}"${p.id === this.actual ? ' aria-current="true"' : ''}><span>${esc(p.cara)}</span><b>${esc(p.nombre)}</b>
        <small>${this.editando ? '✏️ ' + T('Cambiar') : this.esNino(p) ? T('{n} años', { n: p.edad }) : (candado ? '🔒 ' : '') + (p.nombre === T('Adulto') ? '&nbsp;' : T('Adulto'))}</small></button>`).join('')}
        ${this.editando ? '' : `<button data-nuevo><span>＋</span><b>${T('Agregar')}</b><small>${T('Perfil nuevo')}</small></button>`}</div>
      ${this.editando ? `<button class="btn-grande" data-listo>${T('Listo')}</button>` : `<button class="registro-enlace" data-editar>${T('Cambiar o quitar perfiles')}</button>`}
      ${!this.editando && this.actual ? `<button class="registro-enlace" data-cerrar-perfiles>${T('Volver a la biblioteca')}</button>` : ''}`;
    $$('[data-perfil]', c).forEach(b => { b.onclick = () => { if (this.editando) this.forma(b.dataset.perfil); else this.elegir(b.dataset.perfil); }; });
    const boton = (s, f) => { const b = $(s, c); if (b) b.onclick = f; };
    boton('[data-nuevo]', async () => { if (await this.permiso()) this.forma(null); });
    boton('[data-editar]', async () => { if (await this.permiso()) { this.editando = true; this.pintar(); } });
    boton('[data-listo]', () => { this.editando = false; this.pintar(); });
    boton('[data-cerrar-perfiles]', () => this.cerrar());
    $('#perfiles').scrollTop = 0;
  },
  /* Crear o cambiar un perfil. id: null si es nuevo. */
  forma(id) {
    const p = id ? this.uno(id) : { nombre: '', cara: CARAS.find(x => x !== this.cara && !this.lista.some(y => y.cara === x)) || '🦊' };
    let nino = id ? this.esNino(p) : true, cara = p.cara;
    const c = $('#perfilesTarjeta');
    c.innerHTML = `<h2>${T(id ? 'Cambiar el perfil' : 'Perfil nuevo')}</h2>
      <form id="perfilForma" novalidate>
        <label for="perfilNombre">${T('Nombre')}</label>
        <input id="perfilNombre" type="text" autocomplete="off" autocapitalize="words" maxlength="20" value="${esc(p.nombre)}">
        ${id === 'yo' ? '' : `<label>${T('¿Para quién es?')}</label>
        <div class="opciones"><button type="button" data-nino="si">🧒 ${T('Para niños')}</button><button type="button" data-nino="no">🧑 ${T('Para adultos')}</button></div>
        <div id="perfilEdadCaja"><label for="perfilEdad">${T('¿Cuántos años tiene?')}</label>
          <select id="perfilEdad"><option value="">${T('Elige la edad')}</option>${Array.from({ length: EDAD_MAXIMA - EDAD_MINIMA + 1 }, (x, i) => i + EDAD_MINIMA).map(n =>
            `<option value="${n}"${n === p.edad ? ' selected' : ''}>${T('{n} años', { n })}</option>`).join('')}</select>
          <small>${T('Solo se usa para mostrarle los libros que elijas para su edad. No sale de este aparato.')}</small></div>`}
        <label>${T('Dibujo')}</label><div class="caras">${CARAS.map(x => `<button type="button" data-cara="${x}" aria-pressed="${x === cara}">${x}</button>`).join('')}</div>
        <p id="perfilError" role="alert"></p>
        <button type="submit" class="btn-grande">${T('Guardar')}</button>
        ${id && id !== 'yo' ? `<button type="button" class="registro-enlace rojo" data-quitar>${T('Quitar este perfil')}</button>` : ''}
        <button type="button" class="registro-enlace" data-volver>${T('Volver')}</button>
      </form>`;
    const f = $('#perfilForma'), marcar = () => {
      $$('[data-nino]', f).forEach(b => b.classList.toggle('elegido', (b.dataset.nino === 'si') === nino));
      if ($('#perfilEdadCaja')) $('#perfilEdadCaja').classList.toggle('oculto', !nino);
    };
    marcar();
    $$('[data-nino]', f).forEach(b => { b.onclick = () => { nino = b.dataset.nino === 'si'; marcar(); }; });
    $$('[data-cara]', f).forEach(b => { b.onclick = () => { cara = b.dataset.cara; $$('[data-cara]', f).forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
    f.addEventListener('input', () => { $('#perfilError').textContent = ''; });
    $('[data-volver]', f).onclick = () => this.pintar();
    if ($('[data-quitar]', f)) $('[data-quitar]', f).onclick = () => this.quitar(id);
    f.onsubmit = async e => {
      e.preventDefault();
      const nombre = $('#perfilNombre').value.trim(), falta = t => { $('#perfilError').textContent = T(t); };
      if (!nombre) { falta('Escribe el nombre.'); $('#perfilNombre').focus(); return; }
      if (document.activeElement) document.activeElement.blur();
      if (id === 'yo') { this.cara = cara; Ajustes.guardarNombre(nombre); this.guardar(); this.aplicar(); this.pintar(); return; }
      const edad = nino ? +$('#perfilEdad').value : undefined;
      if (nino && !edad) { falta('Elige la edad.'); return; }
      if (nino && !this.clave && !await this.crearClave()) return;
      const nuevo = { id: id || 'p' + Date.now().toString(36), nombre, cara };
      if (nino) nuevo.edad = edad;
      if (id) this.lista = this.lista.map(x => (x.id === id ? nuevo : x)); else this.lista.push(nuevo);
      this.guardar();
      this.aplicar();
      Biblioteca.pintar();
      this.pintar();
      if (!id && nino) this.explicar(nuevo);
    };
  },
  async explicar(p) {
    const n = LIBROS.filter(l => typeof l.crudo.edad === 'number' && l.crudo.edad <= p.edad).length;
    const si = await Dialogo.preguntar(T('Perfil de {nombre} listo', { nombre: p.nombre }),
      T(!n ? 'Todavía no puede ver ningún libro. Elige tú cuáles puede leer y desde qué edad.' : n === 1 ? 'Por ahora puede ver 1 libro. Elige tú cuáles más puede leer.' : 'Por ahora puede ver {n} libros. Elige tú cuáles más puede leer.', { n }),
      [{ texto: T('Después'), clase: 'gris', valor: false }, { texto: T('Elegir los libros'), valor: true }]);
    if (!si) return;
    if (!this.actual) this.poner('yo'); // acaba de poner la clave o de crearla
    this.cerrar();
    Ordenar.abrir();
  },
  async quitar(id) {
    const p = this.uno(id);
    const si = await Dialogo.preguntar(T('¿Quitar el perfil de {nombre}?', { nombre: p.nombre }),
      T('Se borran su avance, sus marcadores y lo que marcó. Los libros se quedan.'),
      [{ texto: T('Cancelar'), clase: 'gris', valor: false }, { texto: T('Sí, quitar'), clase: 'rojo', valor: true }]);
    if (!si) return;
    this.lista = this.lista.filter(x => x.id !== id);
    for (const l of LIBROS) if (l.crudo.perfiles && l.crudo.perfiles[id]) { delete l.crudo.perfiles[id]; Puente.guardarEstado(l); }
    if (!this.hayNinos()) this.clave = null;
    this.guardar();
    if (this.actual === id) this.actual = 'yo'; // solo un adulto llega hasta aquí
    this.aplicar();
    Biblioteca.pintar();
    this.pintar();
  },
  /* Se borró la cuenta: los nombres y las edades también se borran de aquí. */
  olvidar() {
    for (const l of LIBROS) if (l.crudo.perfiles) { delete l.crudo.perfiles; Puente.guardarEstado(l); }
    this.lista = []; this.clave = null; this.cara = '📚'; this.actual = 'yo';
    localStorage.removeItem('perfiles');
    this.aplicar();
    this.cerrar();
    Biblioteca.pintar();
  },

  /* ---------- la clave de adultos ---------- */
  async sello(clave, sal) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sal + ':' + clave));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  },
  /* true si quien usa la app es un adulto: porque su perfil lo es, porque no hay niños o porque sabe la clave. */
  async permiso() { return this.esAdulto() || !this.hayNinos() || !this.clave || this.pedirClave(); },
  fallos() { try { return JSON.parse(localStorage.getItem('clavesMal')) || { n: 0, hasta: 0 }; } catch (e) { return { n: 0, hasta: 0 }; } },
  fallo() {
    const f = this.fallos();
    f.n++;
    if (f.n % INTENTOS === 0) f.hasta = Date.now() + Math.min(15, f.n / INTENTOS) * 6e4; // 1 minuto, 2, 3… hasta 15
    localStorage.setItem('clavesMal', JSON.stringify(f));
  },
  espera() {
    const s = Math.ceil((this.fallos().hasta - Date.now()) / 1000);
    return s > 0 && s <= 900 ? T('Demasiados intentos. Espera {n} segundos.', { n: s }) : '';
  },
  /* Una ventana para escribir algo; revisar(valor) devuelve '' si está bien o el texto del error. */
  escribir({ titulo, texto, clave, enlace, revisar }) {
    return new Promise(listo => {
      Dialogo.abrir(`<h3>${titulo}</h3><p>${texto}</p>
        <input id="dato" ${clave ? 'type="tel" inputmode="numeric" maxlength="4" class="clave"' : 'type="text" inputmode="email" autocapitalize="off" maxlength="80"'} autocomplete="off" aria-label="${esc(titulo)}">
        <p id="datoError" role="alert"></p>
        ${enlace ? `<button class="enlace-chico" data-enlace>${enlace.texto}</button>` : ''}
        <div class="botones"><button class="btn-grande gris" data-a="no">${T('Cancelar')}</button>${clave ? '' : `<button class="btn-grande" data-a="si">${T('Continuar')}</button>`}</div>`, d => {
        const i = $('#dato', d);
        const fin = v => { Dialogo.cerrar(); listo(v); };
        const probar = async () => {
          const mal = await revisar(i.value.trim());
          if (!mal) { fin(i.value.trim()); return; }
          i.value = '';
          $('#datoError', d).textContent = mal;
          i.focus();
        };
        i.oninput = () => {
          if (!clave) return;
          i.value = i.value.replace(/\D/g, '');
          if (i.value) $('#datoError', d).textContent = '';
          if (i.value.length === 4) probar();
        };
        i.onkeydown = e => { if (e.key === 'Enter' && !clave) probar(); };
        $('[data-a=no]', d).onclick = () => fin(null);
        if (!clave) $('[data-a=si]', d).onclick = probar;
        if (enlace) $('[data-enlace]', d).onclick = async () => { Dialogo.cerrar(); listo(await enlace.hacer()); };
        i.focus();
      });
    });
  },
  async pedirClave() {
    const v = await this.escribir({
      titulo: '🔒 ' + T('Clave de adultos'), texto: T('Escribe los 4 números.'), clave: true,
      enlace: { texto: T('Olvidé la clave'), hacer: () => this.recuperar() },
      revisar: async t => {
        if (this.espera()) return this.espera();
        if (await this.sello(t, this.clave.sal) === this.clave.sello) { localStorage.removeItem('clavesMal'); return ''; }
        this.fallo();
        return this.espera() || T('Esa no es la clave.');
      },
    });
    return !!v;
  },
  async crearClave() {
    const una = await this.escribir({ titulo: '🔒 ' + T('Crea una clave de adultos'), texto: T('Son 4 números. Se piden para pasar de un perfil de niños a uno de adultos.'), clave: true, revisar: () => '' });
    if (!una) return false;
    const otra = await this.escribir({ titulo: '🔒 ' + T('Escríbela otra vez'), texto: T('Para estar seguros de que la recuerdas.'), clave: true, revisar: t => (t === una ? '' : T('No es igual a la primera.')) });
    if (!otra) return false;
    const sal = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16)).join('');
    this.clave = { sal, sello: await this.sello(una, sal) };
    localStorage.removeItem('clavesMal');
    this.guardar();
    avisar(T('Clave guardada'));
    return true;
  },
  /* Sin la clave: hay que saber el correo con el que se registró la app. No se da ninguna pista. */
  async recuperar() {
    const reg = Registro.datos() || {};
    const v = await this.escribir({
      titulo: T('Olvidé la clave'), texto: T('Escribe el correo con el que se registró esta app.'),
      revisar: t => {
        if (this.espera()) return this.espera();
        if (reg.correo && t.toLowerCase() === reg.correo.toLowerCase()) { localStorage.removeItem('clavesMal'); return ''; }
        this.fallo();
        return this.espera() || T('Ese no es el correo del registro.');
      },
    });
    return !!v && this.crearClave();
  },
};
