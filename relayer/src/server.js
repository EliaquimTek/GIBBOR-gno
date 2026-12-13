// Gibbor relayer — lets the Android app and the ESP32 panic button raise an
// SOS on Gno.land without a wallet on the phone.
//
// Same REST contract the Android app already speaks:
//   POST /api/incident                       {email, incidentId, timestamp, latE7, lonE7, initialHash}
//   POST /api/incident/:incidentId/evidence  {email, mediaType, mediaHash}
//   POST /api/evidence                       {email, incidentId, mediaType, mediaHash}
//   POST /api/incident/:incidentId/safe      {email}
//   GET  /api/incident/:txId?email=          status of a submitted tx
//   GET  /health
//
// The relayer signs TriggerSOSFor / AttachEvidence / MarkSafe with its own
// key; the realm only accepts them because the owner previously called
// SetRelayer(<relayer address>) from their own wallet.
const http = require("node:http");
const crypto = require("node:crypto");
const cfg = require("./config");
const store = require("./store");
const { gnokeyCall, qjson, gstr, explorerLink } = require("./gno");

const MEDIA = new Set(["audio", "video", "photo", "document", "other"]);
const isHash = (h) => typeof h === "string" && /^[0-9a-fA-F]{64}$/.test(h);

function ownerFor(email) {
  const owner = cfg.owners[String(email || "").toLowerCase()] || cfg.defaultOwner;
  if (!owner) throw Object.assign(new Error("no Gno.land address linked to this email"), { status: 403 });
  return owner;
}

// The phone sends coordinates in 1e-7 degrees; the relayer turns them into a
// salted commitment (same preimage as p/…/evidence) and keeps the secret so
// the owner can reveal it later. Raw coordinates are never sent on chain.
function sealLocation(latE7, lonE7) {
  if (!Number.isFinite(latE7) || !Number.isFinite(lonE7) || (latE7 === 0 && lonE7 === 0)) return null;
  const fmt = (v) => (v / 1e7).toFixed(7);
  const lat = fmt(latE7), lon = fmt(lonE7);
  const salt = crypto.randomBytes(18).toString("base64url");
  const commit = crypto.createHash("sha256").update(`gibbor-loc:v1|${lat}|${lon}|${salt}`).digest("hex");
  return { lat, lon, salt, commit };
}

async function createIncident(body) {
  const { email, incidentId, latE7, lonE7, initialHash } = body;
  if (!email || !incidentId) throw Object.assign(new Error("email and incidentId are required"), { status: 400 });
  const existing = store.get(incidentId);
  if (existing) return { success: true, status: "success", txId: existing.txHash, txHash: existing.txHash, chainId: existing.chainId, explorerLink: explorerLink(existing.chainId) };

  const owner = ownerFor(email);
  const loc = sealLocation(Number(latE7), Number(lonE7));
  const note = `Panic button · device ref ${String(initialHash || incidentId).slice(0, 12)}`;
  console.log(`🚨 SOS for ${owner} (${email}) · location ${loc ? "sealed" : "n/a"}`);
  const tx = await gnokeyCall("TriggerSOSFor", [owner, loc ? loc.commit : "", note]);
  const chainId = (/"(\d+)"/.exec(tx.data) || [])[1] || (await qjson(`UserJSON(${gstr(owner)})`)).incidents?.[0]?.id;
  store.put(incidentId, { owner, chainId: String(chainId), txHash: tx.hash, height: tx.height, location: loc });
  console.log(`✅ incident #${chainId} · block ${tx.height} · ${tx.hash}`);
  return { success: true, status: "success", txId: tx.hash, txHash: tx.hash, chainId: String(chainId), explorerLink: explorerLink(chainId), walletAddress: owner };
}

async function attachEvidence(incidentId, body) {
  const { mediaType, mediaHash } = body;
  if (!MEDIA.has(mediaType) || !isHash(mediaHash)) throw Object.assign(new Error("mediaType must be audio|video|photo|document|other and mediaHash a sha256 hex"), { status: 400 });
  const rec = store.get(incidentId);
  if (!rec) throw Object.assign(new Error("unknown incident"), { status: 404 });
  console.log(`📎 ${mediaType} for #${rec.chainId}: ${mediaHash}`);
  const tx = await gnokeyCall("AttachEvidence", [rec.chainId, mediaType, mediaHash.toLowerCase(), `${mediaType} from the Gibbor app`]);
  return { success: true, status: "success", txId: tx.hash, txHash: tx.hash, explorerLink: explorerLink(rec.chainId) };
}

async function markSafe(incidentId) {
  const rec = store.get(incidentId);
  if (!rec) throw Object.assign(new Error("unknown incident"), { status: 404 });
  const tx = await gnokeyCall("MarkSafe", [rec.chainId, "I'm safe (from the Gibbor app)"]);
  return { success: true, status: "success", txHash: tx.hash, explorerLink: explorerLink(rec.chainId) };
}

// ───────────────────────── HTTP plumbing ─────────────────────────

function send(res, code, obj) {
  res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" });
  res.end(JSON.stringify(obj));
}

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) { raw += chunk; if (raw.length > 64 * 1024) throw Object.assign(new Error("body too large"), { status: 413 }); }
  try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error("invalid JSON"), { status: 400 }); }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname.split("/").filter(Boolean);
  try {
    if (req.method === "OPTIONS") return send(res, 204, {});
    if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true, chainId: cfg.chainId, pkgPath: cfg.pkgPath });
    if (cfg.apiToken && req.headers.authorization !== `Bearer ${cfg.apiToken}`) return send(res, 401, { success: false, error: "unauthorized" });

    if (req.method === "POST" && url.pathname === "/api/incident") return send(res, 200, await createIncident(await readJson(req)));
    if (req.method === "POST" && p[0] === "api" && p[1] === "incident" && p[3] === "evidence") return send(res, 200, await attachEvidence(decodeURIComponent(p[2]), await readJson(req)));
    if (req.method === "POST" && url.pathname === "/api/evidence") { const b = await readJson(req); return send(res, 200, await attachEvidence(b.incidentId, b)); }
    if (req.method === "POST" && p[0] === "api" && p[1] === "incident" && p[3] === "safe") return send(res, 200, await markSafe(decodeURIComponent(p[2])));
    if (req.method === "GET" && p[0] === "api" && p[1] === "incident" && p[2]) {
      // gnokey -broadcast waits for the block: a tx we returned is already final.
      const rec = store.findByTx(decodeURIComponent(p[2]));
      if (!rec) return send(res, 404, { success: false, status: "unknown", error: "unknown tx" });
      return send(res, 200, { success: true, status: "success", txId: rec.txHash, txHash: rec.txHash, explorerLink: explorerLink(rec.chainId) });
    }
    send(res, 404, { success: false, error: "not found" });
  } catch (err) {
    console.error("❌", err.message);
    send(res, err.status || 500, { success: false, error: err.message, details: err.body || null });
  }
});

if (require.main === module) {
  server.listen(cfg.port, () => console.log(`Gibbor relayer on :${cfg.port} → ${cfg.pkgPath} @ ${cfg.chainId}`));
}

module.exports = { server, sealLocation };
