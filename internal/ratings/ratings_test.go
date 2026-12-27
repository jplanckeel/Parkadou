package ratings

import (
	"fmt"
	"path/filepath"
	"testing"
)

func TestRatings(t *testing.T) {
	path := filepath.Join(t.TempDir(), "r.json")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	voter := func(i int) string { return fmt.Sprintf("00000000-0000-0000-0000-%012d", i) }
	for i := range 4 {
		s.Set("ride", voter(i), 4)
	}
	s.Set("ride", voter(0), 4) // un seul vote par appareil
	if len(s.All()) != 0 {
		t.Error("rien avant 5 votes")
	}
	s.Set("ride", voter(4), 5)
	if err := s.Flush(); err != nil {
		t.Fatal(err)
	}
	again, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if v := again.All()["ride"]; v.Count != 5 || v.Avg != 4.2 {
		t.Errorf("moyenne : %+v", v)
	}
	again.Set("ride", voter(4), 0)
	if len(again.All()) != 0 {
		t.Error("vote non retiré")
	}
	if s.Set("ride", "x", 3) != ErrVoter || s.Set("ride", voter(1), 6) != ErrStars {
		t.Error("saisie non vérifiée")
	}
}
