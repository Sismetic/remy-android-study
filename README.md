# Repaso oral para Android

Unlisted personal RemNote plugin. It opens an Android-only widget for a Spanish daily study selection. It requires a separately managed private study provider, an authenticated RemNote account, Remy access, network connectivity and microphone access in the host. It does not provide its own AI tutor. Existing RemNote AI credit rules apply. There is no background recording.

## Uso

En RemNote para Android abre **Repaso oral** desde la barra lateral, el buscador de comandos o la página de tarjetas. Escanea el código del proveedor dentro del complemento o pega el código privado. Toca **Escuchar la tarjeta**. La primera descarga del modelo de español muestra su progreso y puede ocupar unos 40 MB. Espera a que la práctica indique que te escucha.

Responde, haz una pausa y di «Terminé». Para consultar una duda, di tu pregunta y después «Preguntar». Una consulta deja sin efecto la calificación previa. Di «Repite la pregunta» para escuchar el frente. Gonzalo lee la nota orientativa y el comentario. 80 es suficiente y 90 excelente. Tras escuchar la propuesta puedes decir «Olvidé», «Difícil», «Bien» o «Fácil» para cambiarla. Solo «Siguiente» o su botón de confirmación guardan un repaso real. Evita estudiar al mismo tiempo en otro dispositivo.

Al salir se apaga el micrófono. Para reanudar dentro de la sesión vuelve a Repaso oral y toca continuar. Si se interrumpe el guardado, el complemento comprueba el historial antes de permitirte seguir. No repitas el registro. La primera vinculación vence en cinco minutos y la sesión abierta dura 75 minutos. El uso requiere que el proveedor esté disponible durante la sesión.

## Privacy and review

* The code is sandboxed and exits outside the Android app. No global styles, native execution, background monitoring, automatic grading writes, deck edits or new cards.
* The Card API requires read and modify access to original cards across the selected documents. The only write to card data is one explicit Card.updateCardRepetitionStatus after confirmation. Each attempt checks original card ID, direction, content and review history. Never send the confirmation again on recovery.
* A private provider operated by the account owner communicates over a temporary Cloudflare HTTPS tunnel. The credential is entered explicitly. It is not part of this repository. Only use a provider you control. The plugin performs local Spanish speech recognition with Vosk (Apache 2.0). Camera frames and microphone audio stay on the phone. The provider supplies the language model. The plugin verifies its digest, caches it if possible and uses it only as speech model data.
* Confirmed text goes to that private provider for the user's authenticated RemNote tutor. It may be retained in RemNote chat and consume AI credits. The provider uses an online speech service (Microsoft, es-CO-GonzaloNeural) for questions, responses and prompts. The provider already has the user's selected practice, original IDs and history. Session traffic includes the selected card ID, review choice and synchronization receipts. Requests and responses use AES-GCM. Cloudflare handles encrypted traffic and network metadata. No analytics.
* RemNote plugin local storage holds the short-lived link and device ID, draft text, review choice and recovery marker. End the session to clear that information. The provider must remain running. A denied camera permission permits manual pairing. Without microphone access, transcription may be entered as text. An unexpected voice stops playback. No fallback voice.
* Technology under validation. An Android WebView, a simulator and the installed RemNote Android app can differ, particularly for microphone access, worker support and lifecycle. Do not treat simulated reviews as evidence of a real scheduling change.

## Development

Use Node 22 or later, npm ci, npm test and npm run build. Only files explicitly listed by build.mjs are packaged. The private provider, any credential, user data, test code and native app files are excluded. The plugin is not affiliated with or endorsed by RemNote.
