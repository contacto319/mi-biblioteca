/* ---------------------------------------------------------
   IDIOMAS: la app está escrita en español; aquí va cada texto en inglés.
   T('texto', { n: 3 }) devuelve el texto en el idioma elegido y cambia {n} por su valor.
   Para agregar otro idioma: un diccionario más como EN y su nombre en IDIOMAS.
   --------------------------------------------------------- */
const IDIOMAS = { es: 'Español', en: 'English' };
let IDIOMA = localStorage.getItem('idioma') || 'es';

const EN = {
  // Biblioteca
  'La biblioteca de {nombre}': "{nombre}'s Library",
  'Mi biblioteca': 'My library',
  'Aquí aparecerán tus libros': 'Your books will show up here',
  '1 libro': '1 book',
  '{n} libros': '{n} books',
  '1 marcador': '1 bookmark',
  '{n} marcadores': '{n} bookmarks',
  'Sin abrir': 'Not opened yet',
  '¡Terminado! 🏆': 'Finished! 🏆',
  'Pág. {p} de {P}': 'P. {p} of {P}',
  '¡NUEVO!': 'NEW!',
  'Agregar libro': 'Add a book',
  '📚 <b>Tu biblioteca todavía está vacía.</b><br>Cuando te envíen un libro por WhatsApp, tócalo y elige <b>«Guardar en Mi Biblioteca»</b>. También puedes tocar el espacio con el <b>+</b> para buscarlo en el teléfono.':
    '📚 <b>Your library is still empty.</b><br>When someone sends you a book on WhatsApp, tap it and choose <b>“Guardar en Mi Biblioteca”</b>. You can also tap the space with the <b>+</b> to find it on the phone.',
  'En la PC de prueba no se pueden agregar libros.': "Books can't be added on the test computer.",
  '{n} páginas': '{n} pages',
  '📖 Abrir el libro': '📖 Open the book',
  '✏️ Cambiar el nombre': '✏️ Change the name',
  '🗑️ Quitar de la biblioteca': '🗑️ Remove from the library',
  'Cancelar': 'Cancel',
  '¿Quitar este libro?': 'Remove this book?',
  'Se borrará <b>{titulo}</b> de este teléfono, junto con sus marcadores. Lo puedes volver a agregar cuando quieras.':
    '<b>{titulo}</b> will be deleted from this phone, along with its bookmarks. You can add it again whenever you want.',
  'Sí, quitar': 'Yes, remove',
  'Libro quitado de la biblioteca': 'Book removed from the library',
  'Cambiar el nombre': 'Change the name',
  'Nombre del libro en la biblioteca': 'Name of the book in the library',
  'Nombre original': 'Original name',
  'Guardar': 'Save',
  'Guardando el libro…': 'Saving the book…',
  'Preparando las páginas…': 'Getting the pages ready…',
  '📗 Libro actualizado a la nueva versión. Tus marcadores siguen ahí.': '📗 Book updated to the new version. Your bookmarks are still there.',
  '📗 ¡Nuevo libro en tu biblioteca!': '📗 New book in your library!',
  'No se pudo agregar el libro: {m}': "The book couldn't be added: {m}",
  'error desconocido': 'unknown error',
  'error al copiar': 'copy error',
  'No se pudo abrir el archivo': "The file couldn't be opened",
  'no hay una app para elegir archivos': 'there is no app to pick files',

  // Lector
  'Biblioteca': 'Library',
  'Volver a la biblioteca': 'Back to the library',
  'Poner marcador': 'Add bookmark',
  'Mis marcadores': 'My bookmarks',
  'Ver todas las páginas': 'See all pages',
  'Ver de cerca': 'Look closer',
  'Pantalla completa': 'Full screen',
  'Salir de pantalla completa': 'Exit full screen',
  'Sonido': 'Sound',
  'Portada': 'Cover',
  'Contraportada': 'Back cover',
  'Final del libro': 'End of the book',
  'Guarda del libro': 'Endpaper',
  'Págs. {a} y {b} de {P}': 'Pages {a} and {b} of {P}',
  'Página {p} de {P}': 'Page {p} of {P}',
  'Página {p}': 'Page {p}',
  'pág. {p}': 'p. {p}',
  'Desliza para ojear el libro': 'Slide to flip through the book',
  'Desliza para ojear · las rayitas de colores son tus marcadores': 'Slide to flip through · the colored lines are your bookmarks',
  '🔊 Sonido de las hojas encendido': '🔊 Page sounds on',
  '🔇 Sonido apagado': '🔇 Sound off',
  'Pantalla completa: toca el centro de la hoja para ver los botones.': 'Full screen: tap the middle of the page to see the buttons.',
  'Pantalla normal': 'Normal screen',
  'Se abrió donde dejaste el separador: página {p}.': 'It opened where you left the bookmark card: page {p}.',
  'Página anterior': 'Previous page',
  'Página siguiente': 'Next page',
  'Cerrar': 'Close',
  'Todas las páginas': 'All pages',
  '🔖 Marcar la página que estoy viendo': '🔖 Bookmark the page I am looking at',

  // Ayuda
  '¿Cómo se usa?': 'How does it work?',
  'Arrastra la <b>esquina</b> de la hoja para pasarla, o toca el borde.': 'Drag the <b>corner</b> of the page to turn it, or tap the edge.',
  'Toca <b>dos veces</b> o abre los dedos para ver de cerca.': 'Tap <b>twice</b> or spread your fingers to look closer.',
  'Pon <b>marcadores</b> en las partes importantes. Aparecen como pestañas de colores en el borde del libro.': 'Put <b>bookmarks</b> on the important parts. They show up as colored tabs on the edge of the book.',
  'Con el <b>lápiz</b> puedes resaltar las frases más importantes, como en un libro de verdad.': 'With the <b>pencil</b> you can highlight the most important sentences, just like in a real book.',
  'Pon el <b>separador</b> en la página donde vas y el libro se abrirá ahí la próxima vez.': 'Put the <b>bookmark card</b> on the page you are reading and the book will open there next time.',
  'Toca el centro para ver los botones y desliza la barra de abajo para <b>ojear</b>.': 'Tap the middle to see the buttons and slide the bar at the bottom to <b>flip through</b>.',
  '¡Entendido!': 'Got it!',

  // Marcadores
  'Abre el libro en una página para poner un marcador.': 'Open the book on a page to add a bookmark.',
  '¿En cuál página?': 'On which page?',
  'Página <b>{p}</b>': 'Page <b>{p}</b>',
  '🔖 Tu marcador': '🔖 Your bookmark',
  '🔖 Nuevo marcador': '🔖 New bookmark',
  'Color de la pestaña': 'Tab color',
  '¿Qué hay en esta página? (opcional)': "What's on this page? (optional)",
  'Ej.: Granja de hierro': 'E.g.: Iron farm',
  'Quitar': 'Remove',
  '🔖 Marcador puesto en la página {p}': '🔖 Bookmark added on page {p}',
  'Marcador quitado': 'Bookmark removed',
  'Todavía no tienes marcadores.<br>Cuando encuentres algo importante, toca el botón de arriba o el 🔖 de la barra y aparecerá una pestaña de color en el borde del libro.':
    "You don't have bookmarks yet.<br>When you find something important, tap the button above or the 🔖 on the bar and a colored tab will appear on the edge of the book.",
  'Sin nombre': 'No name',
  'Editar': 'Edit',
  '✏️ Frases marcadas': '✏️ Marked sentences',
  '1 marca': '1 mark',
  '{n} marcas': '{n} marks',
  'rojo': 'red', 'naranja': 'orange', 'amarillo': 'yellow', 'verde': 'green', 'azul': 'blue',
  'morado': 'purple', 'rosa': 'pink', 'celeste': 'light blue', 'grafito': 'graphite',

  // Separador
  'Separador': 'Bookmark card',
  'Separador en la página {p}': 'Bookmark card on page {p}',
  'Poner el separador en esta página': 'Put the bookmark card on this page',
  'Abre el libro en una página para poner el separador.': 'Open the book on a page to put the bookmark card.',
  'Pusiste el separador en la página {p}. La próxima vez el libro se abrirá aquí.': 'You put the bookmark card on page {p}. Next time the book will open here.',
  'Tu separador': 'Your bookmark card',
  'Está en la página <b>{p}</b>. Cuando vuelvas a abrir el libro, se abrirá aquí.': 'It is on page <b>{p}</b>. When you open the book again, it will open here.',
  'Quitarlo': 'Take it out',
  'Dejarlo aquí': 'Leave it here',
  'Quitaste el separador. El libro se abrirá en la última página que leíste.': 'You took out the bookmark card. The book will open on the last page you read.',

  // Lápiz
  'Marcar frases con lápiz o resaltador': 'Mark sentences with pencil or highlighter',
  'Resaltador': 'Highlighter',
  'Lápiz': 'Pencil',
  'Borrador': 'Eraser',
  'Deshacer': 'Undo',
  'Listo': 'Done',
  'Escribe o subraya con el dedo.': 'Write or underline with your finger.',
  'Pasa el dedo sobre la frase para resaltarla.': 'Slide your finger over the sentence to highlight it.',
  'Frota sobre lo que quieras borrar': 'Rub over what you want to erase',
  'Tapa': 'Cover',
  'Pág. {p}': 'P. {p}',
  'Págs. {a}-{b}': 'Pp. {a}-{b}',

  // Versiones nuevas
  'Toca aquí para actualizar': 'Tap here to update',
  '¡Hay una versión nueva!': 'There is a new version!',
  '¡Hay una versión nueva ({v})!': 'There is a new version ({v})!',
  'Las actualizaciones todavía no están listas.': 'Updates are not ready yet.',
  'Buscando una versión nueva…': 'Looking for a new version…',
  'No pude revisar. ¿El teléfono tiene internet?': "I couldn't check. Does the phone have internet?",
  'Ya tienes la versión más nueva ({v}).': 'You already have the newest version ({v}).',
  'Versión <b>{v}</b>.<br>Cuando haya una versión nueva aparecerá un aviso aquí arriba, y con un toque se actualiza.':
    'Version <b>{v}</b>.<br>When there is a new version a sign will show up up here, and one tap updates it.',
  'Buscar versión nueva': 'Look for a new version',
  'Versión nueva: {v}': 'New version: {v}',
  'Tus libros, marcadores, separador y frases marcadas se quedan como están.': 'Your books, bookmarks, bookmark card and marked sentences stay as they are.',
  'Después': 'Later',
  'Actualizar': 'Update',
  'Un permiso, solo esta vez': 'One permission, just this once',
  'Android va a mostrar un ajuste: activa <b>«Permitir de esta fuente»</b> y luego vuelve con la flecha de atrás. La actualización sigue sola.':
    'Android will show a setting: turn on <b>“Allow from this source”</b> and then come back with the back arrow. The update continues by itself.',
  'Abrir el ajuste': 'Open the setting',
  'Descargando la versión {v}…': 'Downloading version {v}…',
  'Empezando…': 'Starting…',
  'Descargando…': 'Downloading…',
  'Listo. Ahora toca «Actualizar» en el aviso de Android.': 'Done. Now tap “Update” on the Android message.',
  'Actualización cancelada. Puedes hacerla cuando quieras desde el aviso.': 'Update cancelled. You can do it whenever you want from the sign.',
  'No se pudo actualizar. Revisa el internet e inténtalo otra vez.': "It couldn't update. Check the internet and try again.",

  // Ajustes
  'Ajustes': 'Settings',
  '⚙️ Ajustes': '⚙️ Settings',
  'Idioma': 'Language',
  'Los textos de la app (los libros no cambian)': "The app's texts (books don't change)",
  'Sonido de las hojas': 'Page sounds',
  'Al pasar las hojas, ojear y marcar': 'When turning, flipping and marking pages',
  'Volumen': 'Volume',
  'Vibrar': 'Vibration',
  'Un toquecito al poner un marcador': 'A little buzz when adding a bookmark',
  'Hoja de borde a borde y sin barras del teléfono': 'Page edge to edge, without the phone bars',
  'Luz de noche': 'Night light',
  'Hojas más cálidas y suaves para leer de noche': 'Warmer, softer pages for reading at night',
  'Pantalla siempre encendida': 'Screen always on',
  'Que no se apague mientras lees': "So it doesn't turn off while you read",
  'Nombre de la biblioteca': 'Library name',
  'Aparece en el letrero de arriba': 'It shows on the sign at the top',
  'Ayuda para leer': 'Reading help',
  'Volver a ver cómo se usa el libro': 'See again how the book works',
  'Ver la ayuda': 'Show help',
  'La ayuda saldrá cuando abras un libro.': 'The help will show up when you open a book.',
  'Versión de la app': 'App version',
  'Versión {v}': 'Version {v}',
  'Buscar': 'Check',
  'Encendido': 'On',
  'Apagado': 'Off',
  'Idioma: Español': 'Language: Spanish',
  'Idioma: English': 'Language: English',

  // Personalización
  'Personalización': 'Personalization',
  'Lectura y sonido': 'Reading and sound',
  'Estilo de la librera': 'Bookcase style',
  'El mueble donde están tus libros': 'Where your books are kept',
  'Estilo de la mesa': 'Table style',
  'Donde se abre el libro. Combina sola con la librera': 'Where the book opens. It matches the bookcase by itself',
  'Madera oscura': 'Dark wood',
  'Madera clara': 'Light wood',
  'Mármol': 'Marble',
  'Vidrio': 'Glass',
  'Café': 'Brown',
  'Clara': 'Light',
  'Verde': 'Green',
  'Azul': 'Blue',

  // Registro
  '¡Te damos la bienvenida!': 'Welcome!',
  'Regístrate y la biblioteca llevará tu nombre.': 'Sign up and the library will have your name on it.',
  'Usar mi cuenta de Google': 'Use my Google account',
  'Escribir mi correo': 'Type my email',
  'Entrar sin correo': 'Continue without email',
  'Tus datos se quedan en este teléfono, a menos que tú aceptes enviarlos.': 'Your details stay on this phone unless you agree to send them.',
  'Acepto que <b>EducaT-e</b> guarde mi nombre y mi correo para avisarme de libros y novedades.': 'I agree that <b>EducaT-e</b> may keep my name and email to tell me about books and news.',
  'Es opcional. Si eres menor de edad, pide permiso a tu mamá o a tu papá.': 'This is optional. If you are under age, ask your mom or dad for permission.',
  'Las cuentas de Google solo se pueden elegir en el teléfono.': 'Google accounts can only be chosen on the phone.',
  'No pude abrir tus cuentas de Google. Puedes escribir tu correo.': "I couldn't open your Google accounts. You can type your email.",
  '¿Cómo te llamas?': "What's your name?",
  'Tu correo': 'Your email',
  'nombre@correo.com': 'name@email.com',
  'Tu nombre': 'Your name',
  'Entrar a mi biblioteca': 'Enter my library',
  'Volver': 'Back',
  'Revisa el correo: le falta algo.': 'Check the email: something is missing.',
  'Escribe tu nombre para ponerlo en el letrero.': 'Type your name to put it on the sign.',
  '¡Hola, {nombre}! Esta es tu biblioteca.': 'Hi, {nombre}! This is your library.',
  'Tu registro': 'Your sign-up',
  'Sin correo': 'No email',
  'Cambiar': 'Change',

  // Audiolibro
  'Escuchar el libro (audiolibro)': 'Listen to the book (audiobook)',
  'Audiolibro': 'Audiobook',
  'Frase anterior': 'Previous sentence',
  'Frase siguiente': 'Next sentence',
  'Pausa': 'Pause',
  'Leer': 'Read',
  'Velocidad de la voz': 'Voice speed',
  'Cerrar el audiolibro': 'Close the audiobook',
  'Toca los <b>audífonos</b> y el libro se lee en voz alta, pasando las hojas solo.': 'Tap the <b>headphones</b> and the book is read aloud, turning the pages by itself.',
  'Despacio': 'Slow',
  'Normal': 'Normal',
  'Rápido': 'Fast',
  'Velocidad: {v}': 'Speed: {v}',
  'El audiolibro funciona en el teléfono.': 'The audiobook works on the phone.',
  'Preparando la voz…': 'Getting the voice ready…',
  'Ya estás al final del libro.': 'You are already at the end of the book.',
  'En pausa · página {p}': 'Paused · page {p}',
  'Leyendo · página {p}': 'Reading · page {p}',
  'Buscando las palabras de la página {p}…': 'Finding the words on page {p}…',
  'No pude leer esta página': "I couldn't read this page",
  '¡Fin del libro! 🏆': 'The end of the book! 🏆',
  'El teléfono necesita una voz': 'The phone needs a voice',
  'Para leer en voz alta hace falta la app <b>«Servicios de voz de Google»</b> (o otra voz) con el idioma del libro. Revisa los ajustes de <b>Texto a voz</b> del teléfono.':
    "To read aloud, the phone needs the <b>“Speech Services by Google”</b> app (or another voice) in the book's language. Check the phone's <b>Text-to-speech</b> settings.",
  'Abrir ajustes de voz': 'Open voice settings',
  'inglés': 'English',
  'español': 'Spanish',
  'Falta la voz en {idioma}': 'The {idioma} voice is missing',
  'El teléfono tiene que descargar la voz en {idioma} una sola vez. Toca «Descargar la voz» y luego vuelve a tocar 🎧.':
    'The phone has to download the {idioma} voice just once. Tap “Download the voice” and then tap 🎧 again.',
  'La voz de este teléfono no sabe leer en {idioma}. Puedes elegir otra en los ajustes de Texto a voz.':
    "This phone's voice can't read {idioma}. You can choose another one in the Text-to-speech settings.",
  'Descargar la voz': 'Download the voice',
  'Voz del audiolibro': 'Audiobook voice',
  'La voz del teléfono que lee los libros': 'The phone voice that reads the books',
  'Ajustes de voz': 'Voice settings',

  'Marcador': 'Bookmark',
  'Con un dedo marcas; con dos dedos mueves la hoja.': 'One finger marks; two fingers move the page.',

  // Versión web (iPhone y iPad)
  '📚 <b>Tu biblioteca todavía está vacía.</b><br>Toca el espacio con el <b>+</b> y elige un libro en PDF. Si te lo enviaron por WhatsApp, primero ábrelo, toca compartir y elige <b>«Guardar en Archivos»</b>.':
    '📚 <b>Your library is still empty.</b><br>Tap the space with the <b>+</b> and choose a PDF book. If someone sent it on WhatsApp, open it first, tap share and choose <b>“Save to Files”</b>.',
  'No encontré una voz en este aparato para leer el libro.': "I couldn't find a voice on this device to read the book.",
  'Elige la voz': 'Choose the voice',
  'Toca una para escucharla.': 'Tap one to hear it.',
  'Esta es la voz que leerá tus libros.': 'This is the voice that will read your books.',
  'Este aparato no tiene voces en {idioma}. En un iPhone se descargan en <b>Ajustes → Accesibilidad → Contenido leído → Voces</b>.':
    'This device has no {idioma} voices. On an iPhone you can download them in <b>Settings → Accessibility → Spoken Content → Voices</b>.',
  'Ponla en tu pantalla de inicio': 'Put it on your Home Screen',
  'Así se abre como una app, en toda la pantalla, y tus libros quedan bien guardados.': 'That way it opens like an app, full screen, and your books stay safely saved.',
  'Toca el botón de <b>compartir</b>. Si no lo ves, toca primero los tres puntos <b>•••</b>': 'Tap the <b>share</b> button. If you don’t see it, tap the three dots <b>•••</b> first',
  'Baja un poco y elige <b>«Agregar a Inicio»</b>': 'Scroll down and choose <b>“Add to Home Screen”</b>',
  'Toca <b>«Agregar»</b> y ábrela desde su ícono': 'Tap <b>“Add”</b> and open it from its icon',
  '¿No aparece esa opción? Abre este enlace en <b>Safari</b>.': 'Don’t see that option? Open this link in <b>Safari</b>.',
  'Seguir en el navegador': 'Keep using the browser',
  'no hay espacio suficiente para guardarlo': 'there is not enough space to save it',
  'ese PDF tiene contraseña': 'that PDF has a password',
};

function T(texto, vars) {
  let r = (IDIOMA === 'en' && EN[texto]) || texto;
  if (vars) r = r.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  return r;
}

/* Cambia los textos fijos de la página: los que llevan data-t, las etiquetas aria-label y los placeholder. */
function traducirPagina() {
  document.documentElement.lang = IDIOMA;
  for (const el of document.querySelectorAll('[data-t]')) {
    if (el.dataset.es == null) el.dataset.es = el.innerHTML.trim();
    el.innerHTML = T(el.dataset.es);
  }
  for (const el of document.querySelectorAll('[aria-label]')) {
    if (el.dataset.ariaEs == null) el.dataset.ariaEs = el.getAttribute('aria-label');
    el.setAttribute('aria-label', T(el.dataset.ariaEs));
  }
}
