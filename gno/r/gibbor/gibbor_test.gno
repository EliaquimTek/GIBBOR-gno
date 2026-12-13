package gibbor

import (
	"strings"
	"testing"

	"gno.land/p/dev/evidence"
	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

var (
	alice   = testutils.TestAddress("alice")   // protected person
	bob     = testutils.TestAddress("bob")     // guardian
	carol   = testutils.TestAddress("carol")   // stranger
	device  = testutils.TestAddress("device")  // alice's phone / ESP32 relayer
	mallory = testutils.TestAddress("mallory") // attacker

	videoHash = evidence.HashString("video bytes")
	audioHash = evidence.HashString("audio bytes")
	salt      = "s3cr3t-salt-0123456789"
)

func reset() {
	users = avl.NewTree()
	incidents = avl.NewTree()
	anchors = avl.NewTree()
	protecting = avl.NewTree()
	lastIncidentID = 0
	openIncidents = 0
	totalResponses = 0
	walks = avl.NewTree()
	openWalks = avl.NewTree()
	lastWalkID = 0
	walkArrivals = 0
	walkEscalations = 0
}

func TestFullEmergencyFlow(cur realm, t *testing.T) {
	reset()

	testing.SetRealm(testing.NewUserRealm(alice))
	SetAlias(cross(cur), "Alice")
	AddGuardian(cross(cur), bob, "Big brother")

	commit := evidence.CommitLocation("19.4326077", "-99.1332080", salt)
	id := TriggerSOS(cross(cur), commit, "walking home from campus")
	if id != "1" {
		t.Fatalf("expected id 1, got %s", id)
	}
	inc, _ := getIncident(1)
	if inc.Status != StatusActive || inc.LocationCommit != commit {
		t.Fatal("incident not stored correctly")
	}
	if total, open, _, _, _ := Stats(); total != 1 || open != 1 {
		t.Fatal("stats not updated")
	}

	// bob sees it in his inbox
	if got := inboxFor(bob, true); len(got) != 1 || got[0].ID != 1 {
		t.Fatal("guardian inbox should contain the SOS")
	}

	// evidence
	AttachEvidence(cross(cur), id, "video", videoHash, "rear camera")
	AttachEvidence(cross(cur), "#1", "audio", strings.ToUpper(audioHash), "")
	if !IsAnchored(videoHash) || !IsAnchored(audioHash) {
		t.Fatal("evidence should be anchored")
	}
	if len(inc.Evidence) != 2 {
		t.Fatal("incident should list 2 files")
	}

	// guardian answers
	testing.SetRealm(testing.NewUserRealm(bob))
	Acknowledge(cross(cur), id, "On my way, 5 min")
	if inc.Status != StatusAcknowledged || len(inc.Responders) != 1 {
		t.Fatal("ack not recorded")
	}
	Acknowledge(cross(cur), id, "Here now")
	if len(inc.Responders) != 1 {
		t.Fatal("responders must be distinct")
	}

	// alice reveals her location and closes the incident
	testing.SetRealm(testing.NewUserRealm(alice))
	RevealLocation(cross(cur), id, "19.4326077", "-99.1332080", salt)
	if !inc.LocationRevealed() {
		t.Fatal("location should be revealed")
	}
	MarkSafe(cross(cur), id, "")
	if inc.Status != StatusSafe || inc.Resolved.IsZero() {
		t.Fatal("incident should be safe")
	}
	if _, open, _, _, _ := Stats(); open != 0 {
		t.Fatal("open counter should be back to 0")
	}
	u, _ := getUser(alice)
	if u.Active != 0 {
		t.Fatal("user active counter should be 0")
	}
	if len(inboxFor(bob, true)) != 0 {
		t.Fatal("closed incident must leave the open inbox")
	}
	// timeline: sos, 2 evidence, 2 acks, location, safe
	if len(inc.Timeline) != 7 {
		t.Fatalf("expected 7 timeline entries, got %d", len(inc.Timeline))
	}
}

func TestAccessControl(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	AddGuardian(cross(cur), bob, "")
	id := TriggerSOS(cross(cur), "", "")

	testing.SetRealm(testing.NewUserRealm(carol))
	uassert.AbortsContains(t, cur, "only a guardian", func() { Acknowledge(cross(cur), id, "hi") })
	uassert.AbortsContains(t, cur, "not the authorised relayer", func() { MarkSafe(cross(cur), id, "") })
	uassert.AbortsContains(t, cur, "not the authorised relayer", func() { AttachEvidence(cross(cur), id, "video", videoHash, "") })
	uassert.AbortsContains(t, cur, "not the authorised relayer", func() { TriggerSOSFor(cross(cur), alice, "", "fake") })

	// a guardian can answer but can never silence the SOS
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "not the authorised relayer", func() { MarkSafe(cross(cur), id, "") })

	// alice removes bob: he can no longer answer
	testing.SetRealm(testing.NewUserRealm(alice))
	RemoveGuardian(cross(cur), bob)
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "only a guardian", func() { Acknowledge(cross(cur), id, "hi") })
	if len(inboxFor(bob, true)) != 0 {
		t.Fatal("removed guardian must not see the SOS")
	}
}

