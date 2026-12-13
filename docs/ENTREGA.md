# Textos para DoraHacks (copiar y pegar) + checklist

Los jueces leen en inglés; los textos van en inglés.

## Name
Gibbor

## One-liner (≤ 140 chars)
One-press SOS on Gno.land: guardians alerted on chain, location sealed, every recording fingerprinted so proof can't be erased.

## Short description
Gibbor turns a phone, a $4 Bluetooth panic button or gnoweb itself into an SOS that can't be silenced. Your circle of guardians sees it instantly and answers on chain ("I'm on my way"). Your GPS position is stored only as a salted commitment you can reveal and verify later. Every audio/video file you record is hashed on the device and anchored in the realm, so anyone can later verify that the exact file existed at block N — even if the phone is smashed. Built as a native Gno realm plus a reusable `p/evidence` package, with a full gnoweb UI, a PWA with Adena, and a relayer for Android/ESP32 devices.

## Long description

**The problem.** People in danger record what happens to them — and then the phone is taken, wiped or broken, and the evidence "never existed". Help also arrives late because nobody knows an emergency is happening.

**What Gibbor does.**
- **SOS that reaches people you trust.** Add up to 8 guardians. When you raise an SOS (hold the button in the web app, press the panic button, or use the gnoweb form) it lands in their inbox; they answer with `Acknowledge` and you see "help is coming" in real time.
- **Evidence that can't be erased.** Recordings are hashed in the browser/phone; only the SHA-256 goes on chain with block height and time. The Verify page (gnoweb or web app) issues a certificate for any file dropped on it. First anchoring wins, so history can't be rewritten.
- **Location privacy by design.** The realm stores `sha256("gibbor-loc:v1|lat|lon|salt")`. `RevealLocation` publishes coordinates only when the owner decides, and the realm checks them against the commitment.
- **Works without crypto UX.** A device relayer authorised by the owner (`SetRelayer`) lets the Android app and the ESP32 panic button raise SOS and attach evidence; it can never change guardians, and the owner can revoke it any time.
- **Notary for everyone.** `Notarize` anchors any file without an emergency — contracts, photos of damage, journalism.

**Gno-native engineering.**
- `p/<ns>/evidence`: pure reusable package (hash validation, salted location commitments, formatting) — other realms can import it.
- `r/<ns>/gibbor`: crossing functions with owner / guardian / relayer access control, `avl` state with bounded collections, `chain.Emit` events on every change, JSON query API (`VerifyJSON`, `IncidentJSON`, `UserJSON`, `InboxJSON`, `RecentJSON`, `StatsJSON`) for clients and other realms.
- A complete **gnoweb interface**: stat cards with `<gno-columns>`, action buttons, `<gno-form exec>` call forms, render forms, alerts, live board, incident timelines and verification certificates — the whole product works from gnoweb alone.
- Unit tests for the package and the realm (full emergency flow, access control, relayer, validation, location reveal, notarisation, JSON, render).

**Who it's for.** Women walking home, journalists and activists, delivery drivers, anyone who needs help to come and proof to survive.

## Tags
Social Impact, Safety, Gno.land, Realm, Notarization, Privacy, PWA, IoT

## Links
- Realm (Onyx): https://onyx.testnets.gno.land/r/<tu_g1>/gibbor
- Package: https://onyx.testnets.gno.land/p/<tu_g1>/evidence
- Web app: https://<tu_usuario>.github.io/gibbor-gno/web/
- Repo: https://github.com/<tu_usuario>/gibbor-gno
- Demo video: https://youtu.be/...

---

## Checklist antes de enviar

- [ ] `gno test ./...` pasa (desde `gno/`).
- [ ] Realm y paquete desplegados en Onyx; el link del realm abre y muestra el tablero con datos.
- [ ] `scripts/demo-seed.sh` corrido: hay un incidente "Safe" con evidencias y uno "SOS active".
- [ ] Probaste en gnoweb: `Verify a file` con un hash existente muestra el certificado verde.
- [ ] Web app en GitHub Pages abre, conecta con Adena en **onyx-1** y lee el tablero.
- [ ] Probaste desde la web: hold SOS → aparece en el Inbox del guardián (otra cuenta en Adena) → Acknowledge → I'm safe.
- [ ] Repo **nuevo** público con README; links del README actualizados.
- [ ] Video subido (YouTube no listado), ≤ 3 min, se escucha bien.
- [ ] Nombre del proyecto sin prefijo "Gno".
- [ ] Enviado antes del **17 dic 19:00 (hora centro de México)**.
- [ ] Después: invita a gente a usarlo (premio de retención).
