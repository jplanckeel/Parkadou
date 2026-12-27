package main

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestOpenRatingsMovesOldFile(t *testing.T) {
	dir := t.TempDir()
	old := filepath.Join(dir, "ratings.json")
	if err := os.WriteFile(old, []byte(`{"ride":{"a":1,"b":1,"c":1,"d":1,"e":1}}`), 0o644); err != nil {
		t.Fatal(err)
	}
	s, err := openRatings(dir)
	if err != nil {
		t.Fatal(err)
	}
	if s.All()["ride"].Count != 5 {
		t.Error("votes perdus", s.All())
	}
	if _, err := os.Stat(old); !errors.Is(err, os.ErrNotExist) {
		t.Error("ancien fichier conservé", err)
	}
	st, err := os.Stat(filepath.Join(dir, "ratings", "ratings.json"))
	if err != nil || st.Mode().Perm() != 0o600 {
		t.Error("droits", err)
	}
}
