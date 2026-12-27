package share

import (
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"
	"time"
)

func TestLifecycle(t *testing.T) {
	s := New(t.TempDir())
	id, token, rev, err := s.Create(json.RawMessage(`{"days":[]}`))
	if err != nil || rev != 1 || len(id) != 22 {
		t.Fatal(id, rev, err)
	}
	if b, _ := os.ReadFile(s.path(id)); strings.Contains(string(b), token) {
		t.Error("le jeton ne doit pas être enregistré")
	}
	trip := json.RawMessage(`{"days":[{"id":"1"}]}`)
	if _, err := s.Update(id, "faux", trip, 1); !errors.Is(err, ErrToken) {
		t.Error("jeton faux accepté", err)
	}
	if sh, err := s.Update(id, token, trip, 1); err != nil || sh.Rev != 2 {
		t.Fatal(sh, err)
	}
	if sh, err := s.Update(id, token, trip, 1); !errors.Is(err, ErrConflict) || sh.Rev != 2 || string(sh.Trip) != `{"days":[{"id":"1"}]}` {
		t.Error("conflit attendu", sh, err)
	}
	for _, bad := range []string{`[]`, `{}`, `{"days":{}}`, `"x"`, ``} {
		if _, _, _, err := s.Create(json.RawMessage(bad)); !errors.Is(err, ErrTrip) {
			t.Errorf("%q accepté : %v", bad, err)
		}
	}
	big := `{"days":["` + strings.Repeat("x", MaxTrip) + `"]}`
	if _, _, _, err := s.Create(json.RawMessage(big)); !errors.Is(err, ErrTooLarge) {
		t.Error("taille non bornée", err)
	}
	if _, err := s.Get("../../etc/passwd"); !errors.Is(err, ErrNotFound) {
		t.Error(err)
	}
	s.Now = func() time.Time { return time.Now().Add(Lifetime + time.Hour) }
	if err := s.Purge(); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(s.path(id)); err == nil {
		t.Error("partage expiré conservé")
	}
}
