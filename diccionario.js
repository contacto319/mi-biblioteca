/* ---------------------------------------------------------
   MODO DICCIONARIO: se toca una palabra (en español o en inglés), el teléfono la dice y sale una tarjeta con lo que significa.
   - Las palabras salen del texto del PDF (Audiolibro.texto); si la página es una foto, se puede escribir la palabra.
   - El diccionario está dentro de la app, en dic/ (un archivo por idioma y letra; se arma con herramientas/diccionario.py).
   - Funciona igual con la hoja ampliada: un toque busca, un dedo mueve la hoja y dos dedos la agrandan.
   --------------------------------------------------------- */
const TIPOS_PALABRA = {
  s: 'nombre de algo', v: 'acción (verbo)', a: 'cómo es algo', d: 'cómo, cuándo o dónde', n: 'nombre propio', i: 'expresión', p: 'palabra de enlace', m: 'número',
};
const FORMAS_PALABRA = {
  p: 'Es el plural de «{base}».', a: 'Es el pasado de «{base}».', g: 'Es de «{base}»: que lo está haciendo.', 3: 'Es de «{base}», con «he», «she» o «it».',
  c: 'Es más que «{base}».', u: 'Es lo más «{base}» de todos.', d: 'Es «{base}» en pequeño o con cariño.', m: 'De manera «{base}».', x: 'Muy, muy «{base}».', '': 'Viene de «{base}».',
};
const LETRAS = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu;
const sinTilde = t => t.normalize('NFD').replace(/[\u0300\u0301\u0308]/g, '').normalize('NFC');

