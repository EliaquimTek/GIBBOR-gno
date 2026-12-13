// Gibbor web client — no build step, no dependencies.
// Reads state with vm/qeval_json over the RPC, writes with the Adena wallet.
import { CONFIG } from "./config.js";

const $ = (s) => document.querySelector(s);
const state = {
  address: new URLSearchParams(location.search).get("as") || "", // read-only "view as"
  connected: false,
  liveId: localStorage.getItem("gibbor:live") || "",
  lastInboxIds: new Set(),
  lastTimelineLen: 0,
};

// ───────────────────────── chain reads ─────────────────────────

async function abciQuery(path, data) {
  const body = { jsonrpc: "2.0", id: Date.now(), method: "abci_query", params: { path, data: b64(data) } };
  const res = await fetch(CONFIG.rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  const rb = json?.result?.response?.ResponseBase;
  if (!rb) throw new Error("bad RPC response");
  if (rb.Error) throw new Error(firstLine(rb.Log) || "query failed");
  return unb64(rb.Data || "");
}

// Calls a read-only realm function that returns a JSON string.
async function qjson(expr) {
  const raw = await abciQuery("vm/qeval_json", `${CONFIG.pkgPath}.${expr}`);
  const out = JSON.parse(raw);
  const v = out?.results?.[0]?.V?.value;
  if (typeof v !== "string") throw new Error("unexpected qeval result");
  return JSON.parse(v);
}

const gstr = (s) => JSON.stringify(String(s)); // Go string literal for qeval expressions

// ───────────────────────── wallet writes ─────────────────────────

async function connect() {
  if (!window.adena) {
    toast("Install the Adena wallet to sign transactions (opening adena.app)…", true);
    window.open("https://adena.app/", "_blank", "noopener");
    return false;
  }
  const est = await window.adena.AddEstablish("Gibbor");
  if (est.status !== "success" && est.code !== 4001) throw new Error(est.message || "connection refused");
  const acc = await window.adena.GetAccount();
  if (acc.status !== "success") throw new Error(acc.message || "no account");
  if (acc.data.chainId !== CONFIG.chainId) {
    const sw = await window.adena.SwitchNetwork(CONFIG.chainId);
    if (sw.status !== "success") toast(`Switch Adena to ${CONFIG.chainId}`, true);
  }
  state.address = acc.data.address;
  state.connected = true;
  renderWallet();
  refreshAll();
  return true;
}

async function call(func, args) {
  if (!state.connected && !(await connect())) throw new Error("wallet not connected");
  const res = await window.adena.DoContract(
    {
      messages: [{ type: "/vm.m_call", value: { caller: state.address, send: "", pkg_path: CONFIG.pkgPath, func, args: args.map(String) } }],
      memo: "gibbor",
      networkInfo: { chainId: CONFIG.chainId, rpcUrl: CONFIG.rpc },
    },
    { isVisibleResult: false },
  );
  if (res.status !== "success") throw new Error(cleanErr(res.message || res.data?.message || "transaction failed"));
  return res.data;
}

// ───────────────────────── crypto helpers ─────────────────────────

async function sha256Hex(input) {
  const buf = typeof input === "string" ? new TextEncoder().encode(input) : input;
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomSalt() {
  const a = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Same preimage as gno.land/p/…/evidence.LocationPreimage.
const locationPreimage = (lat, lon, salt) => `gibbor-loc:v1|${lat}|${lon}|${salt}`;

function getPosition() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude.toFixed(7), lon: p.coords.longitude.toFixed(7) }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  });
}

// Location secrets never leave this device unless the user reveals them.
const secrets = {
  save(commit, v) { localStorage.setItem("gibbor:loc:" + commit, JSON.stringify(v)); },
  get(commit) { try { return JSON.parse(localStorage.getItem("gibbor:loc:" + commit)); } catch { return null; } },
};

// ───────────────────────── SOS flow ─────────────────────────

