#!/usr/bin/env bash
# Plays a full Gibbor emergency on a chain, end to end, with gnokey.
# Useful to seed a fresh deployment before recording the demo video.
#
#   PKG=gno.land/r/<addr>/gibbor NET=testnet ./scripts/demo-seed.sh
#   PKG=gno.land/r/dev/gibbor ./scripts/demo-seed.sh          # local gnodev
#   ./scripts/demo-seed.sh escalate   # later: Luis escalates Ana's overdue safe walk
#
# Keys (OWNER=ana, GUARDIAN=luis, DEVICE=device by default) must exist in
# gnokey's keybase (GNOKEY_HOME, default ~/.config/gno) with an empty password,
# and be funded (https://faucet.gno.land). Use demo-only keys, never real ones.
# VIDEO_FILE=clip.mp4 anchors that real file's SHA-256 as the incident video,
# so it can be checked later in the verifier.
set -euo pipefail

: "${PKG:=gno.land/r/dev/gibbor}"
case "${NET:-local}" in
  mainnet) : "${REMOTE:=https://rpc.gno.land:443}" "${CHAINID:=gnoland-1}" ;;
  testnet) : "${REMOTE:=https://rpc.onyx.testnets.gno.land:443}" "${CHAINID:=onyx-1}" ;;
  *)       : "${REMOTE:=http://127.0.0.1:26657}" "${CHAINID:=dev}" ;;
esac
: "${OWNER:=ana}"
: "${GUARDIAN:=luis}"
: "${DEVICE:=device}"
: "${GNOKEY:=gnokey}"
HOME_FLAG=()
[[ -n "${GNOKEY_HOME:-}" ]] && HOME_FLAG=(-home "$GNOKEY_HOME")

addr_of() { "$GNOKEY" list "${HOME_FLAG[@]}" | grep " $1 " | sed -E 's/.*addr: (g1[a-z0-9]+).*/\1/'; }

call() { # key func args...
  local key=$1 fn=$2; shift 2
  local args=()
  for a in "$@"; do args+=(-args "$a"); done
  echo "▶ $key → $fn $*"
  printf '\n' | "$GNOKEY" maketx call "${HOME_FLAG[@]}" -insecure-password-stdin \
    -pkgpath "$PKG" -func "$fn" "${args[@]}" \
    -gas-fee 100000ugnot -gas-wanted 20000000 -max-deposit 10000000ugnot \
    -broadcast -chainid "$CHAINID" -remote "$REMOTE" "$key" | grep -E "OK!|DATA|ERROR|panic" || true
}

sha() { printf '%s' "$1" | sha256sum | cut -d' ' -f1; }

OWNER_ADDR=$(addr_of "$OWNER")
GUARDIAN_ADDR=$(addr_of "$GUARDIAN")
DEVICE_ADDR=$(addr_of "$DEVICE")
echo "owner=$OWNER_ADDR guardian=$GUARDIAN_ADDR device=$DEVICE_ADDR"

if [[ "${1:-}" == "escalate" ]]; then
  # Run once Ana's safe walk is past its deadline (5 min after seeding).
  call "$GUARDIAN" EscalateWalk "$OWNER_ADDR"
  exit 0
fi

LAT="19.4326077"; LON="-99.1332080"
SALT=$(head -c 18 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=')
COMMIT=$(sha "gibbor-loc:v1|$LAT|$LON|$SALT")

call "$OWNER"    SetAlias "Ana"
call "$GUARDIAN" SetAlias "Luis"
call "$OWNER"    AddGuardian "$GUARDIAN_ADDR" "Brother"
call "$OWNER"    SetRelayer "$DEVICE_ADDR"

# The ESP32 button → phone → relayer raises the SOS for Ana.
call "$DEVICE"   TriggerSOSFor "$OWNER_ADDR" "$COMMIT" "Walking home from campus, white car following me"
ID=$(curl -s "$REMOTE" -H 'content-type: application/json' \
  -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"abci_query\",\"params\":{\"path\":\"vm/qeval\",\"data\":\"$(printf '%s.StatsJSON()' "$PKG" | base64 -w0)\"}}" \
  | grep -o '"Data": *"[^"]*"' | cut -d'"' -f4 | base64 -d | grep -o 'incidents\\":[0-9]*' | grep -o '[0-9]*$')
echo "incident id = $ID"

if [[ -n "${VIDEO_FILE:-}" ]]; then VIDEO_HASH=$(sha256sum "$VIDEO_FILE" | cut -d' ' -f1); else VIDEO_HASH=$(sha "rear-camera-clip-$SALT"); fi
call "$DEVICE"   AttachEvidence "$ID" video "$VIDEO_HASH" "rear camera, 42 s"
call "$DEVICE"   AttachEvidence "$ID" audio "$(sha "microphone-$SALT")" "microphone, 42 s"
call "$GUARDIAN" Acknowledge "$ID" "On my way, 4 min. Calling you now."
call "$OWNER"    RevealLocation "$ID" "$LAT" "$LON" "$SALT"
call "$OWNER"    MarkSafe "$ID" "Luis arrived. I'm safe."

# A second, still-open SOS so the live board shows an active one.
call "$DEVICE"   TriggerSOSFor "$OWNER_ADDR" "" "Pressed the key-fob twice"
call "$OWNER"    Notarize document "$(sha "police-report-$SALT")" "Police report #4471"

# Safe walks: one finished, one still running (overdue 5 min after seeding).
call "$OWNER"    StartWalk 15 "" "Library to the bus stop"
call "$OWNER"    CheckIn "Home, thanks!"
call "$DEVICE"   StartWalkFor "$OWNER_ADDR" 5 "$COMMIT" "Night shift done, walking to the metro"

echo "✔ done — open the realm in gnoweb: ${PKG#gno.land}"
echo "  salt used for the location seal (keep it to re-verify): $SALT"
