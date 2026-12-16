# Gibbor — your SOS, witnessed by the chain

> One press — on your phone, on a $4 Bluetooth panic button, or right on gnoweb — and **your guardians are alerted, your location is sealed, and every second of audio and video you record is fingerprinted on Gno.land.** Nobody can delete it. Nobody can quietly edit it. Not even us.

| | |
|---|---|
| **Realm (mainnet)** | [gno.land/r/g1z5trycum6hhq253xddmpsj8ec20mt2ql8pc8jt/gibbor](https://gno.land/r/g1z5trycum6hhq253xddmpsj8ec20mt2ql8pc8jt/gibbor) · package [evidence](https://gno.land/p/g1z5trycum6hhq253xddmpsj8ec20mt2ql8pc8jt/evidence) |
| **Realm (Onyx testnet)** | [onyx.testnets.gno.land/r/g1z5trycum6hhq253xddmpsj8ec20mt2ql8pc8jt/gibbor/v2](https://onyx.testnets.gno.land/r/g1z5trycum6hhq253xddmpsj8ec20mt2ql8pc8jt/gibbor/v2) |
| **Package** | `gno.land/p/g1z5trycum6hhq253xddmpsj8ec20mt2ql8pc8jt/evidence` |
| **Web app** | [eliaquimtek.github.io/GIBBOR-gno](https://eliaquimtek.github.io/GIBBOR-gno/) |
| **Demo video** | [youtu.be/CbyIOurpm8w](https://youtu.be/CbyIOurpm8w) |

---

## Why

Every day people in danger — women walking home, journalists, activists, delivery drivers — record what is happening to them. Then the phone is taken, smashed or wiped, the video "never existed", and it is their word against someone else's.

Gibbor fixes the three things that fail in that moment:

1. **Help has to arrive.** An SOS goes to a *circle of guardians* you chose, and they answer it on chain ("I'm on my way") so you *see* that help is coming.
2. **Proof has to survive.** Each recording is hashed on the device and the SHA-256 is anchored in the realm with block height and time. Later, anyone can drop the file on the Verify page and get a certificate: *this exact file existed at block N and was linked to SOS #42*. Change one byte and it fails.

3. **Sometimes you can't press anything.** Start a **safe walk** before you head out ("check in within 20 min"). If you don't check in, your guardians see you *overdue* and any of them can turn it into an SOS for you — with your sealed starting point — even if your phone is already gone. The deadline is enforced by block time, so no server has to stay awake watching a clock.

Your exact position is **never published**: the realm stores only a salted commitment `sha256("gibbor-loc:v1|lat|lon|salt")`. You (or your device) can reveal it later — to a lawyer, a court, the police — and the realm verifies the reveal against the commitment on chain.

## What's inside

| Part | Path | What it does |
|---|---|---|
| **`p/…/evidence`** | [`gno/p/evidence`](gno/p/evidence) | Pure, reusable package: hash normalisation/validation, salted location commitments (`CommitLocation`, `VerifyLocation`), evidence kinds, safe formatting helpers. Any realm can import it to notarise files or seal coordinates. |
| **`r/…/gibbor`** | [`gno/r/gibbor`](gno/r/gibbor) | The realm: guardian circles, SOS lifecycle (active → help coming → safe), **safe walks** (check-in timers guardians can escalate), evidence anchoring, standalone notarisation, location commit-reveal, device relayers, events, JSON read API and a full **gnoweb UI** (forms, buttons, alerts, live board, certificates). |
| **Web dApp** | [`web/`](web) | Static PWA (no build step). Adena wallet, hold-to-trigger SOS, safe-walk countdown with check-in, GPS sealing, in-browser camera/mic recording with automatic hash anchoring, guardian inbox with notifications (open SOS + overdue walks, one-tap escalation), drag-and-drop file verification. |
| **Relayer** | [`relayer/`](relayer) | Zero-dependency Node service that speaks the REST contract of the existing Gibbor Android app and ESP32 panic button, and signs `TriggerSOSFor` / `AttachEvidence` / `MarkSafe` with a device key the owner authorised on chain. |
| **Android app** | [`android/`](android) | The original Gibbor Android app (Kotlin/Compose) — Bluetooth panic button, background recording — now pointed at the relayer above. |
| **Scripts** | [`scripts/`](scripts) | `deploy.sh` (publishes package + realm under your namespace) and `demo-seed.sh` (plays a complete emergency so the board is never empty). |

## Architecture

```
 ESP32 panic button ──BLE──► Android app ──HTTPS──► relayer (gnokey, device key) ─┐
                                                                                  │ TriggerSOSFor / AttachEvidence / MarkSafe
 Browser PWA (Adena) ─────────────────────────────────────────────────────────────┤ TriggerSOS / AttachEvidence / Acknowledge / Notarize …
 gnoweb (forms & txlinks, no extra UI needed) ────────────────────────────────────┤
                                                                                  ▼
                                                       ┌──────────── gno.land/r/<ns>/gibbor ────────────┐
                                                       │ users · guardians · incidents · anchors (avl)  │
                                                       │ access control: owner / guardian / relayer     │
                                                       │ chain.Emit(SOS, EvidenceAnchored, …)           │
                                                       │ Render() → gnoweb UI    *JSON() → read API     │
                                                       └──────────────────┬─────────────────────────────┘
                                                                          │ imports
                                                       gno.land/p/<ns>/evidence (hashes, salted location commitments)
```

Raw media **never** leaves the device. Only the SHA-256 goes on chain.

## Realm API

Write (crossing) functions — the caller is `cur.Previous().Address()`:

| Function | Who | Effect |
|---|---|---|
| `SetAlias(alias)` | anyone | public nickname |
| `AddGuardian(guardian, label)` / `RemoveGuardian(guardian)` | owner | manage up to 8 guardians |
| `SetRelayer(addr)` / `ClearRelayer()` | owner | authorise one device key to act for you |
| `TriggerSOS(locationCommit, note) → id` | owner | open an incident (max 3 open at once) |
| `TriggerSOSFor(owner, locationCommit, note) → id` | owner's relayer | same, from the phone / panic button |
| `AttachEvidence(incidentID, kind, sha256, label)` | owner or relayer | anchor a file to an incident (first anchoring of a hash wins) |
| `Notarize(kind, sha256, label)` | anyone | anchor a file without an emergency |
| `Acknowledge(incidentID, message)` | owner's guardians | "I'm on my way" — status becomes *help coming* |
| `RevealLocation(incidentID, lat, lon, salt)` | owner or relayer | publish the position; **verified against the commitment on chain** |
| `MarkSafe(incidentID, message)` | owner or relayer | close the incident |
| `StartWalk(minutes, locationCommit, note) → id` | owner | start a safe walk: check in within 5–240 min |
| `StartWalkFor(owner, minutes, locationCommit, note) → id` | owner's relayer | same, from the phone |
| `CheckIn(message)` / `CheckInFor(owner, message)` | owner / relayer | "I arrived" — ends the walk |
| `ExtendWalk(minutes)` | owner | push the deadline back (a walk never exceeds 8 h) |
| `EscalateWalk(owner) → id` | owner's guardians or relayer | only once the deadline has passed: opens an SOS for the walker, inheriting the sealed starting point |

Read (query with `vm/qeval`, also usable from other realms): `IsAnchored`, `AnchoredAt`, `IsGuardianOf`, `Stats`, `StatsJSON`, `VerifyJSON(hash)`, `IncidentJSON(id)`, `UserJSON(addr)`, `InboxJSON(guardian)`, `RecentJSON(n)`, `WalkStats`, `WalkJSON(id)`, `WatchJSON(guardian)` (running walks of the people you protect, overdue first).

Events: `SOS`, `EvidenceAnchored`, `Notarized`, `GuardianResponded`, `LocationRevealed`, `Safe`, `WalkStarted`, `WalkExtended`, `WalkCompleted`, `WalkEscalated`, `GuardianAdded`, `GuardianRemoved`, `RelayerSet`, `RelayerCleared` — ready for indexers, bots and push notifiers.

gnoweb routes: `/` (live board, safe walks + actions), `:incident/<id>`, `:walk/<id>`, `:verify/<hash>`, `:user/<addr>`, `:inbox?address=<addr>`.

## Gno features used

- Crossing functions with `realm` + `cur.Previous()` for caller-based access control (owner / guardian / relayer roles).
- `avl.Tree` state, bounded slices and limits on every collection (no unbounded growth).
- `chain.Emit` events on every state change; `runtime.ChainHeight()` + block time for evidence timestamps.
- **Block time as a dead-man's switch**: safe-walk deadlines are checked against `time.Now()` (the block time) both in `Render` and in `EscalateWalk`, so "overdue" needs no off-chain cron or server.
- A separate **pure package** (`p/…/evidence`) consumed by the realm and reusable by others.
- gnoweb-native UI: `<gno-columns>`, `<gno-frame>`, `<gno-button>`, `<gno-form exec="…">` call forms, `<gno-form path="…">` render forms, alerts, `txlink` buttons. The whole product is usable from gnoweb alone.
- All user text is sanitised with `p/nt/markdown/sanitize` before rendering; table cells are escaped.
- JSON query surface designed for `vm/qeval` so the PWA needs no indexer.

## Run it locally

Requirements: Go ≥ 1.23 and a checkout of [gnolang/gno](https://github.com/gnolang/gno) (`make install` gives `gno`, `gnodev`, `gnokey`).

```bash
# 1. Tests (package + realm)
cd gno && gno test ./... -v

# 2. Local chain + gnoweb with the realm loaded
gnodev local -paths gno.land/r/dev/gibbor,gno.land/p/dev/evidence ./
# → http://127.0.0.1:8888/r/dev/gibbor

# 3. Seed a full emergency (Ana raises an SOS from her panic button, Luis answers…)
#    plus a finished and a running safe walk
# (keys ana / luis / device in your gnokey keybase, empty passwords, funded)
./scripts/demo-seed.sh
# 5 minutes later, Luis escalates Ana's overdue walk:
./scripts/demo-seed.sh escalate

# 4. Web app against the local chain
cd web && python -m http.server 5173
# http://127.0.0.1:5173/?rpc=http://127.0.0.1:26657&chain=dev&pkg=gno.land/r/dev/gibbor&web=http://127.0.0.1:8888

# 5. Relayer
cd relayer && cp .env.example .env && npm test && npm start
```

## Deploy to the Onyx testnet

```bash
gnokey add mykey                 # then fund it at https://faucet.gno.land
KEY=mykey ./scripts/deploy.sh    # publishes p/<addr>/evidence and r/<addr>/gibbor, updates web/config.js
```

Then publish `web/` on any static host (GitHub Pages works). Full step-by-step guide in Spanish: [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md).

## Security & privacy notes

- **No media on chain, no coordinates on chain** unless the owner chooses to reveal them. Salts are 16–128 chars and generated with a CSPRNG; the browser keeps them in `localStorage`, the relayer in its private store file.
- **Relayer scope is narrow**: it can raise SOS, attach evidence, reveal location and mark safe *for the owner who authorised it* — it can never change guardians or another person's data. The owner can revoke it at any time with `ClearRelayer`.
- **Only the owner (or their relayer) can close an SOS**; guardians can only answer.
- **First anchoring wins**: a hash can't be re-anchored to rewrite its history.
- Incident notes and labels are public: the UI says so; never put private data there.
- Gibbor is not a replacement for emergency services — the UI reminds users to call their local emergency number.

## Roadmap

- Adena **session keys** scoped to `r/…/gibbor` so the phone signs directly without a relayer.
- Guardian **escrow / bounties** in GNOT for responders, and a GovDAO-style "trusted responders" registry.
- Encrypted evidence storage pointers (IPFS/Arweave) linked from the anchor.
- Push notifier bot subscribing to `SOS` events (Telegram / SMS).

## Origin

Gibbor started as an Android + ESP32 panic-button project. For the Gnome Tavern hackathon the on-chain core was rebuilt from scratch as a native Gno realm + package, with gnoweb as a first-class interface.

License: MIT
