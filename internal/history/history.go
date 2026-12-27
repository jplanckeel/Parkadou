// Package history résume l'historique des attentes par jour, attraction et
// heure. Un jour passé ne change plus : son résumé est calculé une seule fois.
package history

import (
	"encoding/json"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/jplanckeel/Parkadou/internal/atomicfile"
	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/source"
	"github.com/jplanckeel/Parkadou/internal/store"
)

// Stat cumule les attentes connues d'une heure. N vaut 0 sans observation ;
// une attente de 0 compte, une attente absente non.
type Stat struct {
	Sum int `json:"s"`
	N   int `json:"n"`
	Min int `json:"lo"`
	Max int `json:"hi"`
}

// Day est le résumé d'un jour : entité, puis heure locale.
type Day struct {
	Date     string                  `json:"date"`
	Entities map[string]map[int]Stat `json:"entities"`
}

type cached struct {
	version int64
	day     *Day
}

// History lit et mémorise les résumés.
type History struct {
	st  *store.Store
	log *slog.Logger

	mu    sync.Mutex
	cache map[string]cached
}

// New crée le lecteur de résumés.
func New(st *store.Store, log *slog.Logger) *History {
	return &History{st: st, log: log, cache: map[string]cached{}}
}

// Days renvoie les résumés de tous les jours enregistrés jusqu'à now inclus,
// du plus ancien au plus récent.
func (h *History) Days(p parks.Park, now time.Time) ([]*Day, error) {
	names, err := h.st.Days(p.Slug)
	if err != nil {
		return nil, err
	}
	// Une heure de marge : un relevé commencé avant minuit peut encore s'écrire.
	closed := now.Add(-time.Hour).In(p.Location).Format(time.DateOnly)
	h.mu.Lock()
	defer h.mu.Unlock()
	out := make([]*Day, 0, len(names))
	for _, name := range names {
		d, err := h.day(p, name, name < closed)
		if err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, nil
}

func (h *History) day(p parks.Park, date string, past bool) (*Day, error) {
	key := p.Slug + "/" + date
	c, ok := h.cache[key]
	if ok && past && c.version == 0 {
		return c.day, nil
	}
	path := filepath.Join(h.st.Dir(), "agg", p.Slug, date+".json")
	var version int64 // 0 : résumé définitif
	if past {
		if data, err := os.ReadFile(path); err == nil {
			var d Day
			if json.Unmarshal(data, &d) == nil && d.Date == date {
				h.cache[key] = cached{0, &d}
				return &d, nil
			}
		}
	} else {
		version = h.st.Version(p.Slug, date)
		if ok && c.version == version {
			return c.day, nil
		}
	}
	d, err := h.compute(p, date)
	if err != nil {
		return nil, err
	}
	if past {
		if err := atomicfile.WriteJSON(path, d, 0o644); err != nil {
			h.log.Warn("résumé non enregistré", "park", p.Slug, "date", date, "err", err)
		}
	}
	h.cache[key] = cached{version, d}
	return d, nil
}

func (h *History) compute(p parks.Park, date string) (*Day, error) {
	d := &Day{Date: date, Entities: map[string]map[int]Stat{}}
	err := h.st.Each(p.Slug, date, func(sn store.Snapshot) error {
		hour := sn.At.In(p.Location).Hour()
		for _, e := range sn.Entries {
			if e.Kind != source.Attraction || e.Status != "OPERATING" || e.Wait == nil {
				continue
			}
			hours := d.Entities[e.ID]
			if hours == nil {
				hours = map[int]Stat{}
				d.Entities[e.ID] = hours
			}
			s, w := hours[hour], *e.Wait
			if s.N == 0 || w < s.Min {
				s.Min = w
			}
			s.Max = max(s.Max, w)
			s.Sum += w
			s.N++
			hours[hour] = s
		}
		return nil
	})
	return d, err
}
