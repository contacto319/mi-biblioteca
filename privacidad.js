/* ---------------------------------------------------------
   PRIVACIDAD: la política (privacidad.html, la misma que está en internet) y borrar la cuenta.
   Borrar quita el registro en EducaT-e (google/Permisos.gs, función borrar_) y el de este aparato. Los libros no se tocan.
   --------------------------------------------------------- */
/* Pone en la caja el texto de una página (privacidad.html o terminos.html), en el idioma de la app. */
async function ponerTexto(archivo, caja) {
  try {
    const t = await (await fetch(archivo)).text();
    const m = new DOMParser().parseFromString(t, 'text/html').querySelector(`main[lang="${IDIOMA}"]`);
    m.querySelector('h1').remove(); // ya está en la cabecera
    m.querySelectorAll('a[href^="#"]').forEach(a => a.remove());
    caja.innerHTML = m.innerHTML;
    caja.scrollTop = 0;
    return true;
  } catch (e) { avisar(T('No pude abrirla. Inténtalo otra vez.')); return false; }
}
function enlacesDelTexto(caja) {
  caja.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a || !/^mailto:/.test(a.href)) { if (a) e.preventDefault(); return; }
    if (!WEB) e.preventDefault(); // en Android el correo se lee en el texto; la app no abre otras apps
  });
}
const Privacidad = {
  borrando: false,
  iniciar() {
    $('[data-cerrar-privacidad]').onclick = () => this.cerrar();
    enlacesDelTexto($('#privacidadTexto'));
  },
  abierta() { return !$('#privacidad').classList.contains('oculto'); },
  async abrir() {
    if (Dialogo.abierto) return;
    if (!await ponerTexto('privacidad.html', $('#privacidadTexto'))) return;
    $('#privacidad').classList.remove('oculto');
    $('#privacidadTexto').scrollTop = 0;
  },
  cerrar() { $('#privacidad').classList.add('oculto'); },

  async borrar() {
    if (this.borrando || Dialogo.abierto || !await Perfiles.permiso()) return;
    const ok = await Dialogo.preguntar(T('¿Borrar tu cuenta y tus datos?'),
      T('EducaT-e borrará tu nombre, tu correo y el permiso de este aparato. Para volver a usar la app tendrás que pedir permiso otra vez.<br><br>También se borran los demás perfiles, con su avance. Tus libros y tus marcas se quedan en este aparato.'),
      [{ texto: T('Cancelar'), clase: 'gris', valor: false }, { texto: T('Sí, borrar'), clase: 'rojo', valor: true }]);
    if (!ok) return;
    this.borrando = true;
    avisar(T('Borrando…'));
    let r = null;
    try { r = await Permiso.preguntar({ a: 'borrar' }); } catch (e) { /* sin internet */ }
    this.borrando = false;
    if (!r || r.estado !== 'borrado') { avisar(T('No pude borrar tus datos. Revisa el internet e inténtalo otra vez.'), 4500); return; }
    await Permiso.olvidar(!!r.queda);
    avisar(T('Listo: tu cuenta y tus datos se borraron.'), 4500);
  },
};
