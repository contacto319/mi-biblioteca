/* ---------------------------------------------------------
   LIBRERAS POR TIPO Y COMPARTIR
   Cada libro puede tener un tipo (crudo.tipo) y la edad desde la que lo pueden ver los perfiles de niños (crudo.edad).
   La primera librera tiene todos; al deslizar a los lados sale una por cada tipo que la persona use (Biblioteca.armar).
   Un tipo inventado por la persona se guarda con «+» delante: '+Cocina'.
   --------------------------------------------------------- */
const TIPOS = {
  infantil: ['🧸', 'Infantiles'], juvenil: ['🎒', 'Juveniles'], adulto: ['📕', 'Adultos'], novela: ['📖', 'Novelas'],
  estudio: ['📐', 'Estudio'], trabajo: ['💼', 'Trabajo'], fe: ['🕊️', 'Fe'],
};
const EDADES = [0, 6, 9, 12, 15];
const Tipos = {
  dibujo: t => (TIPOS[t] || ['🔖'])[0],
  nombre: t => (TIPOS[t] ? T(TIPOS[t][1]) : t.slice(1)),
  /* Los que tiene algún libro de la lista: primero los de siempre y luego los inventados, por orden alfabético. */
  usados(libros) {
    const u = new Set(libros.map(l => l.crudo.tipo).filter(Boolean));
    return [...Object.keys(TIPOS).filter(t => u.has(t)), ...[...u].filter(t => !TIPOS[t]).sort((a, b) => a.localeCompare(b))];
  },
  edad: e => (e === 0 ? T('Todas las edades') : typeof e === 'number' ? T('Desde {n} años', { n: e }) : T('No')),
  poner(l, tipo, edad) {
    if (tipo) l.crudo.tipo = tipo; else delete l.crudo.tipo;
    if (typeof edad === 'number') l.crudo.edad = edad; else delete l.crudo.edad;
    Puente.guardarEstado(l);
  },
  limpio: t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 18),
  /* Si escribe uno que ya existe («adultos»), se usa ese en vez de repetirlo. */
  deTexto(t) {
    t = this.limpio(t);
    if (!t) return null;
    const igual = [...Object.keys(TIPOS), ...this.usados(LIBROS)].find(x => this.nombre(x).toLowerCase() === t.toLowerCase());
    return igual || '+' + t;
  },

  /* Un libro nuevo: se pregunta el tipo en cuanto haya un adulto y nada tape la librera. */
  pendiente: null,
  preguntar(id) { this.pendiente = id; setTimeout(() => this.preguntarPendiente(), 900); }, // primero se ve llegar el libro
  preguntarPendiente() {
    if (!this.pendiente || !Perfiles.esAdulto() || Dialogo.abierto || Registro.abierto() || Permiso.abierto() || Terminos.abierto() || Perfiles.abierta() || Lector.l) return;
    const l = LIBROS.find(x => x.id === this.pendiente);
    this.pendiente = null;
    if (l && !l.crudo.tipo) this.elegir(l, true);
  },

  /* ---------- la ventana de un libro ---------- */
  elegir(l, recien) {
    let tipo = l.crudo.tipo || null, edad = l.crudo.edad, otro = false;
    const ninos = Perfiles.hayNinos();
    const pintar = d => {
      const lista = [...Object.keys(TIPOS), ...this.usados(LIBROS).filter(t => !TIPOS[t])];
      if (tipo && !lista.includes(tipo)) lista.push(tipo);
      d.innerHTML = `<h3>${T(recien ? '¿En qué librera lo pongo?' : 'Tipo de libro')}</h3><p class="libro-elegido">${esc(tituloDe(l))}</p>
        <div class="fichas">${lista.map(t => `<button data-tipo="${esc(t)}" aria-pressed="${t === tipo}">${this.dibujo(t)} ${esc(this.nombre(t))}</button>`).join('')}
          <button data-otro aria-pressed="${otro}">＋ ${T('Otro')}</button></div>
        ${otro ? `<input id="tipoNuevo" type="text" maxlength="18" placeholder="${T('Por ejemplo: Cocina')}" aria-label="${T('Nombre del tipo nuevo')}">` : ''}
        ${ninos ? `<h4>${T('¿Lo pueden ver los niños?')}</h4><div class="fichas">${[null, ...EDADES].map(e =>
          `<button data-edad="${e === null ? '' : e}" aria-pressed="${e === null ? typeof edad !== 'number' : e === edad}">${this.edad(e)}</button>`).join('')}</div>` : ''}
        <div class="botones"><button class="btn-grande gris" data-a="despues">${T(recien ? 'Después' : 'Cancelar')}</button><button class="btn-grande" data-a="guardar">${T('Guardar')}</button></div>`;
    };
    Dialogo.abrir('', d => {
      pintar(d);
      d.onclick = e => {
        const b = e.target.closest('button');
        if (!b || !d.contains(b)) return; // el toque era de la ventana anterior, que ya se cerró
        if (b.dataset.a === 'despues') { Dialogo.cerrar(); return; }
        if (b.dataset.a === 'guardar') {
          if (otro) tipo = this.deTexto($('#tipoNuevo', d).value) || tipo;
          this.poner(l, tipo, edad);
          Dialogo.cerrar();
          Biblioteca.pintar();
          if (tipo) avisar(T('Está en la librera «{t}». Desliza hacia un lado para verla.', { t: this.nombre(tipo) }), 3400);
          return;
        }
        const escrito = otro ? $('#tipoNuevo', d).value : '';
        if (b.dataset.tipo) { tipo = b.dataset.tipo === tipo ? null : b.dataset.tipo; otro = false; }
        else if ('otro' in b.dataset) { otro = !otro; if (otro) tipo = null; }
        else if ('edad' in b.dataset) edad = b.dataset.edad === '' ? undefined : +b.dataset.edad;
        pintar(d);
        if (otro) { const i = $('#tipoNuevo', d); i.value = escrito; if ('otro' in b.dataset) i.focus(); }
      };
    });
  },
};

