/* ---------------------------------------------------------
   CIFRADO DE EXTREMO A EXTREMO entre dos aparatos (lo usa amigos.js)
   Todo lo hace el cifrado que ya trae el navegador (WebCrypto): aquí no hay cuentas inventadas.
   - Cada aparato crea su par de llaves (ECDH P-256). La privada no se puede sacar ni leer: el navegador solo la deja usar.
   - La ID sale de la llave pública. Por eso, al recibir la llave de una ID se comprueba que sea la suya:
     nadie en medio, tampoco el servidor, puede cambiarla por otra.
   - Lo que se manda va cerrado con AES-256-GCM: si le cambian una letra, no abre.
   --------------------------------------------------------- */
const Cifrado = {
  LETRAS: '0123456789ABCDEFGHJKMNPQRSTVWXYZ', // sin I, L, O ni U, que se confunden al copiarlas
  VUELTAS: 200000, // al sacar la ID: hace carísimo buscar otra llave que dé la misma
  CURVA: { name: 'ECDH', namedCurve: 'P-256' },

  hay() { return !!(window.crypto && crypto.subtle && window.indexedDB); },
  bytes: t => new TextEncoder().encode(t),
  juntar(...partes) {
    const r = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
    let i = 0;
    for (const p of partes) { r.set(p, i); i += p.length; }
    return r;
  },
  aTexto: b => {
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); // por partes: un pedazo de libro no cabe de una vez
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  deTexto(t) {
    if (!/^[\w-]+$/.test(t)) throw new Error('texto');
    const s = atob(t.replace(/-/g, '+').replace(/_/g, '/')), b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  },
  async huella(...partes) { return new Uint8Array(await crypto.subtle.digest('SHA-256', this.juntar(...partes))); },

  /* ---------- las llaves de este aparato y su ID ---------- */
  async crear() {
    const k = await crypto.subtle.generateKey(this.CURVA, false, ['deriveBits']);
    const llave = this.aTexto(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)));
    return { privada: k.privateKey, llave, id: await this.idDe(llave) };
  },
  async idDe(llave) {
    const k = await crypto.subtle.importKey('raw', this.deTexto(llave), 'PBKDF2', false, ['deriveBits']);
    const b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: this.bytes('mi-biblioteca/id/1'), iterations: this.VUELTAS }, k, 64));
    let n = 0n;
    for (const x of b) n = n << 8n | BigInt(x);
    let id = '';
    for (let i = 0; i < 12; i++) { id = this.LETRAS[Number(n & 31n)] + id; n >>= 5n; }
    return id;
  },
  bonita: id => id.replace(/(.{4})(?=.)/g, '$1-'),
  /* Encuentra la ID en lo que se escribió o se pegó: sola, con espacios, el enlace o todo el mensaje de WhatsApp. */
  buscarId(t) {
    const uno = '[0-9A-Za-z]{4}', con = s => new RegExp(s + '(' + uno + ')[- ]?(' + uno + ')[- ]?(' + uno + ')(?![0-9A-Za-z])');
    t = String(t || '').trim();
    const m = con('#').exec(t) || con('^').exec(t) || new RegExp('(?:^|[^0-9A-Za-z])(' + uno + ')-(' + uno + ')-(' + uno + ')(?![0-9A-Za-z])').exec(t);
    if (!m) return null;
    const id = (m[1] + m[2] + m[3]).toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
    return [...id].every(c => this.LETRAS.includes(c)) ? id : null;
  },

  /* ---------- piezas ---------- */
  async acuerdo(privada, llave) { // el secreto que solo pueden calcular los dos
    const b = this.deTexto(llave);
    if (b.length !== 65) throw new Error('llave');
    const publica = await crypto.subtle.importKey('raw', b, this.CURVA, false, []);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: publica }, privada, 256));
  },
  async derivar(secreto, sal, para) {
    const k = await crypto.subtle.importKey('raw', secreto, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: sal, info: this.bytes('mi-biblioteca/1/' + para) }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  },
  async cerrar(k, datos, atado) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return this.juntar(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: atado }, k, datos)));
  },
  async abrir(k, b, atado) {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: atado }, k, b.slice(12)));
  },

  /* ---------- la solicitud: para alguien que todavía no me conoce ----------
     Solo la abre el dueño de la ID, y prueba que quien la manda tiene la llave que dice tener. */
  async cerrarSolicitud(yo, para, datos) {
    const suya = await crypto.subtle.generateKey(this.CURVA, false, ['deriveBits']); // una llave de un solo uso
    const uso = new Uint8Array(await crypto.subtle.exportKey('raw', suya.publicKey));
    const a = await this.acuerdo(suya.privateKey, para), b = await this.acuerdo(yo.privada, para);
    const P = this.deTexto(para), Y = this.deTexto(yo.llave), s1 = await this.huella(uso, P), s2 = await this.huella(uso, P, Y);
    const quien = await this.cerrar(await this.derivar(a, s1, 'solicitud/quien'), Y, s1);
    const que = await this.cerrar(await this.derivar(this.juntar(a, b), s2, 'solicitud/datos'), this.bytes(JSON.stringify(datos)), s2);
    return 'S1.' + [uso, quien, que].map(this.aTexto).join('.');
  },
  async abrirSolicitud(yo, sobre) {
    const [uso, quien, que] = sobre.split('.').slice(1).map(x => this.deTexto(x)), P = this.deTexto(yo.llave);
    const a = await this.acuerdo(yo.privada, this.aTexto(uso)), s1 = await this.huella(uso, P);
    const Y = await this.abrir(await this.derivar(a, s1, 'solicitud/quien'), quien, s1), llave = this.aTexto(Y);
    const b = await this.acuerdo(yo.privada, llave), s2 = await this.huella(uso, P, Y);
    const datos = JSON.parse(new TextDecoder().decode(await this.abrir(await this.derivar(this.juntar(a, b), s2, 'solicitud/datos'), que, s2)));
    return { llave, id: await this.idDe(llave), datos };
  },

  /* ---------- los mensajes entre dos que ya son amigos: una llave para cada dirección ---------- */
  async pareja(yo, llave) {
    const s = await this.acuerdo(yo.privada, llave), sal = await this.huella(...[yo.llave, llave].sort().map(x => this.deTexto(x)));
    return { mia: await this.derivar(s, sal, 'mensaje/' + yo.llave), suya: await this.derivar(s, sal, 'mensaje/' + llave) };
  },
  async cerrarMensaje(yo, llave, datos) {
    return 'M1.' + this.aTexto(await this.cerrar((await this.pareja(yo, llave)).mia, this.bytes(JSON.stringify(datos)), this.bytes('M1')));
  },
  async abrirMensaje(yo, llave, sobre) {
    return JSON.parse(new TextDecoder().decode(await this.abrir((await this.pareja(yo, llave)).suya, this.deTexto(sobre.slice(3)), this.bytes('M1'))));
  },
  /* ---------- los libros: una llave nueva para cada envío, que viaja dentro de un mensaje ----------
     Cada pedazo va atado a su lugar y a cuántos son: no se pueden cambiar de orden, quitar ni mezclar con los de otro libro. */
  llaveDeLibro(clave) { return crypto.subtle.importKey('raw', this.deTexto(clave), 'AES-GCM', false, ['encrypt', 'decrypt']); },
  lugar(i, atado) { // la llave se usa una sola vez, así que basta con que el número de cada pedazo sea distinto
    const iv = new Uint8Array(12);
    new DataView(iv.buffer).setUint32(8, i);
    return { name: 'AES-GCM', iv, additionalData: this.bytes('L1|' + atado + '|' + i) };
  },
  async cerrarPieza(k, datos, i, atado) { return this.aTexto(new Uint8Array(await crypto.subtle.encrypt(this.lugar(i, atado), k, datos))); },
  async abrirPieza(k, texto, i, atado) { return new Uint8Array(await crypto.subtle.decrypt(this.lugar(i, atado), k, this.deTexto(texto))); },
  /* El número de seguridad: sale de las dos llaves, y en los dos teléfonos tiene que ser el mismo. */
  async seguridad(una, otra) {
    const h = await this.huella(this.bytes('mi-biblioteca/seguridad/1'), ...[una, otra].sort().map(x => this.deTexto(x)));
    return Array.from({ length: 6 }, (x, i) => {
      let n = 0;
      for (let j = 0; j < 5; j++) n = n * 256 + h[i * 5 + j];
      return String(n % 100000).padStart(5, '0');
    }).join(' ');
  },
};