func TestRelayer(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	AddGuardian(cross(cur), bob, "")
	SetRelayer(cross(cur), device)

	testing.SetRealm(testing.NewUserRealm(device))
	id := TriggerSOSFor(cross(cur), alice, "", "ESP32 button")
	inc, _ := getIncident(1)
	if inc.Owner != alice {
		t.Fatal("relayed incident must belong to alice")
	}
	AttachEvidence(cross(cur), id, "video", videoHash, "")
	ev, _ := getEvidence(videoHash)
	if ev.Owner != alice || ev.Submitter != device {
		t.Fatal("relayed evidence must keep owner and submitter")
	}
	// relayer cannot touch guardians of alice (it acts as itself there)
	AddGuardian(cross(cur), mallory, "")
	if IsGuardianOf(alice, mallory) {
		t.Fatal("relayer must not be able to add guardians to alice")
	}
	MarkSafe(cross(cur), id, "false alarm")

	// revoke
	testing.SetRealm(testing.NewUserRealm(alice))
	ClearRelayer(cross(cur))
	testing.SetRealm(testing.NewUserRealm(device))
	uassert.AbortsContains(t, cur, "not the authorised relayer", func() { TriggerSOSFor(cross(cur), alice, "", "") })
}

func TestValidation(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "own guardian", func() { AddGuardian(cross(cur), alice, "") })
	uassert.AbortsContains(t, cur, "invalid guardian", func() { AddGuardian(cross(cur), address("nope"), "") })
	AddGuardian(cross(cur), bob, "")
	uassert.AbortsContains(t, cur, "already a guardian", func() { AddGuardian(cross(cur), bob, "") })
	uassert.AbortsContains(t, cur, "too long", func() { SetAlias(cross(cur), strings.Repeat("a", MaxAliasLen+1)) })
	uassert.AbortsContains(t, cur, "control characters", func() { SetAlias(cross(cur), "a\nb") })
	uassert.AbortsContains(t, cur, "locationCommit", func() { TriggerSOS(cross(cur), "not-a-hash", "") })

	id := TriggerSOS(cross(cur), "", "")
	uassert.AbortsContains(t, cur, "kind must be", func() { AttachEvidence(cross(cur), id, "selfie", videoHash, "") })
	uassert.AbortsContains(t, cur, "hash must be", func() { AttachEvidence(cross(cur), id, "video", "xyz", "") })
	uassert.AbortsContains(t, cur, "invalid incident id", func() { AttachEvidence(cross(cur), "abc", "video", videoHash, "") })
	uassert.AbortsContains(t, cur, "incident not found", func() { AttachEvidence(cross(cur), "99", "video", videoHash, "") })
	uassert.AbortsContains(t, cur, "no sealed location", func() { RevealLocation(cross(cur), id, "1", "1", salt) })

	AttachEvidence(cross(cur), id, "video", videoHash, "")
	uassert.AbortsContains(t, cur, "already anchored", func() { Notarize(cross(cur), "video", videoHash, "") })

	// active limit
	TriggerSOS(cross(cur), "", "")
	TriggerSOS(cross(cur), "", "")
	uassert.AbortsContains(t, cur, "too many open incidents", func() { TriggerSOS(cross(cur), "", "") })
	MarkSafe(cross(cur), id, "")
	uassert.AbortsContains(t, cur, "already marked safe", func() { MarkSafe(cross(cur), id, "") })
	TriggerSOS(cross(cur), "", "") // a slot is free again

	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "already closed", func() { Acknowledge(cross(cur), id, "") })
}

func TestRevealLocationMustMatch(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	commit := evidence.CommitLocation("40.7128", "-74.0060", salt)
	id := TriggerSOS(cross(cur), commit, "")
	uassert.AbortsContains(t, cur, "do not match", func() { RevealLocation(cross(cur), id, "40.7129", "-74.0060", salt) })
	uassert.AbortsContains(t, cur, "do not match", func() { RevealLocation(cross(cur), id, "40.7128", "-74.0060", "wrong-salt-0000000") })
	RevealLocation(cross(cur), id, "40.7128", "-74.0060", salt)
	uassert.AbortsContains(t, cur, "already revealed", func() { RevealLocation(cross(cur), id, "40.7128", "-74.0060", salt) })
}

func TestNotarizeAndVerify(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(carol))
	Notarize(cross(cur), "document", "0x"+videoHash, "contract v1")
	if !IsAnchored(videoHash) {
		t.Fatal("notarized hash must be anchored")
	}
	h, _, found := AnchoredAt(videoHash)
	if !found || h != currentHeight() {
		t.Fatal("AnchoredAt mismatch")
	}
	js := VerifyJSON(videoHash)
	if !strings.Contains(js, `"found":true`) || !strings.Contains(js, `"label":"contract v1"`) || !strings.Contains(js, `"incident":0`) {
		t.Fatalf("unexpected VerifyJSON: %s", js)
	}
	if VerifyJSON(audioHash) != `{"found":false}` {
		t.Fatal("unknown hash must not be found")
	}
	u, _ := getUser(carol)
	if u.Notarized != 1 {
		t.Fatal("notarized counter")
	}
}

