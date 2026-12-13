const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const { sealLocation } = require("../src/server");

test("sealLocation builds the same preimage as the Gno evidence package", () => {
  const s = sealLocation(194326077, -991332080);
  assert.equal(s.lat, "19.4326077");
  assert.equal(s.lon, "-99.1332080");
  assert.ok(s.salt.length >= 16);
  const expect = crypto.createHash("sha256").update(`gibbor-loc:v1|${s.lat}|${s.lon}|${s.salt}`).digest("hex");
  assert.equal(s.commit, expect);
});

test("sealLocation skips missing positions", () => {
  assert.equal(sealLocation(0, 0), null);
  assert.equal(sealLocation(NaN, 1), null);
});