const Diccionario = {
  activo: false, idioma: null, actual: null, ficha: 0,
  dedos: new Map(), pinza: false,
  archivos: new Map(),

  iniciar() {
    $('#btnDic').onclick = () => this.abrir();
    $('#dicListo').onclick = () => this.cerrar();
    $('#dicAnt').onclick = () => Marcar.pasar(-1);
    $('#dicSig').onclick = () => Marcar.pasar(1);
    $('#dicEscribir').onclick = () => this.escribir();
    const capa = $('#capaDic');
    capa.addEventListener('pointerdown', e => this.bajar(e));
    capa.addEventListener('pointermove', e => this.mover(e));
    capa.addEventListener('pointerup', e => this.soltar(e));
    capa.addEventListener('pointercancel', e => { this.dedos.delete(e.pointerId); if (Lupa.abierta) Lupa.soltar(e, true); if (!this.dedos.size) this.pinza = false; });
  },

  abrir() {
    const L = Lector;
    if (!L.l || !L.pf) return;
    if (Audiolibro.activo) Audiolibro.cerrar();
    if (!L.enFoco().some(k => L.tipo(k) === 'pagina')) L.irA(2);
    this.activo = true;
    $('#lector').classList.add('consultando');
    document.body.classList.add('consultando');
    L.mostrarBarras(false);
    this.actualizar();
    Lupa.aplicar(true);
    Sonido.tocar('tic', 0.6, 0.9);
    avisar(T('Toca una palabra para oírla y ver qué significa.'), 3200);
    if (Audiolibro.disponible()) Audiolibro.prepararVoz();
    this.adelantar();
    if (WEB && WEB.guardarDiccionario) WEB.guardarDiccionario();
  },
  cerrar() {
    if (!this.activo) return;
    this.activo = false;
    this.dedos.clear();
    this.pinza = false;
    this.cerrarTarjeta();
    $('#lector').classList.remove('consultando');
    document.body.classList.remove('consultando');
    Lupa.aplicar(true);
    if (Lector.l) Lector.mostrarBarras(true);
  },
  /* El botón «atrás»: primero cierra la tarjeta y después el modo. */
  atras() { if (this.actual) this.cerrarTarjeta(); else this.cerrar(); },
  actualizar() {
    const L = Lector, ps = L.enFoco().map(k => L.paginaDe(k)).filter(p => p && L.tipo(L.indiceDe(p)) === 'pagina');
    $('#dicPag').textContent = !ps.length ? T('Tapa') : ps.length === 1 ? T('Pág. {p}', { p: ps[0] }) : T('Págs. {a}-{b}', { a: ps[0], b: ps[1] });
  },
  alVoltear() {
    if (!this.activo) return;
    this.cerrarTarjeta();
    this.actualizar();
    this.adelantar();
  },
  /* Va leyendo las letras de las hojas que se ven, para que el primer toque responda al instante. */
  adelantar() { for (const k of Lector.enFoco()) { const p = Lector.paginaDe(k); if (p) Audiolibro.texto(p).catch(() => {}); } },

  /* ---------- los dedos ---------- */
  bajar(e) {
    try { $('#capaDic').setPointerCapture(e.pointerId); } catch (err) { /* puntero simulado */ }
    this.dedos.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: Date.now() });
    if (this.dedos.size === 2) {
      this.pinza = true;
      if (!Lupa.abierta) {
        const ds = [...this.dedos], x = (ds[0][1].x + ds[1][1].x) / 2, y = (ds[0][1].y + ds[1][1].y) / 2;
        this.cerrarTarjeta();
        Lupa.abrir(Lector.paginaEnX(x), { x, y, escala: 1.15 });
        for (const [id, d] of ds) Lupa.bajar({ pointerId: id, clientX: d.x, clientY: d.y });
        return;
      }
    }
    if (Lupa.abierta) Lupa.bajar(e);
  },
  mover(e) {
    const d = this.dedos.get(e.pointerId);
    if (!d) return;
    d.x = e.clientX; d.y = e.clientY;
    // Un temblor del dedo no mueve la hoja: así el toque cae en la palabra.
    if (Lupa.abierta && (this.pinza || d.lejos || Math.hypot(d.x - d.x0, d.y - d.y0) > 10)) { d.lejos = true; Lupa.arrastrar(e); }
  },
  soltar(e) {
    const d = this.dedos.get(e.pointerId);
    this.dedos.delete(e.pointerId);
    if (Lupa.abierta) Lupa.soltar(e, true);
    if (!d) return;
    if (this.pinza) { if (!this.dedos.size) this.pinza = false; return; }
    const dx = d.x - d.x0, dy = d.y - d.y0;
    if (Math.hypot(dx, dy) <= 10) { if (Date.now() - d.t < 900) this.tocar(d.x0, d.y0); return; }
    if (Math.abs(dx) > 50 && Math.abs(dy) < 70 && (!Lupa.abierta || Lupa.esc <= Lupa.minima * 1.05)) Marcar.pasar(dx < 0 ? 1 : -1);
  },

  /* ---------- qué palabra se tocó ---------- */
  async tocar(x, y) {
    const pg = Marcar.paginaEn(x, y), ficha = ++this.ficha;
    if (!pg) { this.cerrarTarjeta(); return; }
    let info = Audiolibro.textos.get(pg.pagina);
    if (!info) {
      const espera = setTimeout(() => avisar(T('Buscando las palabras de la página {p}…', { p: pg.pagina }), 6000), 350);
      try { info = await Audiolibro.texto(pg.pagina); } catch (err) { console.warn('diccionario', err); }
      clearTimeout(espera);
      if (ficha !== this.ficha || !this.activo) return;
      $('#aviso').classList.remove('visible');
      if (!info) { avisar(T('No pude leer esta página')); return; }
    }
    if (!info.piezas.length) {
      this.cerrarTarjeta();
      avisar(T('Esta página es un dibujo o una foto y no puedo leer sus letras. Toca 🔍 y escribe la palabra.'), 5200);
      return;
    }
    const alto = pg.ancho * Lector.l.alto / Lector.l.ancho;
    const w = this.palabraEn(info, (x - pg.left) / pg.ancho, (y - pg.top) / alto);
    if (!w) { this.cerrarTarjeta(); return; }
    this.resaltar(pg.pagina, info, w);
    const palabra = info.texto.slice(w.a, w.b).replace(/’/g, "'");
    await this.buscarYMostrar(palabra, this.idiomaDe(info.texto, w.a), { y, x, enMedio: this.enMedio(info.texto, w.a) }, ficha);
  },
  /* La palabra más cercana al dedo (posición de 0 a 1 en la hoja). */
  palabraEn(info, fx, fy) {
    const razon = Lector.l.alto / Lector.l.ancho;
    let mejor = null;
    LETRAS.lastIndex = 0;
    for (const pz of info.piezas) {
      const fuera = Math.max(pz.t - fy, fy - (pz.t + pz.h), 0) * razon;
      if (fuera > 0.02 || fx < pz.l - 0.04 || fx > pz.l + pz.w + 0.04) continue;
      for (const m of info.texto.slice(pz.a, pz.b).matchAll(LETRAS)) {
        const c = cajas([pz], pz.a + m.index, pz.a + m.index + m[0].length)[0];
        if (!c) continue;
        const lado = Math.max(c.l - fx, fx - (c.l + c.w), 0), dist = Math.hypot(lado, fuera);
        if (dist < 0.035 && (!mejor || dist < mejor.dist)) mejor = { dist, en: pz.a + m.index };
      }
    }
    if (!mejor) return null;
    // La palabra completa, aunque el PDF la traiga en dos pedazos.
    for (const m of info.texto.matchAll(LETRAS)) if (m.index <= mejor.en && mejor.en < m.index + m[0].length) return { a: m.index, b: m.index + m[0].length };
    return null;
  },
  enMedio(t, a) { return /[\p{Ll},;]\s+$/u.test(t.slice(Math.max(0, a - 6), a)); },
  resaltar(p, info, w) {
    Audiolibro.limpiar();
    const capa = Audiolibro.capa(p);
    if (!capa) return;
    capa.dataset.frase = '';
    capa.innerHTML = cajas(info.piezas, w.a, w.b).map(c => marca('palabra', c)).join('');
  },

  /* ---------- en qué idioma está ---------- */
  cuenta(t) {
    const es = (t.match(/\b(el|la|los|las|de|del|que|y|en|un|una|para|con|por|es|se|su|al|lo|le|muy|pero|como|más|había|era|estaba|dijo|cuando|mi|tu|yo|no)\b/gi) || []).length + (t.match(/[ñáéíóú¿¡]/gi) || []).length * 0.7;
    const en = (t.match(/\b(the|and|of|to|is|in|that|it|for|you|with|on|your|this|he|she|they|was|were|his|her|said|had|at|but|my|not|are|we|all|what|when|there|then|be|have|i|do|don't|so|up|out)\b/gi) || []).length;
    return [es, en];
  },
  idiomaDe(t, a) {
    // Primero la frase, después el pedazo de alrededor y después toda la página: en un cuento bilingüe cada párrafo va en su idioma.
    const corte = /[.!?…\n]/;
    let i = a, j = a;
    while (i > 0 && !corte.test(t[i - 1])) i--;
    while (j < t.length && !corte.test(t[j])) j++;
    for (const trozo of [t.slice(i, j), t.slice(Math.max(0, a - 160), a + 160), t]) {
      const [es, en] = this.cuenta(trozo);
      if (es >= en * 1.5 && es >= 1) return 'es';
      if (en >= es * 1.5 && en >= 1) return 'en';
    }
    return this.idioma || IDIOMA;
  },

  /* ---------- buscar ---------- */
  letra(w) { const c = sinTilde(w.toLowerCase())[0].replace('ñ', 'n'); return c >= 'a' && c <= 'z' ? c : '_'; },
  archivo(lengua, w) {
    const id = `${lengua}-${this.letra(w)}`;
    if (!this.archivos.has(id)) {
      const tarea = fetch(`dic/${id}.json`).then(r => { if (!r.ok) throw new Error('dic ' + r.status); return r.json(); }).then(j => {
        const formas = new Map();
        for (const base in j.f) for (const x of j.f[base].split(' ')) {
          const [f, c = ''] = x.split('/');
          if (!formas.has(f)) formas.set(f, []);
          formas.get(f).push([base, c]);
        }
        return { p: j.p, f: formas, l: j.l || {}, sin: null };
      });
      tarea.catch(() => this.archivos.delete(id));
      this.archivos.set(id, tarea);
    }
    return this.archivos.get(id);
  },
  /* Lo que dice el diccionario de una palabra escrita tal cual: {e: significados, de: [[base, forma]]} */
  async exacta(lengua, w) {
    if (!w) return null;
    const d = await this.archivo(lengua, w);
    const tiene = k => (Object.prototype.hasOwnProperty.call(d.p, k) || d.f.has(k));
    if (!tiene(w)) {
      if (lengua !== 'es') return null;
      // Escrita sin tilde (o con una de más).
      if (!d.sin) { d.sin = new Map(); for (const k of [...Object.keys(d.p), ...d.f.keys()]) if (!d.sin.has(sinTilde(k))) d.sin.set(sinTilde(k), k); }
      w = d.sin.get(sinTilde(w));
      if (!w) return null;
    }
    return { w, e: Object.prototype.hasOwnProperty.call(d.p, w) ? d.p[w] : null, de: d.f.get(w) || [] };
  },
  /* Palabras que no están tal cual: diminutivos, «-mente», pronombres pegados (dámelo), plurales, «'s»… → [[posible, forma]] */
  posibles(lengua, w) {
    const out = [], pon = (x, c) => { if (x.length > 1 && x !== w) out.push([x, c]); };
    let m;
    if (lengua === 'es') {
      if ((m = /^(.+?)(?:me|te|se|nos|lo|la|le|los|las|les){1,2}$/.exec(sinTilde(w)))) {
        let r = sinTilde(w);
        for (let i = 0; i < 2; i++) { const n = r.replace(/(?:nos|los|las|les|me|te|se|lo|la|le)$/, ''); if (n === r || n.length < 2) break; r = n; if (/(?:[aei]r|ndo|[aeiou])$/.test(r)) pon(r, ''); }
      }
      if ((m = /^(.+)mente$/.exec(w))) { pon(m[1], 'm'); pon(m[1].replace(/a$/, 'o'), 'm'); }
      if ((m = /^(.+?)[ií]sim([oa])s?$/.exec(w))) { const r = m[1].replace(/qu$/, 'c').replace(/gu$/, 'g'); pon(r + 'o', 'x'); pon(r + 'e', 'x'); pon(r, 'x'); }
      if ((m = /^(.+?)(?:ec|c)?(?:it|ill)([oa])s?$/.exec(w))) {
        const entero = w.replace(/(?:it|ill)[oa]s?$/, '');
        for (const r0 of new Set([entero, m[1]])) for (const r of new Set([r0, r0.replace(/qu$/, 'c'), r0.replace(/gu$/, 'g'), r0.replace(/c$/, 'z')])) { pon(r + m[2], 'd'); pon(r + 'e', 'd'); pon(r, 'd'); pon(r + (m[2] === 'o' ? 'a' : 'o'), 'd'); }
      }
      if (/es$/.test(w)) { pon(w.slice(0, -2), 'p'); pon(w.replace(/ces$/, 'z'), 'p'); }
      if (/s$/.test(w)) pon(w.slice(0, -1), 'p');
      if (/a$/.test(w)) pon(w.replace(/a$/, 'o'), '');
      if (/as$/.test(w)) pon(w.replace(/as$/, 'o'), '');
    } else {
      if ((m = /^(.+)'s?$/.exec(w))) pon(m[1], '');
      if (/ies$/.test(w)) pon(w.replace(/ies$/, 'y'), 'p');
      if (/es$/.test(w)) pon(w.slice(0, -2), 'p');
      if (/s$/.test(w)) pon(w.slice(0, -1), 'p');
      for (const [fin, c] of [['ed', 'a'], ['ing', 'g'], ['er', 'c'], ['est', 'u'], ['ly', 'm']]) {
        if (!w.endsWith(fin) || w.length < fin.length + 3) continue;
        const r = w.slice(0, -fin.length);
        pon(r, c); pon(r + 'e', c); pon(r.replace(/i$/, 'y'), c); pon(r.replace(/(.)\1$/, '$1'), c);
        if (fin === 'ly') pon(r + 'le', c);
      }
    }
    if (w.includes('-')) for (const x of w.split('-')) pon(x, '');
    return out;
  },
  async buscar(lengua, palabra) {
    const w = palabra.toLowerCase().replace(/’/g, "'");
    let r = await this.exacta(lengua, w);
    if (!r) for (const [x, c] of this.posibles(lengua, w)) {
      const q = await this.exacta(lengua, x);
      if (!q) continue;
      const base = q.e ? q.w : q.de[0][0];
      r = { w, e: null, de: [[base, q.e ? c : '']] };
      break;
    }
    if (!r) return null;
    const res = { lengua, palabra: w, partes: [] };
    let propia = r.e;
    for (const [base, c] of r.de.slice(0, r.e ? 1 : 2)) {
      const b = await this.exacta(lengua, base);
      if (!b || !b.e) continue;
      // «jumped» viene del verbo «jump», y «boxes», del nombre «box»: lo demás de esa palabra solo estorba.
      const van = { a: 'v', g: 'v', 3: 'v', p: 'sm', c: 'ad', u: 'ad' }[c];
      let e = van ? b.e.filter(x => van.includes(x[0])) : b.e;
      if (!e.length) e = b.e;
      if (propia && c === 'p' && e[0][2] && propia[0][2].split('|')[0] === e[0][2].split('|')[0]) propia = null; // «butterflies» dice lo mismo que «butterfly»
      if (propia && van === 'v') propia = propia.filter(x => x[2]);
      if (propia && !propia.length) propia = null;
      if (propia) e = e.filter(x => !propia.some(y => y[0] === x[0])); // «vino»: la bebida y también «venir»
      if (e.length) res.partes.push({ base, forma: c, e });
    }
    // «running»: primero el verbo y después, si acaso, el nombre. «saw» ya trae su propia explicación de verbo.
    const verbo = res.partes.length && 'ag3'.includes(res.partes[0].forma || '-') && propia && propia[0][0] !== 'v';
    if (propia) res.partes[verbo ? 'push' : 'unshift']({ base: r.w, forma: null, e: verbo ? propia.slice(0, 1) : propia });
    return res.partes.length ? res : null;
  },
  async lectura(w) {
    try { const d = await this.archivo('en', w); return d.l[w] || (/'s$/.test(w) && d.l[w.slice(0, -2)] ? d.l[w.slice(0, -2)] + 's' : ''); } catch (e) { return ''; }
  },
  async leerFrase(t) {
    const ls = await Promise.all(t.toLowerCase().split(/[\s-]+/).map(x => this.lectura(x)));
    return ls.every(Boolean) ? ls.join(' ') : '';
  },

  /* ---------- mostrar ---------- */
  async buscarYMostrar(palabra, lengua, donde, ficha = ++this.ficha, fijo = false) {
    let r = null;
    const otra = lengua === 'es' ? 'en' : 'es';
    try {
      r = await this.buscar(lengua, palabra);
      if (!r && !fijo) { const q = await this.buscar(otra, palabra); if (q) { r = q; lengua = otra; } }
    } catch (e) {
      console.warn('diccionario', e);
      if (ficha === this.ficha) avisar(T(WEB ? 'No pude abrir el diccionario. Revisa el internet la primera vez que lo uses.' : 'No pude abrir el diccionario.'), 3600);
      return;
    }
    if (ficha !== this.ficha || !this.activo) return;
    this.idioma = lengua;
    this.actual = { palabra, lengua, donde };
    this.decir(palabra, lengua);
    const html = await this.dibujar(palabra, lengua, r, donde);
    if (ficha !== this.ficha || !this.activo) return;
    const t = $('#tarjetaDic');
    $('#aviso').classList.remove('visible');
    t.innerHTML = html;
    this.ponerBotones(t);
    this.colocar(donde);
  },
  async dibujar(palabra, lengua, r, donde) {
    const otra = lengua === 'es' ? 'en' : 'es', bocina = '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" class="relleno" /><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /></svg>';
    const decir = (t, l, chico) => `<button class="dic-bocina${chico ? ' chica' : ''}" data-decir="${esc(t)}" data-lengua="${l}" aria-label="${T('Escuchar')}">${bocina}</button>`;
    const muestra = palabra === palabra.toUpperCase() && palabra.length > 1 ? palabra.toLowerCase() : palabra;
    const lee = lengua === 'en' ? await this.leerFrase(palabra) : '';
    let h = `<button class="dic-cerrar" aria-label="${T('Cerrar')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      <div class="dic-idiomas">${['es', 'en'].map(l => `<button data-idioma="${l}" class="${l === lengua ? 'elegido' : ''}">${T(l === 'es' ? 'Español' : 'Inglés')}</button>`).join('')}</div>
      <div class="dic-palabra"><b>${esc(muestra)}</b>${decir(palabra, lengua)}<button class="dic-bocina" data-decir="${esc(palabra)}" data-lengua="${lengua}" data-lento="1" aria-label="${T('Escuchar despacio')}">🐢</button></div>
      ${lee ? `<div class="dic-lee">${T('Se lee: «{t}»', { t: esc(lee) })}</div>` : ''}<div class="dic-falta oculto"></div>`;
    if (!r) {
      const nombre = donde.enMedio && /^\p{Lu}/u.test(palabra) && palabra !== palabra.toUpperCase();
      return h + `<p class="dic-nada">${T(nombre ? 'Parece un nombre: no está en el diccionario.' : 'Esta palabra no está en el diccionario, pero puedes escucharla.')}</p>`;
    }
    let bloques = 0;
    for (const parte of r.partes) {
      if (parte.forma != null) h += `<div class="dic-forma">${T(FORMAS_PALABRA[parte.forma] || FORMAS_PALABRA[''], { base: esc(parte.base) })}</div>`;
      for (const [tipo, sig, eqs] of parte.e) {
        if (++bloques > 3) break;
        const eq = eqs ? eqs.split('|') : [];
        let significado = sig ? sig.split('|') : [];
        // Palabra en inglés sin explicación propia: se usa la de su equivalente en español.
        if (!significado.length && lengua === 'en' && eq.length) {
          for (const e of eq.slice(0, 2)) {
            const q = await this.exacta('es', e.toLowerCase()).catch(() => null);
            const f = q && q.w === e.toLowerCase() && q.e && (q.e.find(x => x[0] === tipo) || q.e[0]);
            if (f && f[1]) { significado = [f[1].split('|')[0]]; break; }
          }
        }
        h += `<div class="dic-bloque"><small>${T(TIPOS_PALABRA[tipo] || 'expresión')}</small>`;
        if (eq.length) {
          const leeEq = lengua === 'es' ? await this.leerFrase(eq[0]) : '';
          h += `<div class="dic-eq"><span>${T(otra === 'es' ? 'En español:' : 'En inglés:')}</span> <b>${esc(eq.join(', '))}</b>${decir(eq[0], otra, true)}${leeEq ? `<i>${T('Se lee: «{t}»', { t: esc(leeEq) })}</i>` : ''}</div>`;
        }
        h += significado.slice(0, bloques > 1 ? 1 : 2).map(s => `<p>${esc(s)}</p>`).join('') + '</div>';
      }
    }
    return h;
  },
  ponerBotones(t) {
    $('.dic-cerrar', t).onclick = () => this.cerrarTarjeta();
    for (const b of $$('[data-decir]', t)) b.onclick = () => this.decir(b.dataset.decir, b.dataset.lengua, !!b.dataset.lento);
    for (const b of $$('[data-idioma]', t)) b.onclick = () => { if (this.actual) this.buscarYMostrar(this.actual.palabra, b.dataset.idioma, this.actual.donde, undefined, true); };
  },
  /* La tarjeta sale del lado contrario al dedo, para no tapar la palabra. */
  colocar(donde) {
    const t = $('#tarjetaDic');
    const deLado = matchMedia('(orientation: landscape) and (max-height: 560px)').matches;
    t.classList.remove('oculto', 'arriba', 'abajo', 'izquierda', 'derecha');
    t.classList.add(deLado ? (donde.x > window.innerWidth / 2 ? 'izquierda' : 'derecha') : donde.arriba || donde.y > window.innerHeight * 0.5 ? 'arriba' : 'abajo');
    t.scrollTop = 0;
  },
  cerrarTarjeta() {
    this.ficha++;
    if (this.actual || !$('#tarjetaDic').classList.contains('oculto')) {
      this.actual = null;
      if (document.activeElement && document.activeElement.closest('#tarjetaDic')) document.activeElement.blur();
      $('#tarjetaDic').classList.add('oculto');
      try { if (NATIVO) Android.vozParar(); } catch (e) { /* nada */ }
    }
    Audiolibro.limpiar();
  },
  /* Escribir la palabra: para las páginas que son una foto o para buscar cualquier otra. */
  escribir() {
    this.cerrarTarjeta();
    const t = $('#tarjetaDic');
    t.innerHTML = `<button class="dic-cerrar" aria-label="${T('Cerrar')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      <form class="dic-forma-buscar"><label for="dicTexto">${T('Escribe una palabra en español o en inglés')}</label>
      <div><input id="dicTexto" type="text" maxlength="40" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="search"><button type="submit" class="btn-chico">${T('Buscar')}</button></div></form>`;
    this.actual = { escribiendo: true };
    this.colocar({ x: 0, y: 0, arriba: true });
    $('.dic-cerrar', t).onclick = () => this.cerrarTarjeta();
    $('form', t).onsubmit = e => {
      e.preventDefault();
      const m = $('#dicTexto').value.trim().match(LETRAS);
      if (!m) { $('#dicTexto').focus(); return; }
      $('#dicTexto').blur();
      const w = m[0];
      this.buscarYMostrar(w, /[ñáéíóúü]/i.test(w) ? 'es' : this.idioma || 'en', { x: 0, y: 0, arriba: true });
    };
    $('#dicTexto').focus();
  },

  /* ---------- la voz ---------- */
  async decir(texto, lengua, lento) {
    if (!Audiolibro.disponible()) return;
    const lista = await Audiolibro.prepararVoz();
    if (!this.activo) return;
    if (lista) Audiolibro.ponerVolumen();
    const r = lista ? Android.vozHablar('dic:' + Date.now(), texto, lengua, lento ? 0.5 : 0.85) : 0;
    const f = $('#tarjetaDic .dic-falta');
    if (r === 1 || !f) return;
    const idioma = T(lengua === 'en' ? 'inglés' : 'español');
    f.innerHTML = `${T('A este teléfono le falta la voz en {idioma}.', { idioma })} <button class="btn-chico">${T(r === -1 ? 'Descargar la voz' : 'Ver cómo ponerla')}</button>`;
    f.classList.remove('oculto');
    $('button', f).onclick = () => { if (lista) Audiolibro.faltaIdioma(r, lengua); else Audiolibro.sinVoz(); };
  },
};