const HOLD_MS = 2000;
function setupSosButton() {
  const btn = $("#sos-btn");
  const ring = btn.querySelector(".ring circle");
  let t0 = 0, raf = 0, fired = false;
  const reset = () => { cancelAnimationFrame(raf); btn.classList.remove("holding"); ring.style.strokeDashoffset = 352; };
  const tick = () => {
    const p = Math.min(1, (performance.now() - t0) / HOLD_MS);
    ring.style.strokeDashoffset = 352 * (1 - p);
    if (p >= 1 && !fired) { fired = true; reset(); navigator.vibrate?.([80, 60, 80]); raiseSOS(); return; }
    raf = requestAnimationFrame(tick);
  };
  const start = (e) => { e.preventDefault(); if (btn.disabled) return; fired = false; t0 = performance.now(); btn.classList.add("holding"); raf = requestAnimationFrame(tick); };
  btn.addEventListener("pointerdown", start);
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => btn.addEventListener(ev, reset));
  btn.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") start(e); });
  btn.addEventListener("keyup", reset);
}

const steps = {
  set(list) { $("#live-steps").innerHTML = list.map((s) => `<li class="${s.c || ""}">${esc(s.t)}</li>`).join(""); },
};

async function raiseSOS() {
  const btn = $("#sos-btn");
  btn.disabled = true;
  btn.classList.add("armed");
  $("#live").classList.remove("hidden");
  $("#live-title").textContent = "Raising SOS…";
  $("#live-status").textContent = "";
  $("#live-timeline").innerHTML = "";
  const s = [
    { t: "Sealing your location", c: "work" },
    { t: "Writing the SOS on Gno.land" },
    { t: "Alerting your guardians" },
    { t: "Recording evidence" },
  ];
  steps.set(s);
  // Start the camera right away (in parallel with the wallet prompt).
  const recording = $("#sos-rec").checked ? startRecording().catch((e) => { toast("Camera: " + e.message, true); return null; }) : Promise.resolve(null);
  try {
    let commit = "";
    if ($("#sos-loc").checked) {
      const pos = await getPosition();
      if (pos) {
        const salt = randomSalt();
        commit = await sha256Hex(locationPreimage(pos.lat, pos.lon, salt));
        secrets.save(commit, { ...pos, salt });
        s[0] = { t: `Location sealed · ${commit.slice(0, 10)}…`, c: "done" };
      } else s[0] = { t: "Location unavailable — SOS sent without it", c: "fail" };
    } else s[0] = { t: "Location not shared", c: "done" };
    s[1].c = "work"; steps.set(s);

    if (!state.connected && !(await connect())) throw new Error("connect Adena to send the SOS");
    const tx = await call("TriggerSOS", [commit, $("#sos-note").value.trim()]);
    const me = await qjson(`UserJSON(${gstr(state.address)})`);
    const inc = me.incidents?.[0];
    state.liveId = String(inc?.id || "");
    localStorage.setItem("gibbor:live", state.liveId);
    s[1] = { t: `SOS #${state.liveId} on chain · block ${tx?.height || "?"}`, c: "done" };
    s[2] = { t: `${me.guardians?.length || 0} guardian(s) alerted`, c: me.guardians?.length ? "done" : "fail" };
    s[3].c = (await recording) ? "work" : "";
    if (!(await recording)) s[3] = { t: "Recording skipped" };
    steps.set(s);
    $("#sos-note").value = "";
    await refreshLive();
  } catch (e) {
    const i = s.findIndex((x) => x.c === "work");
    if (i >= 0) s[i] = { t: s[i].t + " — " + e.message, c: "fail" };
    steps.set(s);
    stopRecording(false);
    toast(e.message, true);
  } finally {
    btn.disabled = false;
    btn.classList.remove("armed");
  }
}

// ───────────────────────── safe walk ─────────────────────────

