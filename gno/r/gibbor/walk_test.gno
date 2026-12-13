package gibbor

import (
	"strings"
	"testing"

	"gno.land/p/dev/evidence"
	"gno.land/p/nt/uassert/v0"
)

// blocksFor returns how many 5-second test blocks cover the given minutes.
func blocksFor(minutes int64) int64 { return minutes*12 + 1 }

func TestSafeWalkArrived(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	AddGuardian(cross(cur), bob, "Brother")

	id := StartWalk(cross(cur), 20, "", "walking home from the library")
	uassert.Equal(t, "1", id)
	w, ok := currentWalk(alice)
	uassert.True(t, ok)
	uassert.Equal(t, "on_the_way", w.State())

	// bob is watching it, not overdue
	watch := watchFor(bob)
	uassert.Equal(t, 1, len(watch))
	uassert.False(t, watch[0].IsOverdue())

	// a second walk cannot start while one is running
	uassert.AbortsWithMessage(t, cur, "you already have a safe walk running: check in or extend it", func() {
		StartWalk(cross(cur), 10, "", "")
	})

	testing.SkipHeights(blocksFor(5))
	CheckIn(cross(cur), "")
	uassert.Equal(t, WalkArrived, w.State())
	uassert.Equal(t, "Arrived safely", w.EndNote)
	_, running := currentWalk(alice)
	uassert.False(t, running)

	total, run, arrived, escalated := WalkStats()
	uassert.Equal(t, 1, total)
	uassert.Equal(t, 0, run)
	uassert.Equal(t, 1, arrived)
	uassert.Equal(t, 0, escalated)

	// nothing to check in any more
	uassert.AbortsWithMessage(t, cur, "no safe walk running for this person", func() {
		CheckIn(cross(cur), "")
	})
}

func TestSafeWalkEscalation(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	SetAlias(cross(cur), "Alice")
	AddGuardian(cross(cur), bob, "Brother")
	commit := evidence.CommitLocation("19.4326077", "-99.1332080", salt)
	StartWalk(cross(cur), 15, commit, "taxi from the airport, plate ABC-123")

	// too early: nobody can escalate
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "this walk is not overdue yet", func() {
		EscalateWalk(cross(cur), alice)
	})

	testing.SkipHeights(blocksFor(16))
	w, _ := currentWalk(alice)
	uassert.True(t, w.IsOverdue())
	uassert.Equal(t, "overdue", w.State())

	// a stranger cannot escalate
	testing.SetRealm(testing.NewUserRealm(carol))
	uassert.AbortsContains(t, cur, "only a guardian of this person", func() {
		EscalateWalk(cross(cur), alice)
	})

	// the guardian escalates: a real SOS is opened for alice
	testing.SetRealm(testing.NewUserRealm(bob))
	id := EscalateWalk(cross(cur), alice)
	uassert.Equal(t, "1", id)
	inc, found := getIncident(1)
	uassert.True(t, found)
	uassert.True(t, inc.Owner == alice)
	uassert.True(t, inc.Status == StatusActive)
	uassert.Equal(t, commit, inc.LocationCommit)
	uassert.True(t, strings.HasPrefix(inc.Note, "Missed safe-walk check-in: taxi"))
	uassert.True(t, strings.Contains(inc.Timeline[0].Text, "missed safe-walk check-in"))
	uassert.Equal(t, WalkEscalated, w.State())
	uassert.True(t, w.Incident == 1)

	uassert.True(t, strings.Contains(Render("incident/1"), "missed check-in"))

	// the SOS shows up in bob's inbox and the walk left the watch list
	uassert.Equal(t, 1, len(inboxFor(bob, true)))
	uassert.Equal(t, 0, len(watchFor(bob)))

	// alice can still reveal the sealed starting point on the new incident
	testing.SetRealm(testing.NewUserRealm(alice))
	RevealLocation(cross(cur), id, "19.4326077", "-99.1332080", salt)
	uassert.True(t, inc.LocationRevealed())

	// and close it
	MarkSafe(cross(cur), id, "Phone died, I'm fine")
	_, _, _, escalated := WalkStats()
	uassert.Equal(t, 1, escalated)
}

