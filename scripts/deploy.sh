#!/usr/bin/env bash
# Deploys the evidence package and the Gibbor realm under your namespace.
#
#   KEY=mykey ./scripts/deploy.sh                      # Onyx testnet (default)
#   KEY=mykey NET=mainnet ./scripts/deploy.sh          # Gno.land mainnet
#   KEY=mykey REMOTE=http://127.0.0.1:26657 CHAINID=dev NET=local ./scripts/deploy.sh
#
# gnokey asks for the key's password (set GNOKEY_PASSWORD to skip the prompt).
# Optional: NS=<namespace> (defaults to the key's g1 address), SUFFIX=/v2 to
# publish a new version next to an old one (packages are immutable on chain).
set -euo pipefail
cd "$(dirname "$0")/.."

: "${KEY:?set KEY to your gnokey key name}"
: "${NET:=testnet}"
case "$NET" in
  mainnet) : "${REMOTE:=https://rpc.gno.land:443}" "${CHAINID:=gnoland-1}" "${GNOWEB:=https://gno.land}" ;;
  testnet) : "${REMOTE:=https://rpc.onyx.testnets.gno.land:443}" "${CHAINID:=onyx-1}" "${GNOWEB:=https://onyx.testnets.gno.land}" ;;
  *)       : "${REMOTE:?set REMOTE}" "${CHAINID:?set CHAINID}" "${GNOWEB:=http://127.0.0.1:8888}" ;;
esac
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
  local args=(maketx addpkg "${HOME_FLAG[@]}" \
    -pkgpath "$1" -pkgdir "$2" \
    -gas-fee 1000000ugnot -gas-wanted 100000000 -max-deposit 100000000ugnot \
    -broadcast -chainid "$CHAINID" -remote "$REMOTE" "$KEY")
  if [[ -n "${GNOKEY_PASSWORD+x}" ]]; then
    # Non-interactive (CI / local dev keys with a known password).
    printf '%s\n' "$GNOKEY_PASSWORD" | "$GNOKEY" "${args[@]:0:2}" -insecure-password-stdin "${args[@]:2}"
  else
    # Interactive: gnokey asks for the key's password.
    "$GNOKEY" "${args[@]}"
  fi
}

addpkg "$P_PATH" "$BUILD/evidence"
sleep 3
addpkg "$R_PATH" "$BUILD/gibbor"

# Point the web app at the new realm (only the line of this network).
if [[ "$NET" == mainnet || "$NET" == testnet ]]; then
  sed -i "s#pkgPath: \"[^\"]*\", // @$NET#pkgPath: \"$R_PATH\", // @$NET#" web/config.js
  echo "Web app config updated (web/config.js, $NET)."
fi
echo
echo "✔ Deployed on $CHAINID."
echo "  gnoweb: $GNOWEB${R_PATH#gno.land}"
echo "  package: $GNOWEB${P_PATH#gno.land}"
rm -rf "$BUILD"
