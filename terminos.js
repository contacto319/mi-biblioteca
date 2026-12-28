/* ---------------------------------------------------------
   TÉRMINOS Y CONDICIONES (terminos.html, los mismos que están en internet)
   Se aceptan al registrarse; quien ya usaba la app los acepta la siguiente vez que la abre.
   Si cambian de verdad, se cambia la fecha de TERMINOS y a todos se les vuelve a preguntar.
   En 'terminos' queda { v: '2026-12-28', fecha }, y la app lo cuenta al programa de permisos para que quede anotado.
   --------------------------------------------------------- */
const TERMINOS = '2026-12-28';
const Terminos = {
  datos() { try { return JSON.parse(localStorage.getItem('terminos')) || {}; } catch (e) { return {}; } },
  aceptados() { return this.datos().v === TERMINOS; },
  aceptar() { if (!this.aceptados()) localStorage.setItem('terminos', JSON.stringify({ v: TERMINOS, fecha: new Date().toISOString() })); },

  iniciar() {
    $('[data-cerrar-terminos]').onclick = () => this.cerrar();
    enlacesDelTexto($('#terminosTexto'));
    $('#terminosAcepto').onchange = () => { $('#terminosSeguir').disabled = !$('#terminosAcepto').checked; };
    $('#terminosSeguir').onclick = () => {
      if (!$('#terminosAcepto').checked) return;
      this.aceptar();
      this.cerrar();
      if (Permiso.pedido()) Permiso.revisar();
      Tipos.preguntarPendiente();
    };
    if (!this.aceptados() && !Registro.abierto()) this.abrir(true);
  },
  abierto() { return !$('#terminos').classList.contains('oculto'); },
  /* true cuando no se puede cerrar sin aceptar. */
  obliga() { return $('#terminos').classList.contains('obliga'); },
  async abrir(obliga) {
    $('#terminos').classList.toggle('obliga', !!obliga);
    $('#terminosAcepto').checked = false;
    $('#terminosSeguir').disabled = true;
    $('#terminos').classList.remove('oculto');
    if (!await ponerTexto('terminos.html', $('#terminosTexto')) && !obliga) this.cerrar();
  },
  cerrar() { $('#terminos').classList.add('oculto'); },
};
