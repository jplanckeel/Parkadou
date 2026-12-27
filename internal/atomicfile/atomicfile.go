// Package atomicfile écrit un fichier sans jamais le laisser à moitié écrit.
package atomicfile

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
)

// Write remplace path par data (fichier temporaire puis renommage) avec les
// droits perm. Le dossier est créé au besoin, fermé aux autres si le fichier
// l'est.
func Write(path string, data []byte, perm os.FileMode) error {
	dir := filepath.Dir(path)
	dirPerm := os.FileMode(0o755)
	if perm&0o077 == 0 {
		dirPerm = 0o700
	}
	if err := os.MkdirAll(dir, dirPerm); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, "*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	cerr := tmp.Chmod(perm)
	_, werr := tmp.Write(data)
	if err := errors.Join(cerr, werr, tmp.Sync(), tmp.Close()); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

// WriteJSON écrit v en JSON.
func WriteJSON(path string, v any, perm os.FileMode) error {
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return Write(path, data, perm)
}

// Private crée dir au besoin et réserve à son propriétaire tout ce qu'il
// contient : dossiers en 0700, fichiers en 0600. Les liens sont laissés.
func Private(dir string) error {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	return filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		switch {
		case errors.Is(err, fs.ErrNotExist):
			return nil // fichier temporaire disparu entre-temps
		case err != nil:
			return err
		case d.IsDir():
			return os.Chmod(path, 0o700)
		case d.Type().IsRegular():
			if err := os.Chmod(path, 0o600); !errors.Is(err, fs.ErrNotExist) {
				return err
			}
		}
		return nil
	})
}