func TestJSONQueries(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	SetAlias(cross(cur), `Al "the" \ one`)
	AddGuardian(cross(cur), bob, "bro")
	id := TriggerSOS(cross(cur), "", "taxi plate ABC-123")
	AttachEvidence(cross(cur), id, "photo", videoHash, "")

	js := IncidentJSON(id)
	for _, want := range []string{`"found":true`, `"id":1`, `"status":"active"`, `"note":"taxi plate ABC-123"`, `"alias":"Al \"the\" \\ one"`, `"timeline":[`, `"evidence":[{`} {
		if !strings.Contains(js, want) {
			t.Fatalf("IncidentJSON missing %s in %s", want, js)
		}
	}
	if IncidentJSON("42") != `{"found":false}` {
		t.Fatal("missing incident")
	}
	us := UserJSON(alice)
	if !strings.Contains(us, `"guardians":[{"address":"`+bob.String()) || !strings.Contains(us, `"incidents":[{"id":1`) {
		t.Fatalf("UserJSON: %s", us)
	}
	bs := UserJSON(bob)
	if !strings.Contains(bs, `"found":false`) || !strings.Contains(bs, `"protecting":["`+alice.String()+`"]`) {
		t.Fatalf("UserJSON(bob): %s", bs)
	}
	if ib := InboxJSON(bob); !strings.HasPrefix(ib, `[{"id":1`) {
		t.Fatalf("InboxJSON: %s", ib)
	}
	if rj := RecentJSON(5); !strings.HasPrefix(rj, `[{"id":1`) {
		t.Fatalf("RecentJSON: %s", rj)
	}
	if !strings.Contains(StatsJSON(), `"incidents":1`) {
		t.Fatal("StatsJSON")
	}
}

func TestQuote(t *testing.T) {
	if got := quote("a\"b\\c\n\x01é"); got != `"a\"b\\c\n\u0001é"` {
		t.Fatalf("quote: %s", got)
	}
}

func TestRender(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	SetAlias(cross(cur), "Alice <script>")
	AddGuardian(cross(cur), bob, "bro | pipe")
	commit := evidence.CommitLocation("19.43", "-99.13", salt)
	id := TriggerSOS(cross(cur), commit, "# heading injection [x](javascript:alert(1))")
	AttachEvidence(cross(cur), id, "video", videoHash, "cam")

	home := Render("")
	for _, want := range []string{"Gibbor", "Live board", "#1", "SOS active"} {
		if !strings.Contains(home, want) {
			t.Fatalf("home missing %q", want)
		}
	}

	page := Render("incident/1")
	if !strings.Contains(page, "Incident #1") || !strings.Contains(page, "exec=\"Acknowledge\"") {
		t.Fatal("incident page")
	}
	if strings.Contains(page, "\n# heading injection") {
		t.Fatal("note must be sanitised")
	}
	if strings.Contains(page, "<script>") {
		t.Fatal("alias must be sanitised")
	}
	if !strings.Contains(page, "sealed") {
		t.Fatal("location should show as sealed")
	}

	if v := Render("verify/" + videoHash); !strings.Contains(v, "Authentic") {
		t.Fatal("verify page should certify")
	}
	if v := Render("verify?hash=" + videoHash); !strings.Contains(v, "Authentic") {
		t.Fatal("verify form path should certify")
	}
	if v := Render("verify/" + audioHash); !strings.Contains(v, "Not found") {
		t.Fatal("verify page should say not found")
	}
	if v := Render("verify/zz"); !strings.Contains(v, "not a SHA-256") {
		t.Fatal("verify page should reject garbage")
	}
	if u := Render("me?address=" + alice.String()); !strings.Contains(u, "Guardians") {
		t.Fatal("profile page")
	}
	if u := Render("user/not-an-address"); !strings.Contains(u, "valid g1") {
		t.Fatal("bad address")
	}
	if ib := Render("inbox/" + bob.String()); !strings.Contains(ib, "1 open SOS") {
		t.Fatal("inbox page")
	}
	if b := Render("build"); !strings.Contains(b, "IsAnchored") {
		t.Fatal("build page")
	}
	if nf := Render("nope"); !strings.Contains(nf, "does not exist") {
		t.Fatal("404")
	}

	testing.SetRealm(testing.NewUserRealm(alice))
	RevealLocation(cross(cur), id, "19.43", "-99.13", salt)
	MarkSafe(cross(cur), id, "")
	page = Render("incident/1")
	if !strings.Contains(page, "openstreetmap") || !strings.Contains(page, "Safe") {
		t.Fatal("revealed + safe incident page")
	}
}
