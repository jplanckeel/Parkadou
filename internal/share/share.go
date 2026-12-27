// Package share garde les séjours partagés : un fichier JSON par partage, lisible
// par qui connaît l'identifiant, modifiable par qui détient le jeton.
package share

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/jplanckeel/Parkadou/internal/atomicfile"
	"github.com/jplanckeel/Parkadou/internal/disk"
)

const (
	// MaxTrip borne la taille d'un séjour.
	MaxTrip = 256 << 10
	// Lifetime est la durée de vie après la dernière modification.
	Lifetime = 400 * 24 * time.Hour
	maxFiles = 20000
	// MaxTotal borne la place prise par tous les partages.
	MaxTotal = 500 << 20
)

// Erreurs renvoyées par Store ; leur texte est destiné à l'utilisateur.
var (
	ErrNotFound = errors.New("partage introuvable")
	ErrToken    = errors.New("jeton invalide")
	ErrConflict = errors.New("le séjour a changé entre-temps")
	ErrTrip     = errors.New(`le séjour doit être un objet JSON avec une liste "days"`)
	ErrTooLarge = errors.New("séjour trop volumineux (256 Ko au plus)")
	ErrFull     = errors.New("plus de place pour les partages, réessayez plus tard")
)

// Share est un séjour partagé.
type Share struct {
	Trip      json.RawMessage `json:"trip"`
	Rev       int             `json:"rev"`
	UpdatedAt time.Time       `json:"updated_at"`
}

type record struct {
	Share
	TokenHash string `json:"token_hash"`
}

// Store lit et écrit les partages.
type Store struct {
	dir string
	Now func() time.Time
	// MaxBytes borne la place prise par tous les partages.
	MaxBytes int64
	// Room refuse l'écriture quand le disque est presque plein.
	Room func(dir string) error

	mu      sync.Mutex
	total   int64 // octets occupés, une fois counted vrai
	counted bool
}

// New utilise dir pour ranger les partages.
func New(dir string) *Store {
	return &Store{dir: dir, Now: time.Now, MaxBytes: MaxTotal, Room: disk.Check}
}

var (
	idRE   = regexp.MustCompile(`^[A-Za-z0-9_-]{22}$`)
	timeRE = regexp.MustCompile(`^\d{2}:\d{2}$`)
)

func random(n int) string {
	b := make([]byte, n)
	rand.Read(b) // ne renvoie jamais d'erreur
	return base64.RawURLEncoding.EncodeToString(b)
}

func hash(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}

func check(trip json.RawMessage) (json.RawMessage, error) {
	if len(trip) > MaxTrip {
		return nil, ErrTooLarge
	}
	var v map[string]any
	if json.Unmarshal(trip, &v) != nil || !goodTrip(v) {
		return nil, ErrTrip
	}
	var out bytes.Buffer
	if err := json.Compact(&out, trip); err != nil {
		return nil, ErrTrip
	}
	return out.Bytes(), nil
}

// Les contrôles suivent goodShare (web/src/share.ts) sans être plus stricts :
// un champ absent est toléré, un champ inconnu aussi, un mauvais type est
// refusé.
func goodTrip(v map[string]any) bool {
	days, ok := v["days"].([]any)
	if !ok || !optional[string](v, "start") || !optional[string](v, "title") {
		return false
	}
	for _, d := range days {
		day, ok := d.(map[string]any)
		if !ok || !optional[string](day, "id") || !optional[string](day, "park") || !goodScene(day) || !goodStops(day) {
			return false
		}
	}
	return true
}

func optional[T any](m map[string]any, key string) bool {
	v, present := m[key]
	_, ok := v.(T)
	return !present || ok
}

func goodScene(day map[string]any) bool {
	v, present := day["scene"]
	n, ok := v.(float64)
	return !present || ok && n >= 0 && n == math.Trunc(n)
}

func goodStops(day map[string]any) bool {
	v, present := day["stops"]
	if !present {
		return true
	}
	stops, ok := v.([]any)
	if !ok {
		return false
	}
	for _, raw := range stops {
		stop, ok := raw.(map[string]any)
		if !ok || !optional[float64](stop, "minutes") {
			return false
		}
		for _, k := range []string{"id", "name", "moment", "kind", "note", "park", "entityId", "match", "time"} {
			if !optional[string](stop, k) {
				return false
			}
		}
		if t, ok := stop["time"].(string); ok && !timeRE.MatchString(t) {
			return false
		}
	}
	return true
}

func (s *Store) path(id string) string { return filepath.Join(s.dir, id+".json") }

