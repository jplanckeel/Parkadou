// Package ratings garde les notes anonymes : un vote par appareil et par étape.
package ratings

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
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
	// MinCount est le nombre de votes à partir duquel une moyenne est publiée.
	MinCount  = 5
	maxVoters = 50000
	// maxVotes borne le nombre de votes gardés, toutes étapes confondues.
	maxVotes   = 200000
	flushEvery = 10 * time.Second
)

// Erreurs de saisie, destinées à l'utilisateur.
var (
	ErrVoter = errors.New("identifiant d'appareil invalide (UUID attendu)")
	ErrStars = errors.New("la note va de 0 à 5")
	ErrFull  = errors.New("plus de place pour de nouveaux votes")
)

var voterRE = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

// Summary est la moyenne publiée d'une étape.
type Summary struct {
	Avg   float64 `json:"avg"`
	Count int     `json:"count"`
}

// Store garde les votes en mémoire et les écrit par lots dans un fichier.
type Store struct {
	path string
	log  *slog.Logger
	// Room refuse les votes quand le disque est presque plein.
	Room func(dir string) error

	mu       sync.Mutex
	votes    map[string]map[string]int // étape, puis empreinte du votant
	total    int
	maxTotal int
	dirty    bool

	flushing sync.Mutex // une seule écriture à la fois, dans l'ordre
}

// Open lit les votes enregistrés dans path, dont le dossier est réservé à son
// propriétaire.
func Open(path string) (*Store, error) {
	s := &Store{path: path, log: slog.Default(), Room: disk.Check, maxTotal: maxVotes,
		votes: map[string]map[string]int{}}
	if err := atomicfile.Private(filepath.Dir(path)); err != nil {
		return nil, err
	}
	b, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, &s.votes); err != nil {
		return nil, err
	}
	for _, v := range s.votes {
		s.total += len(v)
	}
	return s, nil
}

// Flush écrit les votes en attente. Sans changement, rien n'est écrit.
func (s *Store) Flush() error {
	s.flushing.Lock()
	defer s.flushing.Unlock()
	s.mu.Lock()
	if !s.dirty {
		s.mu.Unlock()
		return nil
	}
	data, err := json.Marshal(s.votes)
	s.dirty = false
	s.mu.Unlock()
	if err == nil {
		err = s.Room(filepath.Dir(s.path))
	}
	if err == nil {
		err = atomicfile.Write(s.path, data, 0o600)
	}
	if err != nil {
		s.mu.Lock()
		s.dirty = true // à retenter
		s.mu.Unlock()
	}
	return err
}

// Run écrit les votes par lots jusqu'à l'arrêt, puis une dernière fois.
func (s *Store) Run(ctx context.Context) {
	t := time.NewTicker(flushEvery)
	defer t.Stop()
	for {
		stop := false
		select {
		case <-ctx.Done():
			stop = true
		case <-t.C:
		}
		if err := s.Flush(); err != nil {
			s.log.Warn("notes non enregistrées", "err", err)
		}
		if stop {
			return
		}
	}
}

// Set enregistre le vote d'un appareil ; 0 étoile le retire.
func (s *Store) Set(entity, voter string, stars int) error {
	if !voterRE.MatchString(voter) {
		return ErrVoter
	}
	if stars < 0 || stars > 5 {
		return ErrStars
	}
	h := sha256.Sum256([]byte(strings.ToLower(voter)))
	key := hex.EncodeToString(h[:16])
	if stars > 0 {
		if err := s.Room(filepath.Dir(s.path)); err != nil {
			return err
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	old, had := s.votes[entity][key]
	switch {
	case stars == old:
		return nil
	case stars == 0:
		delete(s.votes[entity], key)
		if len(s.votes[entity]) == 0 {
			delete(s.votes, entity)
		}
		s.total--
	case !had && (s.total >= s.maxTotal || len(s.votes[entity]) >= maxVoters):
		return ErrFull
	default:
		if s.votes[entity] == nil {
			s.votes[entity] = map[string]int{}
		}
		s.votes[entity][key] = stars
		if !had {
			s.total++
		}
	}
	s.dirty = true
	return nil
}

// All renvoie les moyennes des étapes assez notées.
func (s *Store) All() map[string]Summary {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := map[string]Summary{}
	for entity, votes := range s.votes {
		if len(votes) < MinCount {
			continue
		}
		sum := 0
		for _, v := range votes {
			sum += v
		}
		out[entity] = Summary{math.Round(float64(sum)/float64(len(votes))*10) / 10, len(votes)}
	}
	return out
}
