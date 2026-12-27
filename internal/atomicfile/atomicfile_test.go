package atomicfile

import (
	"os"
	"path/filepath"
	"testing"
)

func mode(t *testing.T, path string) os.FileMode {
	t.Helper()
	st, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	return st.Mode().Perm()
}

func TestPermissions(t *testing.T) {
	root := t.TempDir()
	private := filepath.Join(root, "private", "f")
	public := filepath.Join(root, "public", "f")
	if err := Write(private, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := Write(public, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	if mode(t, filepath.Dir(private)) != 0o700 || mode(t, private) != 0o600 {
		t.Error("droits privés")
	}
	if mode(t, public) != 0o644 {
		t.Error("droits publics")
	}
	// Des droits trop larges, hérités, sont refermés.
	old := filepath.Join(root, "old", "sub")
	if err := os.MkdirAll(old, 0o755); err != nil {
		t.Fatal(err)
	}
	f := filepath.Join(old, "f")
	if err := os.WriteFile(f, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := Private(filepath.Dir(old)); err != nil {
		t.Fatal(err)
	}
	if mode(t, filepath.Dir(old)) != 0o700 || mode(t, old) != 0o700 || mode(t, f) != 0o600 {
		t.Error("droits non refermés")
	}
}
