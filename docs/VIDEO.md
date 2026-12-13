# Guion del video demo (≈ 2:30)

Graba en inglés (o en español con subtítulos en inglés). Pantalla a 1080p, zoom del navegador al 125 %. Ten listas **dos ventanas de Chrome**: una con Adena en la cuenta *Ana* (`gibbor`) y otra (perfil distinto) con Adena en la cuenta *Luis* (`guardian`).

| Tiempo | Pantalla | Qué decir (EN) |
|---|---|---|
| 0:00–0:15 | Cara o slide negra con el logo | "Every day someone records the moment they're in danger — and then the phone is taken, and the proof is gone. Gibbor makes an SOS that can't be silenced, built on Gno.land." |
| 0:15–0:35 | gnoweb: `onyx.testnets.gno.land/r/<g1>/gibbor` (home) | "This is the realm, live on the Onyx testnet. Everything works from gnoweb itself: live stats, the board of incidents, and buttons that open call forms." Haz scroll por el tablero. |
| 0:35–1:10 | Web app (ventana Ana) → pestaña SOS → mantener el botón 2 s | "Ana is walking home. She holds the button. Her guardians are alerted, her GPS is sealed — only a salted hash goes on chain — and the camera starts recording." Muestra los pasos marcándose y el contador de grabación. Pulsa **Stop & seal**. "The video is hashed in the browser; only the fingerprint is anchored." |
| 1:10–1:30 | Ventana Luis → Inbox | "Luis is one of Ana's guardians. The SOS is already in his inbox." Abre el incidente, escribe "On my way, 5 minutes" → Acknowledge. |
| 1:30–1:45 | Ventana Ana | Aparece el toast "help is coming". "Ana sees, on chain, that help is coming." Pulsa **Reveal location** y luego **I'm safe**. |
| 1:45–2:05 | gnoweb `:incident/<id>` | "Here is the permanent record: timeline, evidence with block heights, the guardian's answer, and the revealed location — verified against the original commitment." |
| 2:05–2:20 | Web app → Verify → arrastrar el video grabado; luego arrastrar otro archivo | "Months later, in court: drop the file. Green certificate — this exact file existed at this block. Change one byte…" (otro archivo) "…and it fails." |
| 2:20–2:35 | Foto del botón ESP32 / app Android (si la tienes) + diagrama del README | "The same realm accepts SOS from our Android app and a $4 Bluetooth panic button, through a relayer the owner authorises on chain and can revoke any time. A reusable evidence package lets any realm notarise files." |
| 2:35–2:45 | Slide final con links | "Gibbor. Your SOS, witnessed by the chain." |

## Consejos
- Antes de grabar corre `scripts/demo-seed.sh` para que el tablero no esté vacío.
- Ten fondos en las dos cuentas de Adena; cada transacción tarda unos segundos: corta las esperas en la edición.
- Si Adena pide aprobar, muéstralo una vez y luego corta.
- Sube a YouTube como **No listado** y pega el link en el README y en DoraHacks.
