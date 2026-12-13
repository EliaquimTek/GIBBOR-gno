// Thin wrapper around the official gnokey CLI (signing) and the RPC (reads).
// gnokey keeps the relayer key in its own keybase: this process never sees it.
const { execFile } = require("node:child_process");
const cfg = require("./config");

function gnokeyCall(func, args) {
  const argv = [
    "maketx", "call",
    "-pkgpath", cfg.pkgPath,
    "-func", func,
    ...args.flatMap((a) => ["-args", String(a)]),
    "-gas-fee", cfg.gasFee,
    "-gas-wanted", String(cfg.gasWanted),
    "-max-deposit", cfg.maxDeposit,
    "-broadcast",
    "-chainid", cfg.chainId,
    "-remote", cfg.rpc,
    "-insecure-password-stdin",
  ];
  if (cfg.gnokeyHome) argv.push("-home", cfg.gnokeyHome);
  argv.push(cfg.relayerKey);

  return new Promise((resolve, reject) => {
    const child = execFile(cfg.gnokey, argv, { timeout: 60_000 }, (err, stdout, stderr) => {
      const out = `${stdout}\n${stderr}`;
      if (err || !/OK!/.test(out)) {
        const m = /panic: ([^\n]+)/.exec(out) || /(?:Error|ERROR)[^\n]*: ([^\n]+)/.exec(out);
        return reject(Object.assign(new Error(m ? m[1].trim() : (err && err.message) || "gnokey failed"), { status: 502, body: out.slice(-1200) }));
      }
      const hash = (/TX HASH:\s+(\S+)/.exec(out) || [])[1] || "";
      const height = Number((/HEIGHT:\s+(\d+)/.exec(out) || [])[1] || 0);
      const data = (/DATA:\s+([^\n]*)/.exec(out) || [])[1] || "";
      resolve({ hash, height, data });
    });
    child.stdin.end(`${cfg.relayerPassword}\n`);
  });
}

async function qjson(expr) {
  const body = {
    jsonrpc: "2.0", id: 1, method: "abci_query",
    params: { path: "vm/qeval_json", data: Buffer.from(`${cfg.pkgPath}.${expr}`).toString("base64") },
  };
  const res = await fetch(cfg.rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const rb = (await res.json())?.result?.response?.ResponseBase;
  if (!rb || rb.Error) throw new Error("query failed: " + (rb?.Log || "").split("\n")[0]);
  const out = JSON.parse(Buffer.from(rb.Data, "base64").toString("utf8"));
  return JSON.parse(out.results[0].V.value);
}

const gstr = (s) => JSON.stringify(String(s));

function explorerLink(id) {
  return `${cfg.gnoweb}${cfg.pkgPath.replace(/^gno\.land/, "")}:incident/${id}`;
}

module.exports = { gnokeyCall, qjson, gstr, explorerLink };
