// Package store garde l'historique dans des fichiers : un fichier NDJSON par
// parc et par jour, une ligne par relevé.
package store

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/source"
)

const maxLine = 8 << 20

// Snapshot est un relevé complet d'un parc.
type Snapshot struct {
	At      time.Time            `json:"at"`
	Source  string               `json:"source"`
	Entries []source.Observation `json:"entries"`
}

type Store struct {
	dir string
	mu  sync.Mutex
}

func Open(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	return &Store{dir: dir}, nil
}

func (s *Store) liveFile(slug, day string) string {
	return filepath.Join(s.dir, "live", slug, day+".ndjson")
}

// Append ajoute un relevé au fichier du jour, dans le fuseau du parc.
func (s *Store) Append(p parks.Park, snap Snapshot) (err error) {
	line, err := json.Marshal(snap)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	path := s.liveFile(p.Slug, snap.At.In(p.Location).Format(time.DateOnly))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR|os.O_APPEND, 0o644)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, f.Close()) }()

	// Après une coupure, la dernière ligne peut être tronquée : on l'isole.
	if st, err := f.Stat(); err != nil {
		return err
	} else if st.Size() > 0 {
		b := make([]byte, 1)
		if _, err := f.ReadAt(b, st.Size()-1); err != nil {
			return err
		}
		if b[0] != '\n' {
			line = append([]byte{'\n'}, line...)
		}
	}
	if _, err := f.Write(append(line, '\n')); err != nil {
		return err
	}
	return f.Sync()
}

// Day lit les relevés d'un jour (AAAA-MM-JJ). Un jour sans fichier est vide.
func (s *Store) Day(slug, day string) ([]Snapshot, error) {
	var out []Snapshot
	err := s.each(slug, day, func(sn Snapshot) error { out = append(out, sn); return nil })
	return out, err
}

func (s *Store) each(slug, day string, fn func(Snapshot) error) error {
	f, err := os.Open(s.liveFile(slug, day))
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 64<<10), maxLine)
	for sc.Scan() {
		var sn Snapshot
		if json.Unmarshal(sc.Bytes(), &sn) != nil {
			continue // ligne tronquée
		}
		if err := fn(sn); err != nil {
			return err
		}
	}
	return sc.Err()
}

// Each parcourt les relevés d'un jour sans tous les garder en mémoire.
func (s *Store) Each(slug, day string, fn func(Snapshot) error) error { return s.each(slug, day, fn) }

// Version identifie l'état du fichier d'un jour : elle change à chaque ajout.
// Elle est nulle si le jour n'a pas de relevé.
func (s *Store) Version(slug, day string) int64 {
	st, err := os.Stat(s.liveFile(slug, day))
	if err != nil {
		return 0
	}
	return st.Size()
}

// Dir est le dossier des données.
func (s *Store) Dir() string { return s.dir }

// Days liste les jours enregistrés, du plus ancien au plus récent.
func (s *Store) Days(slug string) ([]string, error) {
	entries, err := os.ReadDir(filepath.Join(s.dir, "live", slug))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var days []string
	for _, e := range entries {
		if d, ok := strings.CutSuffix(e.Name(), ".ndjson"); ok {
			days = append(days, d)
		}
	}
	sort.Strings(days)
	return days, nil
}

// Latest renvoie le dernier relevé connu, ou nil s'il n'y en a aucun.
func (s *Store) Latest(slug string) (*Snapshot, error) {
	days, err := s.Days(slug)
	if err != nil {
		return nil, err
	}
	for i := len(days) - 1; i >= 0; i-- {
		var last *Snapshot
		if err := s.each(slug, days[i], func(sn Snapshot) error { last = &sn; return nil }); err != nil {
			return nil, err
		}
		if last != nil {
			return last, nil
		}
	}
	return nil, nil
}

func (s *Store) SavePlaces(slug string, v []source.Place) error { return s.save("places", slug, v) }

func (s *Store) Places(slug string) ([]source.Place, error) {
	var v []source.Place
	return v, s.load("places", slug, &v)
}

// SaveHours fusionne les horaires reçus avec ceux déjà connus, car la source ne
// donne que les jours à venir.
func (s *Store) SaveHours(slug string, fresh []source.Hours) error {
	old, err := s.Hours(slug)
	if err != nil {
		return err
	}
	received := map[string]bool{}
	for _, h := range fresh {
		received[h.Date] = true
	}
	merged := append([]source.Hours{}, fresh...)
	for _, h := range old {
		if !received[h.Date] {
			merged = append(merged, h)
		}
	}
	sort.SliceStable(merged, func(i, j int) bool { return merged[i].Open.Before(merged[j].Open) })
	return s.save("hours", slug, merged)
}

func (s *Store) Hours(slug string) ([]source.Hours, error) {
	var v []source.Hours
	return v, s.load("hours", slug, &v)
}

func (s *Store) save(kind, slug string, v any) error {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	dir := filepath.Join(s.dir, kind)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	// Écriture puis renommage : un lecteur ne voit jamais un fichier incomplet.
	tmp, err := os.CreateTemp(dir, slug+"-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, werr := tmp.Write(data)
	if err := errors.Join(werr, tmp.Sync(), tmp.Close()); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), filepath.Join(dir, slug+".json"))
}

func (s *Store) load(kind, slug string, dst any) error {
	data, err := os.ReadFile(filepath.Join(s.dir, kind, slug+".json"))
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if err := json.Unmarshal(data, dst); err != nil {
		return fmt.Errorf("%s/%s : %w", kind, slug, err)
	}
	return nil
}

// ExportCSV écrit tout l'historique des attractions au format de db/schema.sql.
func (s *Store) ExportCSV(w io.Writer, list []parks.Park) error {
	return exportCSV(s, w, list)
}
