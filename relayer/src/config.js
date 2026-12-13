// Configuration from environment variables (see ../.env.example).
const fs = require("node:fs");
const path = require("node:path");

// Minimal .env loader, so the relayer has zero npm dependencies.
const envFile = path.join(__dirname, "..", ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const env = (k, d) => (process.env[k] === undefined || process.env[k] === "" ? d : process.env[k]);

module.exports = {
  port: Number(env("PORT", 3001)),
  rpc: env("GNO_RPC", "https://rpc.onyx.testnets.gno.land:443"),
  chainId: env("GNO_CHAIN_ID", "onyx-1"),
  pkgPath: env("GIBBOR_PKG", "gno.land/r/REPLACE_WITH_YOUR_ADDRESS/gibbor"),
  gnoweb: env("GNOWEB_URL", "https://onyx.testnets.gno.land"),
  gnokey: env("GNOKEY_BIN", "gnokey"),
  gnokeyHome: env("GNOKEY_HOME", ""),
  relayerKey: env("RELAYER_KEY", "gibbor-relayer"),
  relayerPassword: env("RELAYER_PASSWORD", ""),
  gasFee: env("GAS_FEE", "100000ugnot"),
  gasWanted: Number(env("GAS_WANTED", 20000000)),
  maxDeposit: env("MAX_DEPOSIT", "10000000ugnot"),
  // email -> owner g1 address. Each owner must have called SetRelayer(<relayer address>).
  owners: JSON.parse(env("OWNERS_JSON", "{}")),
  defaultOwner: env("DEFAULT_OWNER", ""),
  storeFile: env("STORE_FILE", path.join(__dirname, "..", "data", "store.json")),
  apiToken: env("API_TOKEN", ""),
};
