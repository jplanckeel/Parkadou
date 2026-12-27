// Package disk protège l'espace réservé à l'enregistrement des relevés : les
// autres écritures (partages, notes, alertes) sont refusées avant qu'il manque.
package disk

import (
	"errors"
	"io/fs"
	"path/filepath"
)

// Reserve est l'espace libre gardé pour les relevés.
const Reserve = 500 << 20

// ErrLow signale un disque presque plein ; son texte est destiné à l'utilisateur.
var ErrLow = errors.New("espace disque insuffisant, réessayez plus tard")

// Check refuse d'écrire dans dir quand il reste moins de Reserve. Si l'espace
// libre est inconnu (système non pris en charge), l'écriture est permise.
func Check(dir string) error { return check(dir, free) }

func check(dir string, free func(string) (uint64, error)) error {
	for {
		n, err := free(dir)
		// Le dossier n'est créé qu'à la première écriture : on regarde au-dessus.
		if parent := filepath.Dir(dir); errors.Is(err, fs.ErrNotExist) && parent != dir {
			dir = parent
			continue
		}
		if err == nil && n < Reserve {
			return ErrLow
		}
		return nil
	}
}