/* ---------- ORDENAR MIS LIBROS: todos en una lista, con su tipo y su edad ---------- */
const Ordenar = {
  iniciar() {
    $('[data-cerrar-ordenar]').onclick = () => this.cerrar();
    $('#ordenarLista').addEventListener('change', e => {
      const l = LIBROS.find(x => x.id === e.target.dataset.libro);
      if (!l) return;
      if (e.target.dataset.que === 'edad') { Tipos.poner(l, l.crudo.tipo, e.target.value === '' ? undefined : +e.target.value); return; }
      if (e.target.value === '*') { this.nuevoTipo(l); return; }
      Tipos.poner(l, e.target.value, l.crudo.edad);
    });
  },
  abierto() { return !$('#ordenar').classList.contains('oculto'); },
  abrir() { this.pintar(); $('#ordenar').classList.remove('oculto'); $('#ordenarLista').scrollTop = 0; },
  cerrar() { $('#ordenar').classList.add('oculto'); Biblioteca.pintar(); },
  pintar() {
    const lista = $('#ordenarLista'), arriba = lista.scrollTop, ninos = Perfiles.hayNinos();
    const tipos = [...Object.keys(TIPOS), ...Tipos.usados(LIBROS).filter(t => !TIPOS[t])];
    lista.innerHTML = `<p>${T(ninos ? 'Elige el tipo de cada libro y desde qué edad lo pueden ver los niños. Los que digan «No» solo se ven en los perfiles adultos.'
      : 'Elige el tipo de cada libro. Con cada tipo se arma una librera al lado de la principal.')}</p>` +
      (LIBROS.map(l => `<div class="ordenar-libro"><img alt="" data-pag="${esc(Puente.portada(l))}"><div><b>${esc(tituloDe(l))}</b>
        <select data-que="tipo" data-libro="${esc(l.id)}" aria-label="${T('Tipo de libro')}"><option value="">${T('Sin clasificar')}</option>${tipos.map(t =>
          `<option value="${esc(t)}"${t === l.crudo.tipo ? ' selected' : ''}>${Tipos.dibujo(t)} ${esc(Tipos.nombre(t))}</option>`).join('')}<option value="*">＋ ${T('Otro')}…</option></select>
        ${ninos ? `<label>${T('Niños:')} <select data-que="edad" data-libro="${esc(l.id)}"><option value="">${T('No')}</option>${EDADES.map(e =>
          `<option value="${e}"${e === l.crudo.edad ? ' selected' : ''}>${Tipos.edad(e)}</option>`).join('')}</select></label>` : ''}</div></div>`).join('') || `<p>${T('Todavía no tienes libros.')}</p>`);
    Puente.ponerTodas(lista);
    lista.scrollTop = arriba;
  },
  nuevoTipo(l) {
    Dialogo.abrir(`<h3>${T('Tipo nuevo')}</h3><input id="tipoNuevo" type="text" maxlength="18" placeholder="${T('Por ejemplo: Cocina')}" aria-label="${T('Nombre del tipo nuevo')}">
      <div class="botones"><button class="btn-grande gris" data-a="no">${T('Cancelar')}</button><button class="btn-grande" data-a="si">${T('Guardar')}</button></div>`, d => {
      $('[data-a=no]', d).onclick = () => { Dialogo.cerrar(); this.pintar(); };
      $('[data-a=si]', d).onclick = () => { const t = Tipos.deTexto($('#tipoNuevo', d).value); if (t) Tipos.poner(l, t, l.crudo.edad); Dialogo.cerrar(); this.pintar(); };
      $('#tipoNuevo', d).focus();
    });
  },
};

