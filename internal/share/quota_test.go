package share

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jplanckeel/Parkadou/internal/disk"
)

func trip(n int) json.RawMessage {
	return json.RawMessage(`{"days":[],"title":"` + strings.Repeat("x", n) + `"}`)
}

func TestQuota(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "shares")
	s := New(dir)
	s.MaxBytes = 1000
	id, token, _, err := s.Create(trip(400))
	if err != nil {
		t.Fatal(err)
	}
	if _, _, _, err := s.Create(trip(400)); !errors.Is(err, ErrFull) {
		t.Error("quota dépassé", err)
	}
	if _, err := s.Update(id, token, trip(900), 1); !errors.Is(err, ErrFull) {
		t.Error("mise à jour au-delà du quota", err)
	}
	// La place occupée est recomptée au redémarrage.
	again := New(dir)
	again.MaxBytes = 1000
	if _, _, _, err := again.Create(trip(400)); !errors.Is(err, ErrFull) {
		t.Error("quota oublié au redémarrage", err)
	}
	s.MaxBytes = 100
	if _, err := s.Update(id, token, trip(10), 1); err != nil {
		t.Error("réduire reste permis", err)
	}
	if err := s.Delete(id, token); err != nil || s.total != 0 {
		t.Error("place non rendue", s.total, err)
	}
	s.MaxBytes, s.Room = MaxTotal, func(string) error { return disk.ErrLow }
	if _, _, _, err := s.Create(trip(1)); !errors.Is(err, disk.ErrLow) {
		t.Error("disque plein", err)
	}
}

func TestTripShape(t *testing.T) {
	s := New(t.TempDir())
	const stop = `{"id":"a","kind":"ride","name":"n","moment":"matin","time":"10:30","minutes":5,"extra":{"x":1}}`
	for _, good := range []string{
		`{"v":1,"start":"2027-04-19","unknown":true,"days":[{"id":"1","park":"p","scene":0,"stops":[` + stop + `]}]}`,
		`{"days":[{}]}`,
	} {
		if _, _, _, err := s.Create(json.RawMessage(good)); err != nil {
			t.Errorf("%s refusé : %v", good, err)
		}
	}
	for _, bad := range []string{
		`{"days":[1]}`, `{"days":[null]}`, `{"days":[[]]}`, `{"days":[{"stops":[null]}]}`, `{"days":[{"stops":[1]}]}`,
		`{"days":[{"stops":{}}]}`, `{"days":[{"id":1}]}`, `{"days":[{"park":null}]}`, `{"days":[{"scene":"0"}]}`,
		`{"days":[{"scene":1.5}]}`, `{"days":[],"start":1}`, `{"days":[],"title":[]}`,
		`{"days":[{"stops":[{"name":1}]}]}`, `{"days":[{"stops":[{"note":null}]}]}`,
		`{"days":[{"stops":[{"time":"10h"}]}]}`, `{"days":[{"stops":[{"minutes":"5"}]}]}`,
	} {
		if _, _, _, err := s.Create(json.RawMessage(bad)); !errors.Is(err, ErrTrip) {
			t.Errorf("%s accepté : %v", bad, err)
		}
	}
}

func TestPurgeClosesPermissions(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "shares")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	s := New(dir)
	if err := s.Purge(); err != nil {
		t.Fatal(err)
	}
	id, _, _, err := s.Create(trip(1))
	if err != nil {
		t.Fatal(err)
	}
	for path, want := range map[string]os.FileMode{dir: 0o700, s.path(id): 0o600} {
		if st, err := os.Stat(path); err != nil || st.Mode().Perm() != want {
			t.Error(path, st.Mode().Perm(), err)
		}
	}
}
