/* ---------------------------------------------------------
   TÉRMINOS Y CONDICIONES (terminos.html, los mismos que están en internet)
   Se aceptan con una casilla al registrarse; quien ya usaba la app ve una ventanita con la misma casilla la siguiente vez que la abre.
   Leerlos es opcional: el texto completo solo sale si se toca el enlace.
   Si cambian de verdad, se cambia la fecha de TERMINOS y a todos se les vuelve a preguntar.
   En 'terminos' queda { v: '2026-12-29', fecha }, y la app lo cuenta al programa de permisos para que quede anotado.
   --------------------------------------------------------- */
const TERMINOS = '2026-12-29';
const Terminos = {
  datos() { try { return JSON.parse(localStorage.getItem('terminos')) || {}; } catch (e) { return {}; } },
  aceptados() { return this.datos().v === TERMINOS; },
  aceptar() { if (!this.aceptados()) localStorage.setItem('terminos', JSON.stringify({ v: TERMINOS, fecha: new Date().toISOString() })); },

  iniciar() {
    $('[data-cerrar-terminos]').onclick = () => this.atras();
    $('#terminosLeer').onclick = () => this.leer();
    enlacesDelTexto($('#terminosTexto'));
    $('#terminosAcepto').onchange = () => { $('#terminosSeguir').disabled = !$('#terminosAcepto').checked; };
    $('#terminosSeguir').onclick = () => {
      if (!$('#terminosAcepto').checked) return;
      this.aceptar();
      this.cerrar();
      if (Permiso.pedido()) Permiso.revisar();
      Tipos.preguntarPendiente();
      Amigos.invitado();
    };
    if (!this.aceptados() && !Registro.abierto()) this.abrir(true);
  },
  abierto() { return !$('#terminos').classList.contains('oculto'); },
  /* true cuando no se puede cerrar sin aceptar. */
  obliga() { return $('#terminos').classList.contains('obliga'); },
  /* Del texto se vuelve a la casilla. Devuelve false si ya no hay a dónde volver. */
  atras() {
    const s = $('#terminos').classList;
    if (!this.obliga()) { this.cerrar(); return true; }
    if (!s.contains('leyendo')) return false;
    s.remove('leyendo');
    return true;
  },
  async leer() {
    if (await ponerTexto('terminos.html', $('#terminosTexto'))) $('#terminos').classList.add('leyendo');
  },
  async abrir(obliga) {
    $('#terminos').classList.toggle('obliga', !!obliga);
    $('#terminosAcepto').checked = false;
    $('#terminosSeguir').disabled = true;
    $('#terminos').classList.remove('oculto', 'leyendo');
    if (!obliga && !await ponerTexto('terminos.html', $('#terminosTexto'))) this.cerrar();
  },
  cerrar() { $('#terminos').classList.add('oculto'); },
};