/* ---------- COMPARTIR: manda el PDF por WhatsApp, correo, etc. con el menú del propio aparato. Las marcas no van. ---------- */
const Compartir = {
  disponible() { return NATIVO && !!Android.compartirLibro && (!WEB || Android.puedeCompartir()); },
  /* La primera vez recuerda qué se puede compartir. Lo usa también Envios. */
  async aceptaAviso() {
    if (!localStorage.getItem('avisoCompartir')) {
      const si = await Dialogo.preguntar(T('Antes de compartir'),
        T('Comparte solo libros tuyos, gratuitos o que tengas permiso de compartir. Compartir libros con derechos de autor puede ser ilegal, y quien lo envía es responsable.'),
        [{ texto: T('Cancelar'), clase: 'gris', valor: false }, { texto: T('Entendido'), valor: true }]);
      if (!si) return false;
      localStorage.setItem('avisoCompartir', 'si');
    }
    return true;
  },
  async libro(l) {
    if (!this.disponible()) { avisar(T('Este aparato no deja compartir archivos desde aquí.')); return; }
    if (!await this.aceptaAviso()) return;
    if (!WEB) { Android.compartirLibro(l.id, tituloDe(l)); return; }
    // El iPhone solo abre su menú justo después de un toque: primero se prepara el archivo y luego se toca «Enviar».
    Dialogo.abrir(`<h3>${T('Preparando el libro…')}</h3><p>${esc(tituloDe(l))}</p>`);
    let f;
    try { f = await Android.archivoPara(l.id, tituloDe(l)); } catch (e) { console.warn('compartir', e); }
    if (!Dialogo.abierto) return; // se cerró mientras se preparaba
    Dialogo.cerrar();
    if (!f) { avisar(T('No pude preparar el libro para enviarlo.')); return; }
    Dialogo.abrir(`<h3>${T('Listo para enviar')}</h3><p>${esc(tituloDe(l))}</p><div class="botones"><button class="btn-grande gris" data-a="no">${T('Cancelar')}</button><button class="btn-grande" data-a="si">📤 ${T('Enviar')}</button></div>`, d => {
      $('[data-a=no]', d).onclick = () => Dialogo.cerrar();
      $('[data-a=si]', d).onclick = () => { Dialogo.cerrar(); Android.compartirLibro(f).catch(e => { if (e.name !== 'AbortError') avisar(T('No pude abrir el menú para compartir.')); }); };
    });
  },
};