// used compte une fois la place occupée, puis la suit. Verrou pris.
func (s *Store) used() (int64, error) {
	if s.counted {
		return s.total, nil
	}
	entries, err := os.ReadDir(s.dir)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return 0, err
	}
	var total int64
	for _, e := range entries {
		info, err := e.Info()
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return 0, err
		}
		total += info.Size()
	}
	s.total, s.counted = total, true
	return total, nil
}

func (s *Store) size(id string) (int64, error) {
	info, err := os.Stat(s.path(id))
	if errors.Is(err, fs.ErrNotExist) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	return info.Size(), nil
}

// write enregistre un partage si le quota et le disque le permettent. Verrou pris.
func (s *Store) write(id string, r record) error {
	data, err := json.Marshal(r)
	if err != nil {
		return err
	}
	total, err := s.used()
	if err != nil {
		return err
	}
	old, err := s.size(id)
	if err != nil {
		return err
	}
	delta := int64(len(data)) - old
	// Une mise à jour qui ne grossit pas reste permise quand le quota est atteint.
	if delta > 0 && total+delta > s.MaxBytes {
		return ErrFull
	}
	if err := s.Room(s.dir); err != nil {
		return err
	}
	if err := atomicfile.Write(s.path(id), data, 0o600); err != nil {
		return err
	}
	s.total += delta
	return nil
}

// remove supprime un partage et rend sa place. Verrou pris.
func (s *Store) remove(id string) error {
	size, err := s.size(id)
	if err != nil {
		return err
	}
	if err := os.Remove(s.path(id)); err != nil {
		return err
	}
	if s.counted {
		s.total -= size
	}
	return nil
}

// read suppose le verrou pris. Un partage expiré est supprimé.
func (s *Store) read(id string) (record, error) {
	var r record
	if !idRE.MatchString(id) {
		return r, ErrNotFound
	}
	b, err := os.ReadFile(s.path(id))
	if errors.Is(err, fs.ErrNotExist) {
		return r, ErrNotFound
	}
	if err != nil {
		return r, err
	}
	if err := json.Unmarshal(b, &r); err != nil {
		return r, err
	}
	if s.Now().Sub(r.UpdatedAt) > Lifetime {
		if err := s.remove(id); err != nil {
			return r, err
		}
		return r, ErrNotFound
	}
	return r, nil
}

// Create enregistre un nouveau séjour et renvoie son identifiant et son jeton.
func (s *Store) Create(trip json.RawMessage) (id, token string, rev int, err error) {
	trip, err = check(trip)
	if err != nil {
		return "", "", 0, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entries, err := os.ReadDir(s.dir)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return "", "", 0, err
	}
	if len(entries) >= maxFiles {
		return "", "", 0, ErrFull
	}
	id, token = random(16), random(32)
	r := record{Share{trip, 1, s.Now().UTC().Truncate(time.Second)}, hash(token)}
	return id, token, 1, s.write(id, r)
}

// Get lit un partage.
func (s *Store) Get(id string) (Share, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, err := s.read(id)
	return r.Share, err
}

func (s *Store) authorized(id, token string) (record, error) {
	r, err := s.read(id)
	if err != nil {
		return r, err
	}
	if subtle.ConstantTimeCompare([]byte(hash(token)), []byte(r.TokenHash)) != 1 {
		return r, ErrToken
	}
	return r, nil
}

// Update remplace le séjour si rev est la version actuelle. En cas de conflit,
// le partage renvoyé est celui du serveur.
func (s *Store) Update(id, token string, trip json.RawMessage, rev int) (Share, error) {
	trip, err := check(trip)
	if err != nil {
		return Share{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	r, err := s.authorized(id, token)
	if err != nil {
		return Share{}, err
	}
	if rev != r.Rev {
		return r.Share, ErrConflict
	}
	r.Trip, r.Rev, r.UpdatedAt = trip, r.Rev+1, s.Now().UTC().Truncate(time.Second)
	return r.Share, s.write(id, r)
}

// Delete supprime un partage.
func (s *Store) Delete(id, token string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.authorized(id, token); err != nil {
		return err
	}
	return s.remove(id)
}

// Purge supprime les partages expirés, après avoir refermé les droits du dossier.
func (s *Store) Purge() error {
	if err := atomicfile.Private(s.dir); err != nil {
		return err
	}
	entries, err := os.ReadDir(s.dir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	for _, e := range entries {
		id, ok := strings.CutSuffix(e.Name(), ".json")
		if !ok {
			continue
		}
		s.mu.Lock()
		_, err := s.read(id) // supprime s'il est expiré
		s.mu.Unlock()
		if err != nil && !errors.Is(err, ErrNotFound) {
			return err
		}
	}
	return nil
}