// Seals the current position like the SOS does; returns "" when not shared.
async function sealPosition() {
  if (!$("#sos-loc").checked) return "";
  const pos = await getPosition();
  if (!pos) return "";
  const salt = randomSalt();
  const commit = await sha256Hex(locationPreimage(pos.lat, pos.lon, salt));
  secrets.save(commit, { ...pos, salt });
  return commit;
}

async function refreshWalk(me) {
  const card = $("#walk-card");
  if (!state.address) {
    state.walk = null;
    $("#walk-form").classList.remove("hidden");
    $("#walk-run").classList.add("hidden");
    $("#walk-status").classList.add("hidden");
    card.classList.remove("overdue");
    return;
  }
  me = me || (await qjson(`UserJSON(${gstr(state.address)})`));
  const w = me.walk;
  // The countdown uses this device's clock; the realm enforces the deadline
  // with block time, so a small drift only changes what is displayed.
  state.walk = w || null;
  $("#walk-form").classList.toggle("hidden", !!w);
  $("#walk-run").classList.toggle("hidden", !w);
  $("#walk-status").classList.toggle("hidden", !w);
  if (w) {
    $("#walk-open").href = gnowebUrl(`:walk/${w.id}`);
    $("#walk-due").textContent = `check in by ${new Date(w.due * 1000).toLocaleTimeString([], { timeStyle: "short" })}${w.note ? " · " + w.note : ""}`;
  }
  tickWalk();
}

function tickWalk() {
  const w = state.walk;
  if (!w) return;
  const left = Math.round(w.due - Date.now() / 1000);
  const overdue = left < 0;
  const s = Math.abs(left);
  const clock = `${overdue ? "+" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  $("#walk-left").textContent = clock;
  const st = $("#walk-status");
  st.className = "pill " + (overdue ? "overdue" : "on_the_way");
  st.textContent = overdue ? "Overdue · guardians can escalate" : "On the way";
  $("#walk-card").classList.toggle("overdue", overdue);
}

async function startWalk(minutes, note) {
  if (!state.connected && !(await connect())) throw new Error("connect Adena to start a walk");
  const commit = await sealPosition();
  await call("StartWalk", [minutes, commit, note]);
  toast(`Safe walk started. Check in within ${minutes} min.`);
  $("#walk-note").value = "";
  await refreshWalk();
}

// ───────────────────────── recording ─────────────────────────

let rec = null;
async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: true });
  const mime = ["video/webm;codecs=vp9,opus", "video/webm", "video/mp4"].find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || "";
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  mr.start(1000);
  const v = $("#rec-preview");
  v.srcObject = stream;
  v.play().catch(() => {});
  $("#rec").classList.remove("hidden");
  const t0 = Date.now();
  const timer = setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000);
    $("#rec-time").textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }, 500);
  rec = { mr, stream, chunks, timer, t0, mime: mr.mimeType || mime || "video/webm" };
  return rec;
}

async function stopRecording(seal = true) {
  if (!rec) return;
  const r = rec;
  rec = null;
  clearInterval(r.timer);
  await new Promise((res) => { r.mr.onstop = res; r.mr.state !== "inactive" ? r.mr.stop() : res(); });
  r.stream.getTracks().forEach((t) => t.stop());
  $("#rec").classList.add("hidden");
  if (!seal || !r.chunks.length) return;
  const blob = new Blob(r.chunks, { type: r.mime });
  const secs = Math.round((Date.now() - r.t0) / 1000);
  const hash = await sha256Hex(await blob.arrayBuffer());
  // The file stays with the user: offer it as a download immediately.
  const ext = r.mime.includes("mp4") ? "mp4" : "webm";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `gibbor-${state.liveId || "sos"}-${hash.slice(0, 8)}.${ext}`;
  a.click();
  if (!state.liveId) return toast("Recording saved, but there is no incident to attach it to.", true);
  try {
    toast("Sealing the recording on chain…");
    await call("AttachEvidence", [state.liveId, "video", hash, `web recording, ${secs} s`]);
    toast(`Recording sealed · ${hash.slice(0, 12)}…`);
    await refreshLive();
  } catch (e) {
    toast("Could not seal: " + e.message, true);
  }
}

// ───────────────────────── live incident ─────────────────────────

async function refreshLive() {
  if (!state.liveId) return;
  let inc;
  try { inc = await qjson(`IncidentJSON(${gstr(state.liveId)})`); } catch { return; }
  if (!inc.found) return;
  $("#live").classList.remove("hidden");
  $("#live-title").textContent = `Incident #${inc.id}`;
  const st = $("#live-status");
  st.className = "pill " + inc.status;
  st.textContent = statusLabel(inc.status);
  $("#live-open").href = gnowebUrl(`:incident/${inc.id}`);
  const tl = inc.timeline || [];
  const guardians = (await qjson(`UserJSON(${gstr(inc.owner)})`).catch(() => ({}))).guardians || [];
  $("#live-timeline").innerHTML = tl.map((e) => `<li class="k-${e.kind}"><span class="when">${fmtTime(e.time)} · block ${e.height}</span><br>${esc(actorLabel(e, inc, guardians))} — ${esc(e.text)}</li>`).join("");
  if (tl.length > state.lastTimelineLen && state.lastTimelineLen && tl[tl.length - 1].kind === "ack") {
    navigator.vibrate?.([200, 100, 200]);
    toast("🙋 A guardian answered: " + tl[tl.length - 1].text);
  }
  state.lastTimelineLen = tl.length;
  const open = inc.status !== "safe";
  const mine = inc.owner === state.address;
  $("#live-safe").classList.toggle("hidden", !open || !mine);
  const sec = inc.location_commit && !inc.location_revealed && mine && secrets.get(inc.location_commit);
  $("#live-reveal").classList.toggle("hidden", !sec);
}

