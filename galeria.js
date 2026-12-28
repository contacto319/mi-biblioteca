/* ---------------------------------------------------------
   GALERÍA DE CUENTOS GRATIS
   Los cuentos y su lista (catalogo.json) están en internet y los arma herramientas/galeria.py:
   se pueden agregar más sin sacar otra versión de la app. Al tocar «Agregar», el libro se guarda
   en el aparato como cualquier otro y después ya no necesita internet.
   --------------------------------------------------------- */
const Galeria = {
  base: WEB ? new URL('galeria/', document.baseURI).href : 'https://contacto319.github.io/mi-biblioteca/galeria/',
  libros: null, filtro: 'todos', pidiendo: null, pidio: null,
  NIVELES: { 1: 'Muy fácil', 2: 'Fácil', 3: 'Más texto' },
  GRUPOS: { en: 'En inglés', es: 'En español' },

  iniciar() {
    $('[data-cerrar-galeria]').onclick = () => this.cerrar();
    $('#galeriaFiltros').onclick = e => {
      const b = e.target.closest('[data-filtro]');
      if (!b) return;
      this.filtro = b.dataset.filtro;
      this.pintar();
      $('#galeriaLista').scrollTop = 0;
    };
    $('#galeriaLista').onclick = e => {
      const b = e.target.closest('[data-cuento]');
      if (e.target.closest('[data-reintentar]')) this.cargar();
      else if (b) this.tocar(this.libros.find(x => x.id === b.dataset.cuento));
    };
  },
  abierta() { return !$('#galeria').classList.contains('oculto'); },
  abrir() {
    if (Dialogo.abierto) return;
    $('#galeria').classList.remove('oculto');
    Sonido.tocar('tic', 0.5);
    if (this.libros) this.pintar(); else this.cargar();
  },
  cerrar() { $('#galeria').classList.add('oculto'); },

  cargar() {
    if (this.pidiendo) return;
    this.mensaje(T('Buscando los cuentos…'));
    const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), 15000);
    this.pidiendo = fetch(this.base + 'catalogo.json?t=' + Date.now(), { signal: corte.signal, cache: 'no-store' })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(j => {
        const nombre = /^[a-z0-9-]+\.(pdf|jpg)$/;
        this.libros = j.libros.filter(x => nombre.test(x.pdf) && nombre.test(x.portada) && this.GRUPOS[x.idioma]);
        this.pintar();
      })
      .catch(e => {
        console.warn('galería', e);
        this.mensaje(T('Para ver los cuentos hace falta internet. Revisa la conexión e inténtalo otra vez.'), true);
      })
      .finally(() => { clearTimeout(reloj); this.pidiendo = null; });
  },
  mensaje(texto, reintentar) {
    $('#galeriaFiltros').classList.add('oculto');
    $('#galeriaLista').innerHTML = `<p class="galeria-mensaje">${texto}${reintentar ? `<button class="btn-grande" data-reintentar>${T('Intentar otra vez')}</button>` : ''}</p>`;
  },

  enBiblioteca: x => LIBROS.find(l => l.id === x.id),
  pintar() {
    if (!this.libros) return;
    const f = $('#galeriaFiltros'), lista = $('#galeriaLista'), arriba = lista.scrollTop;
    f.classList.remove('oculto');
    $$('[data-filtro]', f).forEach(b => {
      b.classList.toggle('elegido', b.dataset.filtro === this.filtro);
      b.setAttribute('aria-pressed', b.dataset.filtro === this.filtro);
    });
    lista.innerHTML = Object.keys(this.GRUPOS).filter(g => this.filtro === 'todos' || this.filtro === g).map(g => {
      const suyos = this.libros.filter(x => x.idioma === g).sort((a, b) => a.nivel - b.nivel);
      return suyos.length ? `<h3>${T(this.GRUPOS[g])}</h3><div class="galeria-rejilla">${suyos.map(x => this.tarjeta(x)).join('')}</div>` : '';
    }).join('') + `<p class="galeria-creditos">${T('Estos cuentos son de sus autores, que los comparten gratis con la licencia CC BY 4.0. Vienen de <b>Book Dash</b> (bookdash.org) y <b>African Storybook</b> (africanstorybook.org). Los créditos están en la última hoja de cada libro.')}</p>`;
    lista.scrollTop = arriba;
  },
  tarjeta(x) {
    const ya = this.enBiblioteca(x);
    return `<article class="cuento" lang="${x.idioma}">
      <button class="cuento-tapa" data-cuento="${esc(x.id)}" tabindex="-1" aria-hidden="true"><img loading="lazy" alt="" src="${esc(this.base + x.portada)}"></button>
      <b>${esc(x.titulo)}</b>
      <p lang="${IDIOMA}">${esc((x.resumen && (x.resumen[IDIOMA] || x.resumen.es)) || '')}</p>
      <small lang="${IDIOMA}">${T(this.NIVELES[x.nivel] || '')} · ${T('{n} páginas', { n: +x.paginas || 0 })}</small>
      <button class="btn-grande${ya ? ' gris' : ''}" lang="${IDIOMA}" data-cuento="${esc(x.id)}" aria-label="${esc(T(ya ? 'Leer' : 'Agregar') + ': ' + x.titulo)}">${T(ya ? '📖 Leer' : '＋ Agregar')}</button>
    </article>`;
  },

  tocar(x) {
    if (!x) return;
    const ya = this.enBiblioteca(x);
    if (!ya) { this.pidio = x.id; Puente.agregarDeInternet(this.base + x.pdf); return; }
    this.cerrar();
    const el = Biblioteca.elemento(ya.id);
    if (el) { el.scrollIntoView({ block: 'center' }); abrirLibro(ya, el); }
  },
};
