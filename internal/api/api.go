// Package api expose les données au site Parkadou, et peut le servir.
package api

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"path/filepath"
	"time"

	"github.com/jplanckeel/Parkadou/internal/collector"
	"github.com/jplanckeel/Parkadou/internal/history"
	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/push"
	"github.com/jplanckeel/Parkadou/internal/ratings"
	"github.com/jplanckeel/Parkadou/internal/share"
	"github.com/jplanckeel/Parkadou/internal/source"
	"github.com/jplanckeel/Parkadou/internal/store"
	"github.com/jplanckeel/Parkadou/internal/weather"
)

// Deps rassemble les services annexes. Un champ nil est remplacé par sa valeur
// par défaut ; sans Weather seul le climat est connu, sans Push ou Ratings les
// routes correspondantes répondent 503.
type Deps struct {
	Weather *weather.Service
	Push    *push.Service
	Shares  *share.Store
	Ratings *ratings.Store
	// WebDir, s'il est défini, contient le site compilé à servir.
	WebDir string
	// TrustProxy fait croire X-Forwarded-For, posé par un mandataire.
	TrustProxy bool
}

type server struct {
	Deps
	hist  *history.History
	col   *collector.Collector
	st    *store.Store
	parks map[string]parks.Park
	log   *slog.Logger
	// subscriptions limite les nouveaux abonnements aux alertes par adresse.
	subscriptions *limiter
}

// New construit le serveur HTTP. Au plus un Deps est pris en compte.
func New(col *collector.Collector, st *store.Store, log *slog.Logger, deps ...Deps) http.Handler {
	s := &server{col: col, st: st, parks: map[string]parks.Park{}, log: log, hist: history.New(st, log),
		subscriptions: newLimiter(10, time.Minute)}
	if len(deps) > 0 {
		s.Deps = deps[0]
	}
	if s.Shares == nil {
		s.Shares = share.New(filepath.Join(st.Dir(), "shares"))
	}
	for _, p := range col.Parks {
		s.parks[p.Slug] = p
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.health)
	mux.HandleFunc("GET /api/v1/parks", s.list)
	mux.HandleFunc("GET /api/v1/parks/{park}/live", s.withPark(s.live))
	mux.HandleFunc("GET /api/v1/parks/{park}/places", s.withPark(s.places))
	mux.HandleFunc("GET /api/v1/parks/{park}/hours", s.withPark(s.hours))
	mux.HandleFunc("GET /api/v1/parks/{park}/history", s.withPark(s.history))
	s.routes(mux)
	return s.handler(mux)
}

func (s *server) json(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		s.log.Warn("réponse interrompue", "err", err)
	}
}

func (s *server) fail(w http.ResponseWriter, code int, msg string) {
	s.json(w, code, map[string]string{"error": msg})
}

func (s *server) internal(w http.ResponseWriter, err error) {
	s.log.Error("lecture impossible", "err", err)
	s.fail(w, http.StatusInternalServerError, "erreur interne")
}

func (s *server) withPark(h func(http.ResponseWriter, *http.Request, parks.Park)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		p, ok := s.parks[r.PathValue("park")]
		if !ok {
			s.fail(w, http.StatusNotFound, "parc inconnu")
			return
		}
		h(w, r, p)
	}
}

func (s *server) health(w http.ResponseWriter, _ *http.Request) {
	if stale := s.col.Stale(); len(stale) > 0 {
		s.json(w, http.StatusServiceUnavailable, map[string]any{"status": "stale", "parks": stale})
		return
	}
	s.json(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *server) list(w http.ResponseWriter, _ *http.Request) {
	type item struct {
		Slug        string `json:"slug"`
		Name        string `json:"name"`
		Destination string `json:"destination"`
		Timezone    string `json:"timezone"`
	}
	out := []item{}
	for _, p := range s.col.Parks {
		out = append(out, item{p.Slug, p.Name, p.Destination, p.Timezone})
	}
	s.json(w, http.StatusOK, out)
}

func (s *server) live(w http.ResponseWriter, _ *http.Request, p parks.Park) {
	sn, ok := s.col.Latest(p.Slug)
	if !ok {
		s.fail(w, http.StatusServiceUnavailable, "aucun relevé pour l'instant")
		return
	}
	s.json(w, http.StatusOK, sn)
}

func (s *server) places(w http.ResponseWriter, _ *http.Request, p parks.Park) {
	v, err := s.st.Places(p.Slug)
	if err != nil {
		s.internal(w, err)
		return
	}
	if v == nil {
		v = []source.Place{}
	}
	s.json(w, http.StatusOK, v)
}

func (s *server) hours(w http.ResponseWriter, _ *http.Request, p parks.Park) {
	v, err := s.st.Hours(p.Slug)
	if err != nil {
		s.internal(w, err)
		return
	}
	if v == nil {
		v = []source.Hours{}
	}
	s.json(w, http.StatusOK, v)
}

// history renvoie la courbe d'une étape sur une journée :
// ?entity=<id>&date=AAAA-MM-JJ (aujourd'hui par défaut).
func (s *server) history(w http.ResponseWriter, r *http.Request, p parks.Park) {
	entity := r.URL.Query().Get("entity")
	if entity == "" {
		s.fail(w, http.StatusBadRequest, "paramètre entity manquant")
		return
	}
	day := s.col.Now().In(p.Location).Format(time.DateOnly)
	if q := r.URL.Query().Get("date"); q != "" {
		d, err := time.Parse(time.DateOnly, q)
		if err != nil {
			s.fail(w, http.StatusBadRequest, "date attendue au format AAAA-MM-JJ")
			return
		}
		day = d.Format(time.DateOnly)
	}
	snaps, err := s.st.Day(p.Slug, day)
	if err != nil {
		s.internal(w, err)
		return
	}
	type point struct {
		At     time.Time `json:"at"`
		Status string    `json:"status"`
		Wait   *int      `json:"wait"`
	}
	pts := []point{}
	for _, sn := range snaps {
		for _, e := range sn.Entries {
			if e.ID == entity {
				pts = append(pts, point{sn.At, e.Status, e.Wait})
			}
		}
	}
	s.json(w, http.StatusOK, map[string]any{"entity": entity, "date": day, "points": pts})
}