// ───────────────────────── circle / inbox / board ─────────────────────────

async function refreshCircle() {
  if (!state.address) {
    $("#guardians").innerHTML = `<li class="empty">Connect Adena to manage your circle.</li>`;
    return;
  }
  const me = await qjson(`UserJSON(${gstr(state.address)})`);
  $("#alias").value = me.alias || "";
  const gs = me.guardians || [];
  $("#g-count").textContent = `${gs.length}/8`;
  $("#guardians").innerHTML = gs.length
    ? gs.map((g) => `<li><span class="who"><b>${esc(g.label || "Guardian")}</b><span class="mono small">${esc(g.address)}</span></span><button class="btn btn-ghost" data-remove="${esc(g.address)}">Remove</button></li>`).join("")
    : `<li class="empty">No guardians yet — add someone you trust.</li>`;
  const incs = me.incidents || [];
  $("#my-incidents").innerHTML = incs.length
    ? incs.map((i) => `<li><span class="who"><b>#${i.id} · ${esc(i.note || "SOS")}</b><span class="small muted">${fmtTime(i.created)} · ${i.evidence_count} file(s) · ${i.responders} answer(s)</span></span><span class="pill ${i.status}">${statusLabel(i.status)}</span><button class="btn btn-ghost" data-open="${i.id}">Open</button></li>`).join("")
    : `<li class="empty">No incidents.</li>`;
  $("#relayer-now").textContent = me.relayer ? `Current relayer: ${me.relayer}` : "No relayer authorised.";
}

