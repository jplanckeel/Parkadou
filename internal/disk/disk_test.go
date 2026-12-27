package disk

import (
	"errors"
	"io/fs"
	"path/filepath"
	"testing"
)

func TestCheck(t *testing.T) {
	root := t.TempDir()
	at := func(n uint64) func(string) (uint64, error) {
		return func(dir string) (uint64, error) {
			if dir != root {
				return 0, fs.ErrNotExist
			}
			return n, nil
		}
	}
	missing := filepath.Join(root, "a", "b")
	if err := check(missing, at(Reserve-1)); !errors.Is(err, ErrLow) {
		t.Error("refus attendu", err)
	}
	if err := check(missing, at(Reserve)); err != nil {
		t.Error(err)
	}
	if err := check(root, func(string) (uint64, error) { return 0, errors.ErrUnsupported }); err != nil {
		t.Error("espace inconnu : écriture permise", err)
	}
}