func TestSafeWalkExtendAndRelayer(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	AddGuardian(cross(cur), bob, "")
	SetRelayer(cross(cur), device)

	// the phone starts the walk for alice
	testing.SetRealm(testing.NewUserRealm(device))
	StartWalkFor(cross(cur), alice, 10, "", "")
	w, _ := currentWalk(alice)
	due := w.Due

	// mallory is not alice's relayer
	testing.SetRealm(testing.NewUserRealm(mallory))
	uassert.AbortsWithMessage(t, cur, "caller is not the authorised relayer of this user", func() {
		StartWalkFor(cross(cur), alice, 10, "", "")
	})

	// alice extends by 10 minutes
	testing.SetRealm(testing.NewUserRealm(alice))
	ExtendWalk(cross(cur), 10)
	uassert.Equal(t, 1, w.Extensions)
	uassert.True(t, w.Due.After(due))

	// limits
	uassert.AbortsContains(t, cur, "minutes must be between", func() { ExtendWalk(cross(cur), 0) })
	uassert.AbortsContains(t, cur, "cannot last more than 8 hours", func() {
		for i := 0; i < 3; i++ {
			ExtendWalk(cross(cur), 240)
		}
	})

	// 15 minutes in, the walk is not overdue thanks to the extension
	testing.SkipHeights(blocksFor(15))
	uassert.False(t, w.IsOverdue())

	// the relayer checks in for alice
	testing.SetRealm(testing.NewUserRealm(device))
	CheckInFor(cross(cur), alice, "Home")
	uassert.Equal(t, WalkArrived, w.State())
	uassert.True(t, w.EndedBy == device)
}

func TestSafeWalkValidation(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "minutes must be between 5 and 240", func() { StartWalk(cross(cur), 4, "", "") })
	uassert.AbortsContains(t, cur, "minutes must be between 5 and 240", func() { StartWalk(cross(cur), 241, "", "") })
	uassert.AbortsContains(t, cur, "locationCommit must be a sha256", func() { StartWalk(cross(cur), 10, "nope", "") })
	uassert.AbortsContains(t, cur, "no safe walk running", func() { ExtendWalk(cross(cur), 5) })
}

func TestSafeWalkQueriesAndRender(cur realm, t *testing.T) {
	reset()
	testing.SetRealm(testing.NewUserRealm(alice))
	SetAlias(cross(cur), "Alice")
	AddGuardian(cross(cur), bob, "Brother")
	StartWalk(cross(cur), 10, "", "night shift <b>done</b>")

	uj := UserJSON(alice)
	uassert.True(t, strings.Contains(uj, `"walk":{"id":1`))
	uassert.True(t, strings.Contains(uj, `"state":"on_the_way"`))
	uassert.True(t, strings.Contains(WatchJSON(bob), `"owner":"`+alice.String()+`"`))
	uassert.True(t, strings.Contains(WalkJSON("1"), `"found":true`))
	uassert.Equal(t, `{"found":false}`, WalkJSON("99"))
	uassert.True(t, strings.Contains(StatsJSON(), `"walks_running":1`))

	home := Render("")
	uassert.True(t, strings.Contains(home, "Safe walks"))
	uassert.True(t, strings.Contains(home, "🔵 On the way"))
	uassert.False(t, strings.Contains(home, "<b>done</b>"), "notes must be sanitised")

	page := Render("walk/1")
	uassert.True(t, strings.Contains(page, "Safe walk #1"))
	uassert.True(t, strings.Contains(page, `exec="EscalateWalk"`))

	testing.SkipHeights(blocksFor(11))
	inbox := Render("inbox/" + bob.String())
	uassert.True(t, strings.Contains(inbox, "Alice missed a check-in"))
	uassert.True(t, strings.Contains(Render("user/"+alice.String()), "Missed check-in"))
	uassert.True(t, strings.Contains(UserJSON(alice), `"state":"overdue"`))
}