async function refreshInbox() {
  if (!state.address) {
    $("#inbox").innerHTML = `<li class="empty">Connect Adena to see the SOS of people you protect.</li>`;
    return;
  }
  const [list, me, watch] = await Promise.all([
    qjson(`InboxJSON(${gstr(state.address)})`),
    qjson(`UserJSON(${gstr(state.address)})`),
    qjson(`WatchJSON(${gstr(state.address)})`).catch(() => []),
  ]);
  const overdue = watch.filter((w) => w.state === "overdue");
  $("#watch").innerHTML = watch.length
    ? watch.map((w) => {
        const name = esc(w.alias || short(w.owner));
        const when = new Date(w.due * 1000).toLocaleTimeString([], { timeStyle: "short" });
        return w.state === "overdue"
          ? `<li><span class="who"><b>⏰ ${name} missed a check-in</b><span class="small muted">was due ${when}${w.note ? " · " + esc(w.note) : ""}. Try to reach them first.</span></span><button class="btn btn-danger" data-escalate="${esc(w.owner)}">Escalate to SOS</button></li>`
          : `<li><span class="who"><b>🚶 ${name} is on the way</b><span class="small muted">check-in due ${when}${w.note ? " · " + esc(w.note) : ""}</span></span><span class="pill on_the_way">On the way</span></li>`;
      }).join("")
    : `<li class="empty">Nobody you protect is on a safe walk.</li>`;
  if (state.inboxPrimed) {
    for (const w of overdue) {
      if (!state.lastOverdue?.has(w.id)) notify(`⏰ ${w.alias || short(w.owner)} missed a safe-walk check-in`, "Open Gibbor: you can escalate it to an SOS");
    }
  }
  state.lastOverdue = new Set(overdue.map((w) => w.id));
  const badge = $("#inbox-badge");
  badge.textContent = list.length + overdue.length;
  badge.classList.toggle("hidden", !(list.length + overdue.length));
  $("#inbox").innerHTML = list.length
    ? list.map((i) => `<li><span class="who"><b>🚨 ${esc(i.alias || short(i.owner))} needs help · #${i.id}</b><span class="small muted">${fmtTime(i.created)} · ${esc(i.note || "no note")}</span></span><button class="btn btn-danger" data-open="${i.id}">Respond</button></li>`).join("")
    : `<li class="empty">All quiet. Nobody you protect needs help.</li>`;
  if (state.inboxPrimed) {
    for (const i of list) {
      if (!state.lastInboxIds.has(i.id)) notify(`🚨 ${i.alias || short(i.owner)} raised an SOS`, i.note || "Open Gibbor to respond");
    }
  }
  state.lastInboxIds = new Set(list.map((i) => i.id));
  state.inboxPrimed = true;
  const prot = me.protecting || [];
  $("#protecting").innerHTML = prot.length ? prot.map((a) => `<li><span class="mono small">${esc(a)}</span></li>`).join("") : `<li class="empty">Nobody has added you as a guardian yet. Share your address: <span class="mono">${esc(state.address)}</span></li>`;
}

