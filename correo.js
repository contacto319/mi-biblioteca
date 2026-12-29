/* ---------------------------------------------------------
   ¿EL CORREO ESTÁ BIEN? Se revisa mientras se escribe, en el registro.
   1. Que esté completo.  2. Que lo que va después de la @ exista y reciba correos (se le pregunta al servicio
   público dns.google, y solo se le manda esa parte: nunca el nombre ni el correo completo).  3. Errores de dedo comunes.
   Esto no dice si la persona existe: eso lo comprueba el código que llega a su correo (permiso.js).
   revisar() devuelve { bien: true | false | null, texto, cambio }. null: no se pudo saber (sin internet) y se deja pasar.
   --------------------------------------------------------- */
const Correo = {
  CONOCIDOS: ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'live.com', 'hotmail.es', 'outlook.es', 'yahoo.es', 'msn.com'],
  OTROS: ['mail.com', 'ymail.com', 'gmx.com', 'gmx.es', 'aol.com', 'me.com', 'mac.com', 'live.com.mx', 'yahoo.com.mx', 'rocketmail.com'], // existen de verdad aunque se parezcan a los de arriba
  vistos: {}, // lo que ya se preguntó

  /* Cuántas letras hay que cambiar, quitar, poner o voltear para ir de una palabra a la otra. */
  distancia(a, b) {
    const d = Array.from({ length: a.length + 1 }, (x, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  },
  parecido(casa) {
    if (this.CONOCIDOS.includes(casa) || this.OTROS.includes(casa)) return null;
    const [mejor] = this.CONOCIDOS.map(c => [this.distancia(casa, c), c]).sort((x, y) => x[0] - y[0]);
    return mejor[0] <= 2 ? mejor[1] : null;
  },
  /* true: recibe correos. false: no existe o no recibe. null: no se pudo preguntar. */
  async recibe(casa) {
    if (casa in this.vistos) return this.vistos[casa];
    const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), 5000);
    const preguntar = async tipo => {
      const r = await fetch('https://dns.google/resolve?name=' + encodeURIComponent(casa) + '&type=' + tipo, { signal: corte.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      const j = await r.json();
      if (j.Status !== 0 && j.Status !== 3) throw new Error('dns ' + j.Status);
      return (j.Answer || []).filter(x => x.type === (tipo === 'MX' ? 15 : 1)).map(x => x.data);
    };
    try {
      const mx = await preguntar('MX');
      const si = mx.length ? mx.some(x => !/^\d+ \.$/.test(x)) : (await preguntar('A')).length > 0; // «0 .» quiere decir: aquí no se reciben correos
      return this.vistos[casa] = si;
    } catch (e) { return null; } finally { clearTimeout(reloj); }
  },
  completo: t => /^[^\s@,;:<>()[\]"\\]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(t) && !/^\.|\.\.|\.@/.test(t),

  async revisar(texto) {
    const t = texto.trim();
    if (!this.completo(t)) return { bien: false, texto: T('Este correo no es válido: le falta algo.') };
    const i = t.lastIndexOf('@'), quien = t.slice(0, i), casa = t.slice(i + 1).toLowerCase();
    if (casa === 'gmail.com' && !/^[a-z0-9.]{6,40}$/i.test(quien.split('+')[0])) return { bien: false, texto: T('Este correo no es válido: en Gmail lleva por lo menos 6 letras o números, sin otros signos.') };
    const recibe = await this.recibe(casa), otro = this.parecido(casa), cambio = otro ? quien + '@' + otro : null;
    if (recibe === false) return { bien: false, texto: T('Este correo no es válido: «{casa}» no existe o no recibe correos.', { casa }), cambio };
    if (cambio) return { bien: recibe, dudoso: true, texto: '', cambio };
    return { bien: recibe, texto: recibe ? T('Correo válido.') : '' };
  },
};
