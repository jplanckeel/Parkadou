package ratings

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/jplanckeel/Parkadou/internal/disk"
)

const (
	voterA = "00000000-0000-0000-0000-00000000000a"
	voterB = "00000000-0000-0000-0000-00000000000b"
)

func open(t *testing.T, path string) *Store {
	t.Helper()
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	s.Room = func(string) error { return nil }
	return s
}

func TestBatchedWrites(t *testing.T) {
	path := filepath.Join(t.TempDir(), "ratings", "r.json")
	s := open(t, path)
	if err := s.Set("ride", voterA, 3); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("aucune écriture par vote", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	s.Run(ctx)
	if again := open(t, path); again.total != 1 {
		t.Error("vote perdu à l'arrêt", again.total)
	}
	for p, want := range map[string]os.FileMode{filepath.Dir(path): 0o700, path: 0o600} {
		if st, err := os.Stat(p); err != nil || st.Mode().Perm() != want {
			t.Error(p, st.Mode().Perm(), err)
		}
	}
	// Un échec garde les votes à écrire.
	s.Set("ride", voterB, 3)
	s.Room = func(string) error { return disk.ErrLow }
	if err := s.Flush(); !errors.Is(err, disk.ErrLow) || !s.dirty {
		t.Error("écriture à retenter", err)
	}
	if err := s.Set("ride", voterA, 5); !errors.Is(err, disk.ErrLow) {
		t.Error("vote refusé attendu", err)
	}
}

func TestGlobalCap(t *testing.T) {
	s := open(t, filepath.Join(t.TempDir(), "r.json"))
	s.maxTotal = 2
	s.Set("a", voterA, 1)
	s.Set("b", voterA, 1)
	if err := s.Set("c", voterA, 1); !errors.Is(err, ErrFull) {
		t.Error("plafond global", err)
	}
	if err := s.Set("a", voterA, 5); err != nil {
		t.Error("changer son vote reste permis", err)
	}
	s.Set("a", voterA, 0)
	if err := s.Set("c", voterA, 1); err != nil || s.total != 2 {
		t.Error("place libérée", s.total, err)
	}
}
