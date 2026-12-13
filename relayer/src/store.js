// Tiny JSON-file store: device incident id -> {owner, chainId, txHash, location secret}.
// The location secret (lat, lon, salt) is what lets the owner later call
// RevealLocation; keep this file private.
const fs = require("node:fs");
const path = require("node:path");
const cfg = require("./config");

let db = {};
try { db = JSON.parse(fs.readFileSync(cfg.storeFile, "utf8")); } catch { db = {}; }

function save() {
  fs.mkdirSync(path.dirname(cfg.storeFile), { recursive: true });
  fs.writeFileSync(cfg.storeFile, JSON.stringify(db, null, 2), { mode: 0o600 });
}

module.exports = {
  get: (id) => db[id],
  put: (id, v) => { db[id] = { ...v, createdAt: new Date().toISOString() }; save(); },
  findByTx: (tx) => Object.values(db).find((r) => r.txHash === tx),
};
