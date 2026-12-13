# Guía paso a paso: desplegar y entregar Gibbor (Gnome Tavern)

**Fecha límite:** 17 de diciembre de 2026, 19:00 hora del centro de México (18 dic 01:00 UTC). Intenta terminar el **15 de diciembre** para tener margen.

Lo que pide el hackathon y dónde está cada cosa:

| Requisito | Estado |
|---|---|
| Realm/paquete Gno real | ✅ `gno/r/gibbor` + `gno/p/evidence` (tests pasan) |
| Desplegado en la testnet (Onyx) con link | ⏳ Paso 3 |
| Repo público | ⏳ Paso 5 (repo **nuevo**, no se toca GibborV2) |
| README | ✅ `README.md` (rellena los links al final) |
| Video demo | ⏳ Paso 6, guion en `docs/VIDEO.md` |
| Descripción corta | ✅ `docs/ENTREGA.md` |

---

## 0. Herramientas (una sola vez)

En Windows lo más fácil es usar **WSL Ubuntu** (ya lo tienes):

```bash
sudo apt update && sudo apt install -y git make golang-go
# Si golang-go es viejo (< 1.23), instala Go desde https://go.dev/dl/
git clone --depth 1 https://github.com/gnolang/gno.git ~/gno
cd ~/gno && make install          # instala gno, gnokey, gnodev en ~/go/bin
echo 'export PATH=$PATH:$HOME/go/bin' >> ~/.bashrc && source ~/.bashrc
gnokey --help                     # comprobar
```

## 1. Crear tus llaves

Necesitas **3 cuentas**: la tuya (despliega y es "Ana" en el demo), un guardián ("Luis") y el dispositivo (relayer).

```bash
gnokey add gibbor            # tu llave principal. GUARDA la mnemónica en papel.
gnokey add guardian          # deja la contraseña vacía (solo para el demo)
gnokey add device            # deja la contraseña vacía (solo para el demo)
gnokey list                  # copia las 3 direcciones g1...
```

> Para el seed del demo las llaves deben tener **contraseña vacía**. Para `gibbor` puedes poner contraseña y pasarla con `GNOKEY_PASSWORD=...`.

Instala también **Adena** (https://adena.app) en Chrome e importa la mnemónica de `gibbor` (o la de `guardian`) para grabar el demo desde la web.

## 2. Pedir GNOT de prueba (faucet)

Ve a **https://faucet.gno.land**, elige la red **Onyx** y pide fondos para las 3 direcciones (el captcha lo tienes que resolver tú).

Cuánto necesitas aproximadamente:
- Desplegar: ~9 GNOT (paquete ~1.6 + realm ~7.2 de depósito de almacenamiento) + gas → pide al menos **15 GNOT** para `gibbor`.
- `guardian` y `device`: **2 GNOT** cada uno alcanza para muchas transacciones.

Comprueba el saldo:

```bash
gnokey query bank/balances/<TU_g1> -remote https://rpc.onyx.testnets.gno.land:443
```

## 3. Desplegar en Onyx

Desde la carpeta del proyecto (en WSL: `cd /mnt/c/ruta/a/gibbor`):

```bash
KEY=gibbor ./scripts/deploy.sh
```

Publica:
- `gno.land/p/<tu_g1>/evidence`
- `gno.land/r/<tu_g1>/gibbor`

y actualiza `web/config.js` con la ruta real. Abre el link que imprime, algo como
`https://onyx.testnets.gno.land/r/<tu_g1>/gibbor` — **ese es el link de despliegue para DoraHacks.**

Si algo falla a medias (los paquetes son inmutables, no se pueden volver a publicar en la misma ruta):

```bash
KEY=gibbor SUFFIX=v2 ./scripts/deploy.sh     # publica .../evidencev2 y .../gibborv2
```

¿Prefieres un nombre más bonito que tu dirección? Si tienes un namespace registrado en `r/sys/users`, usa `NS=tunombre`.

## 4. Llenar el tablero con un demo real

```bash
OWNER=gibbor GUARDIAN=guardian DEVICE=device \
PKG=gno.land/r/<tu_g1>/gibbor \
REMOTE=https://rpc.onyx.testnets.gno.land:443 CHAINID=onyx-1 \
./scripts/demo-seed.sh
```

Esto hace: alias "Ana" y "Luis", agrega al guardián, autoriza el dispositivo, el botón de pánico lanza un SOS con ubicación sellada, adjunta 2 evidencias, Luis responde, se revela la ubicación (verificada en cadena), Ana marca "a salvo", se abre un segundo SOS activo y se notariza un archivo. (Si `gibbor` tiene contraseña, quítasela o crea una llave `ana` sin contraseña para el seed.)

## 5. Repo público + web en GitHub Pages

Crea un repositorio **nuevo** en tu GitHub (por ejemplo `gibbor-gno`). **No** subas esto a GibborV2.

```bash
cd gibbor
git init && git add . && git commit -m "Gibbor on Gno.land"
git branch -M main
git remote add origin https://github.com/<tu_usuario>/gibbor-gno.git
git push -u origin main
```

GitHub Pages para la web: *Settings → Pages → Deploy from a branch → main → /(root)*. La app queda en
`https://<tu_usuario>.github.io/gibbor-gno/web/`.

> La cámara, el GPS y Adena requieren HTTPS: GitHub Pages ya lo da.

Luego edita el inicio del `README.md` con los 3 links reales (realm, web, video) y vuelve a hacer push.

## 6. Grabar el video (2–3 min)

Sigue `docs/VIDEO.md`. Graba con OBS o la Xbox Game Bar (Win+Alt+R). Súbelo a YouTube como "No listado".

## 7. Relayer + Android (opcional, suma puntos en el video)

```bash
cd relayer && cp .env.example .env
# edita .env: GIBBOR_PKG=gno.land/r/<tu_g1>/gibbor, RELAYER_KEY=device,
# OWNERS_JSON={"tu@correo.com":"<tu_g1>"}
npm test && npm start
```

En `android/local.properties` pon `BACKEND_URL=http://<IP_de_tu_PC>:3001` y compila con Android Studio. El botón de pánico ESP32 → app → relayer → `TriggerSOSFor` en cadena.

## 8. Enviar en DoraHacks

En https://dorahacks.io/hackathon/gnome-tavern → *Submit BUIDL*:
- Nombre: **Gibbor** (sin "Gno" al inicio — es regla).
- Descripción corta, larga, tags: copia de `docs/ENTREGA.md`.
- Links: repo, realm en Onyx, web, video.
- Revisa la checklist de `docs/ENTREGA.md` antes de enviar.

Después de enviar, **sigue usándolo** (el premio de retención mide uso real): pide a amigos que se agreguen como guardianes y notaricen archivos desde la web.