async function refreshBoard() {
  const [stats, recent] = await Promise.all([qjson("StatsJSON()"), qjson("RecentJSON(20)")]);
  $("#stats").innerHTML = [
    [stats.open, "SOS open now"], [stats.incidents, "incidents"], [stats.anchored, "files sealed"], [stats.responses, "guardian answers"], [stats.walks_running ?? 0, "safe walks now"], [stats.people, "people"],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join("");
  $("#board").innerHTML = recent.length
    ? recent.map((i) => `<li><span class="who"><b>#${i.id} · ${esc(i.alias || short(i.owner))}</b><span class="small muted">${fmtTime(i.created)} · ${i.evidence_count} file(s) · ${i.responders} answer(s)${i.location_revealed ? " · 📍 revealed" : i.location_sealed ? " · 🔒 location sealed" : ""}</span></span><span class="pill ${i.status}">${statusLabel(i.status)}</span><button class="btn btn-ghost" data-open="${i.id}">Open</button></li>`).join("")
    : `<li class="empty">No incidents yet.</li>`;
}

async function openIncident(id) {
  const inc = await qjson(`IncidentJSON(${gstr(id)})`);
  if (!inc.found) return toast("Incident not found", true);
  const guardians = (await qjson(`UserJSON(${gstr(inc.owner)})`)).guardians || [];
  const isGuardian = state.address && guardians.some((g) => g.address === state.address);
  const open = inc.status !== "safe";
  $("#modal-body").innerHTML = `
    <div class="live-head"><h2>Incident #${inc.id} · ${esc(inc.alias || short(inc.owner))}</h2><span class="pill ${inc.status}">${statusLabel(inc.status)}</span></div>
    <dl class="kv">
      <dt>Raised</dt><dd>${fmtTime(inc.created)} · block ${inc.height}</dd>
      ${inc.note ? `<dt>Note</dt><dd>${esc(inc.note)}</dd>` : ""}
      <dt>Location</dt><dd>${inc.location_revealed ? `<a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${encodeURIComponent(inc.lat)}&mlon=${encodeURIComponent(inc.lon)}#map=17/${encodeURIComponent(inc.lat)}/${encodeURIComponent(inc.lon)}">📍 ${esc(inc.lat)}, ${esc(inc.lon)}</a> · verified against the seal` : inc.location_sealed ? "🔒 sealed" : "not shared"}</dd>
      <dt>Evidence</dt><dd>${(inc.evidence || []).map((e) => `${esc(e.kind)} <span class="mono small">${e.hash.slice(0, 16)}…</span>`).join("<br>") || "none yet"}</dd>
    </dl>
    <h3>Timeline</h3>
    <ul class="timeline">${(inc.timeline || []).map((e) => `<li class="k-${e.kind}"><span class="when">${fmtTime(e.time)} · block ${e.height}</span><br>${esc(actorLabel(e, inc, guardians))} — ${esc(e.text)}</li>`).join("")}</ul>
    ${open && isGuardian ? `<form id="ack-form" class="row wrap"><input id="ack-msg" maxlength="280" placeholder="On my way · Called 911 · Calling you now" /><button class="btn btn-danger">Answer SOS</button></form>` : ""}
    <div class="row"><a class="btn btn-ghost" target="_blank" rel="noopener" href="${gnowebUrl(`:incident/${inc.id}`)}">Open on gnoweb ↗</a></div>`;
  $("#modal").classList.remove("hidden");
  $("#ack-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await withBusy(e.submitter, async () => {
      await call("Acknowledge", [String(inc.id), $("#ack-msg").value.trim()]);
      toast("Your answer is on chain.");
      await openIncident(inc.id);
      refreshInbox();
    });
  });
}

// ───────────────────────── verify ─────────────────────────

async function verifyFile(file) {
  const out = $("#verify-result");
  out.innerHTML = `<p class="muted">Hashing ${esc(file.name)} (${(file.size / 1048576).toFixed(1)} MB) locally…</p>`;
  const hash = await sha256Hex(await file.arrayBuffer());
  const r = await qjson(`VerifyJSON(${gstr(hash)})`);
  if (r.found) {
    out.innerHTML = `<div class="cert ok"><h2>✅ Authentic — certificate of existence</h2>
      <p>This exact file was sealed on Gno.land at <b>block ${r.height}</b> (${fmtTime(r.time)}). It cannot have been created or edited after that moment.</p>
      <dl class="kv"><dt>SHA-256</dt><dd class="mono small">${hash}</dd><dt>Kind</dt><dd>${esc(r.kind)}</dd>${r.label ? `<dt>Label</dt><dd>${esc(r.label)}</dd>` : ""}
      <dt>Sealed by</dt><dd class="mono small">${esc(r.owner)}</dd>${r.incident ? `<dt>Incident</dt><dd><a href="#" data-open="${r.incident}">#${r.incident}</a></dd>` : `<dt>Context</dt><dd>standalone notarisation</dd>`}</dl>
      <div class="row"><a class="btn btn-ghost" target="_blank" rel="noopener" href="${gnowebUrl(`:verify/${hash}`)}">Public certificate ↗</a></div></div>`;
  } else {
    out.innerHTML = `<div class="cert ko"><h2>Not found</h2>
      <p>No file with this fingerprint is sealed. Either it was never anchored, or <b>it was modified</b> — one changed byte gives a completely different hash.</p>
      <dl class="kv"><dt>SHA-256</dt><dd class="mono small">${hash}</dd></dl>
      <form id="notarize-form" class="row wrap"><input id="n-label" maxlength="64" placeholder="Label (optional)" value="${esc(file.name.slice(0, 64))}" /><button class="btn">Notarize it now</button></form></div>`;
    $("#notarize-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      await withBusy(e.submitter, async () => {
        await call("Notarize", [kindOf(file), hash, $("#n-label").value.trim()]);
        toast("Sealed on chain.");
        verifyFile(file);
      });
    });
  }
}

const kindOf = (f) => (f.type.startsWith("video") ? "video" : f.type.startsWith("audio") ? "audio" : f.type.startsWith("image") ? "photo" : f.type.includes("pdf") || f.type.startsWith("text") ? "document" : "other");

// ───────────────────────── wiring ─────────────────────────

function route() {
  const tab = (location.hash || "#sos").slice(1);
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === "tab-" + tab));
  document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("active", a.dataset.tab === tab));
  refreshAll();
}

async function refreshAll() {
  const tab = (location.hash || "#sos").slice(1);
  try {
    if (tab === "sos") await Promise.all([refreshLive(), refreshWalk()]);
    if (tab === "circle") await refreshCircle();
    if (tab === "board") await refreshBoard();
    if (state.address) await refreshInbox();
  } catch (e) {
    console.warn(e);
  }
}

function renderWallet() {
  const b = $("#connect");
  b.textContent = state.address ? short(state.address) + (state.connected ? "" : " (view)") : "Connect Adena";
}

function bind() {
  setupSosButton();
  $("#connect").addEventListener("click", () => connect().catch((e) => toast(e.message, true)));
  $("#rec-stop").addEventListener("click", () => stopRecording(true));
  $("#live-safe").addEventListener("click", (e) => withBusy(e.target, async () => {
    await stopRecording(true);
    await call("MarkSafe", [state.liveId, "I'm safe"]);
    toast("Marked safe. Your guardians can see it.");
    await refreshLive();
  }));
  $("#live-reveal").addEventListener("click", (e) => withBusy(e.target, async () => {
    const inc = await qjson(`IncidentJSON(${gstr(state.liveId)})`);
    const s = secrets.get(inc.location_commit);
    if (!s) throw new Error("the location secret is not on this device");
    if (!confirm(`Publish ${s.lat}, ${s.lon} on chain? This cannot be undone.`)) return;
    await call("RevealLocation", [state.liveId, s.lat, s.lon, s.salt]);
    toast("Location revealed and verified on chain.");
    await refreshLive();
  }));
  $("#walk-form").addEventListener("submit", (e) => {
    e.preventDefault();
    withBusy(e.submitter, () => startWalk(Number($("#walk-min").value), $("#walk-note").value.trim()));
  });
  $("#walk-in").addEventListener("click", (e) => withBusy(e.target, async () => {
    await call("CheckIn", ["Arrived safely"]);
    toast("Checked in. Your guardians can see you arrived.");
    await refreshWalk();
  }));
  $("#walk-ext").addEventListener("click", (e) => withBusy(e.target, async () => {
    await call("ExtendWalk", [10]);
    toast("10 more minutes.");
    await refreshWalk();
  }));
  $("#alias-form").addEventListener("submit", (e) => { e.preventDefault(); withBusy(e.submitter, async () => { await call("SetAlias", [$("#alias").value.trim()]); toast("Saved."); refreshCircle(); }); });
  $("#guardian-form").addEventListener("submit", (e) => {
    e.preventDefault();
    withBusy(e.submitter, async () => {
      await call("AddGuardian", [$("#g-addr").value.trim(), $("#g-label").value.trim()]);
      $("#g-addr").value = $("#g-label").value = "";
      toast("Guardian added.");
      refreshCircle();
    });
  });
  $("#relayer-form").addEventListener("submit", (e) => { e.preventDefault(); withBusy(e.submitter, async () => { await call("SetRelayer", [$("#relayer").value.trim()]); toast("Relayer authorised."); refreshCircle(); }); });
  document.addEventListener("click", (e) => {
    const rm = e.target.closest("[data-remove]");
    if (rm) withBusy(rm, async () => { await call("RemoveGuardian", [rm.dataset.remove]); toast("Removed."); refreshCircle(); });
    const esc8 = e.target.closest("[data-escalate]");
    if (esc8) withBusy(esc8, async () => {
      if (!confirm("Raise an SOS for this person now? Everyone in their circle will see it.")) return;
      await call("EscalateWalk", [esc8.dataset.escalate]);
      toast("SOS raised. Their circle has been alerted.");
      const inbox = await qjson(`InboxJSON(${gstr(state.address)})`);
      await refreshInbox();
      if (inbox[0]) openIncident(inbox[0].id);
    });
    const op = e.target.closest("[data-open]");
    if (op) { e.preventDefault(); openIncident(op.dataset.open).catch((err) => toast(err.message, true)); }
  });
  $("#modal-x").addEventListener("click", () => $("#modal").classList.add("hidden"));
  $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") $("#modal").classList.add("hidden"); });
  $("#notif").addEventListener("click", async () => { const p = await Notification.requestPermission(); toast(p === "granted" ? "Notifications on." : "Notifications blocked.", p !== "granted"); });
  const drop = $("#drop");
  $("#file").addEventListener("change", (e) => e.target.files[0] && verifyFile(e.target.files[0]).catch((err) => toast(err.message, true)));
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => e.dataTransfer.files[0] && verifyFile(e.dataTransfer.files[0]).catch((err) => toast(err.message, true)));
  window.addEventListener("hashchange", route);
  window.adena?.On?.("changedAccount", () => connect().catch(() => {}));
}

async function withBusy(el, fn) {
  if (el) el.disabled = true;
  try { await fn(); } catch (e) { toast(e.message, true); } finally { if (el) el.disabled = false; }
}

// ───────────────────────── utils ─────────────────────────

function b64(s) { return btoa(String.fromCharCode(...new TextEncoder().encode(s))); }
function unb64(s) { return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
function short(a) { return a ? a.slice(0, 6) + "…" + a.slice(-4) : ""; }
function fmtTime(unix) { return new Date(unix * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }); }
function firstLine(s) { const m = /(?:panic|Msg Traces:[\s\S]*?-)\s*([^\n]+)/.exec(s || ""); return (m ? m[1] : (s || "").split("\n")[0]).trim(); }
function cleanErr(s) { const m = /panic: ([^\n]+)/.exec(s); return m ? m[1] : s; }
function statusLabel(s) { return { active: "SOS active", help_coming: "Help on the way", safe: "Safe" }[s] || s; }
function actorLabel(e, inc, guardians = []) {
  if (e.actor === inc.owner) return inc.alias || short(inc.owner);
  const g = guardians.find((x) => x.address === e.actor);
  if (g) return `Guardian ${g.label || short(e.actor)}`;
  return e.kind === "ack" ? "Guardian " + short(e.actor) : "Relayer " + short(e.actor);
}
function gnowebUrl(sub) { return `${CONFIG.gnoweb}${CONFIG.pkgPath.replace(/^gno\.land/, "")}${sub}`; }
function notify(title, body) {
  navigator.vibrate?.([300, 100, 300]);
  toast(title);
  if (window.Notification?.permission === "granted") new Notification(title, { body, icon: "icon.svg" });
}
let toastTimer;
function toast(msg, err = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast" + (err ? " err" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 4500);
}

// ───────────────────────── boot ─────────────────────────

$("#net").textContent = CONFIG.chainId;
$("#realm-link").href = gnowebUrl("");
renderWallet();
bind();
route();
setInterval(refreshAll, CONFIG.pollMs);
setInterval(tickWalk, 1000);
