# Repaso oral para Android

Complemento personal no listado para RemNote. Requiere acceso a Remy, internet, permiso de micrófono en la aplicación y un servicio privado compatible administrado por el titular de la cuenta. Este repositorio solo contiene el complemento. No incluye acceso a un servicio, credenciales ni una cuenta de RemNote. El chat puede consumir créditos de IA.

## Uso en Android

En RemNote abre **Repaso oral** desde la barra lateral, los comandos o la página de tarjetas. La primera vez debes vincular tu servicio privado. Usa exclusivamente un código de un servidor que controles y comprueba el dominio antes de elegir una lista.

Con un servicio permanente compatible, elige una de tus listas sincronizadas de práctica móvil y toca **Escuchar la tarjeta**. Solo se admiten documentos de práctica móvil VITAL o IMPORTANTE con un portal de originales y tarjetas simples de frente a reverso. La lista se elige en el móvil. No se importa la sesión de otro dispositivo. El reconocimiento en español requiere descargar unos 40 MB la primera vez. Espera a que el panel indique que te escucha.

Responde, haz una pausa y di «Terminé». Para consultar una duda di tu pregunta y después «Preguntar». Una consulta anula la calificación anterior. Puedes decir «Repite la pregunta» para escuchar el frente. Gonzalo lee el comentario y la nota orientativa de Remy. 80 es suficiente y 90 excelente. Para cambiar la propuesta di «Olvidé», «Difícil», «Bien» o «Fácil». Solo «Siguiente» o su botón de confirmación guardan un repaso. Evita estudiar la misma lista en dos dispositivos al mismo tiempo.

Al salir se apaga el micro. Vuelve a **Repaso oral** y toca continuar. Si se interrumpe el guardado, el complemento comprueba el historial. No repitas la confirmación. La sesión está limitada a la selección y el día de estudio. Al terminar se conserva el vínculo con el servicio permanente en este dispositivo. Puedes borrarlo desde la pantalla de listas. Para revocar el acceso, retira también la autorización en tu servidor.

Los códigos temporales de la versión anterior siguen sujetos a la disponibilidad del equipo que los emite. Esa vinculación caduca en cinco minutos y la sesión dura 75 minutos.

## Privacy and review

* This unlisted plugin is sandboxed and returns early outside the Android app. It has no native execution request, global styles, analytics, background recording or automatic review submissions. It creates no cards or documents.
* The Card API requires read and modify access to original cards across selected documents. The only card write is one explicit Card.updateCardRepetitionStatus after confirmation. Each attempt checks original card ID, direction, content and history. Recovery checks for a receipt without submitting a second review.
* With a persistent link the plugin searches for matching practice documents after initial sync. Selecting one reads the originals in that document's portal. Queue selection, eligibility, daily limits within the list, review confirmation and recovery run locally. The service cannot select the next card or authorize a review. The plugin sends the active original's Rem ID, front and back to the private service, followed by confirmed text and a fingerprint. It does not send the queue, repetition history or review confirmations in that mode.
* Only connect to a trusted service you control. The private service must be able to use the owner's RemNote tutor session, which may have access to the whole knowledge base. Chat text can be retained in RemNote. It uses Microsoft online speech synthesis for the question, replies and spoken controls, restricted to es-CO-GonzaloNeural. No fallback voice is used. Spanish recognition with Vosk is local. Camera frames and microphone audio remain on the device. The speech model is fetched from the service over HTTPS and checked against its digest before loading.
* The legacy temporary link uses a Cloudflare HTTPS tunnel. The legacy service already knows the selected practice and receives card IDs, review choices and synchronization receipts. The service must be available during a session. Both protocols use AES-GCM for messages and expose connection metadata to network operators.
* The plugin uses local unsynced RemNote storage for the service credential, device ID, current turn, draft and receipt. Persistent links also store local selection IDs, content hashes, due dates, prior dates and scores, and the current feedback and audio. Ending a session removes the turn and selection. Protect access to the device and the service. An unavailable microphone permits text input.
* Under validation. Simulated reviews are not evidence of an actual scheduling change. A mobile browser, an Android WebView and the official application can differ in microphone access, permission handling, worker support and lifecycle.

## Development

Use Node 22 or later with npm ci, npm test and npm run build. Only files explicitly listed by build.mjs are packaged. Test code, the private provider, credentials, study data and desktop files are excluded. The plugin is not affiliated with or endorsed by RemNote.
