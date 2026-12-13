#!/usr/bin/env bash
# Deploys the evidence package and the Gibbor realm under your namespace.
#
#   KEY=mykey ./scripts/deploy.sh                      # Onyx testnet (default)
#   KEY=mykey REMOTE=http://127.0.0.1:26657 CHAINID=dev ./scripts/deploy.sh
#
# Optional: NS=<namespace> (defaults to the key's g1 address), SUFFIX=v2 to
# publish a new version next to an old one (packages are immutable on chain).
set -euo pipefail
cd "$(dirname "$0")/.."

: "${KEY:?set KEY to your gnokey key name}"
: "${REMOTE:=https://rpc.onyx.testnets.gno.land:443}"
: "${CHAINID:=onyx-1}"
: "${GNOKEY:=gnokey}"
: "${SUFFIX:=}"
HOME_FLAG=()
[[ -n "${GNOKEY_HOME:-}" ]] && HOME_FLAG=(-home "$GNOKEY_HOME")

ADDR=$("$GNOKEY" list "${HOME_FLAG[@]}" | grep " $KEY " | sed -E 's/.*addr: (g1[a-z0-9]+).*/\1/')
[[ -n "$ADDR" ]] || { echo "key $KEY not found"; exit 1; }
: "${NS:=$ADDR}"

P_PATH="gno.land/p/$NS/evidence$SUFFIX"
R_PATH="gno.land/r/$NS/gibbor$SUFFIX"
BUILD=$(mktemp -d)
cp -r gno/p/evidence "$BUILD/evidence"
cp -r gno/r/gibbor "$BUILD/gibbor"
rm -f "$BUILD"/*/*_test.gno

# Rewrite the dev paths to the real ones.
for f in "$BUILD"/evidence/* "$BUILD"/gibbor/*; do
  sed -i "s#gno.land/p/dev/evidence#$P_PATH#g; s#gno.land/r/dev/gibbor#$R_PATH#g" "$f"
done

echo "Deploying as $ADDR"
echo "  package: $P_PATH"
echo "  realm:   $R_PATH"

addpkg() { # path dir
  printf '%s\n' "${GNOKEY_PASSWORD:-}" | "$GNOKEY" maketx addpkg "${HOME_FLAG[@]}" -insecure-password-stdin \
    -pkgpath "$1" -pkgdir "$2" \
    -gas-fee 1000000ugnot -gas-wanted 100000000 -max-deposit 100000000ugnot \
    -broadcast -chainid "$CHAINID" -remote "$REMOTE" "$KEY"
}

addpkg "$P_PATH" "$BUILD/evidence"
sleep 3
addpkg "$R_PATH" "$BUILD/gibbor"

# Point the web app and relayer examples at the new realm.
sed -i "s#gno.land/r/[^\"]*/gibbor[a-z0-9]*\"#$R_PATH\"#" web/config.js
echo
echo "✔ Deployed. Web app config updated (web/config.js)."
echo "  gnoweb: ${GNOWEB:-https://onyx.testnets.gno.land}${R_PATH#gno.land}"
rm -rf "$BUILD"
