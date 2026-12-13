package evidence

import "testing"

func TestIsSHA256Hex(t *testing.T) {
	good := "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
	if !IsSHA256Hex(good) {
		t.Fatal("expected valid digest")
	}
	bad := []string{
		"",
		"abc",
		good[:63],
		good + "0",
		"E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855",
		"g3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
	}
	for _, b := range bad {
		if IsSHA256Hex(b) {
			t.Fatalf("expected invalid digest: %q", b)
		}
	}
}

func TestNormalizeHash(t *testing.T) {
	want := "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
	inputs := []string{
		want,
		"  " + want + "\n",
		"0x" + want,
		"sha256:" + want,
		"E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855",
	}
	for _, in := range inputs {
		got, ok := NormalizeHash(in)
		if !ok || got != want {
			t.Fatalf("NormalizeHash(%q) = %q, %v", in, got, ok)
		}
	}
	if _, ok := NormalizeHash("not a hash"); ok {
		t.Fatal("expected failure")
	}
}

func TestHashString(t *testing.T) {
	// sha256("") is a well known vector.
	if got := HashString(""); got != "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" {
		t.Fatalf("unexpected sha256(\"\"): %s", got)
	}
	// sha256("abc")
	if got := HashString("abc"); got != "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" {
		t.Fatalf("unexpected sha256(\"abc\"): %s", got)
	}
}

func TestValidCoordinates(t *testing.T) {
	ok := [][2]string{
		{"19.4326077", "-99.1332080"},
		{"0", "0"},
		{"-90", "180"},
		{"+45.5", "-73.56"},
	}
	for _, c := range ok {
		if !ValidCoordinates(c[0], c[1]) {
			t.Fatalf("expected valid: %v", c)
		}
	}
	bad := [][2]string{
		{"", "0"},
		{"91", "0"},
		{"0", "-180.0000001"},
		{"1e1", "0"},
		{"NaN", "0"},
		{"12.", "0"},
		{"1.12345678", "0"},
		{" 1", "0"},
		{"1..2", "0"},
	}
	for _, c := range bad {
		if ValidCoordinates(c[0], c[1]) {
			t.Fatalf("expected invalid: %v", c)
		}
	}
}

func TestCommitAndVerifyLocation(t *testing.T) {
	salt := "k9Qz7-pX2mL0vB4w"
	c := CommitLocation("19.4326077", "-99.1332080", salt)
	if !IsSHA256Hex(c) {
		t.Fatal("commitment must be a digest")
	}
	if c != HashString("gibbor-loc:v1|19.4326077|-99.1332080|"+salt) {
		t.Fatal("commitment must hash the documented preimage")
	}
	if !VerifyLocation(c, "19.4326077", "-99.1332080", salt) {
		t.Fatal("expected the commitment to open")
	}
	if !VerifyLocation("0x"+c, "19.4326077", "-99.1332080", salt) {
		t.Fatal("expected prefixed commitment to open")
	}
	if VerifyLocation(c, "19.4326078", "-99.1332080", salt) {
		t.Fatal("wrong latitude must not verify")
	}
	if VerifyLocation(c, "19.4326077", "-99.1332080", salt+"x") {
		t.Fatal("wrong salt must not verify")
	}
	if VerifyLocation("nope", "19.4326077", "-99.1332080", salt) {
		t.Fatal("garbage commitment must not verify")
	}
}

func TestCommitLocationRejectsWeakSalt(t *testing.T) {
	defer func() {
		if r := recover(); r == nil {
			t.Fatal("expected panic for short salt")
		}
	}()
	CommitLocation("1", "1", "short")
}

func TestValidSalt(t *testing.T) {
	if ValidSalt("aaaaaaaaaaaaaaa") { // 15
		t.Fatal("15 chars is too short")
	}
	if !ValidSalt("aaaaaaaaaaaaaaaa") { // 16
		t.Fatal("16 chars is fine")
	}
	if ValidSalt("aaaaaaaa|aaaaaaaa") {
		t.Fatal("separator must be rejected")
	}
	if ValidSalt("aaaaaaaa aaaaaaaa") {
		t.Fatal("spaces must be rejected")
	}
}

func TestKinds(t *testing.T) {
	for _, k := range Kinds() {
		if !IsValidKind(k) {
			t.Fatalf("kind %q should be valid", k)
		}
		if KindIcon(k) == "" {
			t.Fatal("icon expected")
		}
	}
	if IsValidKind("selfie") {
		t.Fatal("unexpected kind accepted")
	}
	ks := Kinds()
	ks[0] = "mutated"
	if !IsValidKind(KindAudio) {
		t.Fatal("Kinds() must return a copy")
	}
}

func TestDisplayHelpers(t *testing.T) {
	h := "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
	if got := ShortHash(h); got != "e3b0c4…b855" {
		t.Fatalf("ShortHash: %s", got)
	}
	if got := ShortAddr("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"); got != "g1jg8m…sqf5" {
		t.Fatalf("ShortAddr: %s", got)
	}
	if got := Truncate("héllo wörld", 5); got != "héllo…" {
		t.Fatalf("Truncate: %s", got)
	}
	if RuneLen("ñandú") != 5 {
		t.Fatal("RuneLen")
	}
}
