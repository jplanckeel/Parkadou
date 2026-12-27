// Package weather donne la météo de Marne-la-Vallée : prévision Open-Meteo mise
// en cache, puis moyennes climatiques au-delà.
package weather

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/jplanckeel/Parkadou/internal/atomicfile"
)

const (
	defaultURL = "https://api.open-meteo.com/v1"
	ttl        = time.Hour
	retryAfter = 5 * time.Minute
)

//go:embed normals.json
var rawNormals []byte

var normals = func() (n struct {
	Months []struct {
		Month    int     `json:"month"`
		Min      float64 `json:"min"`
		Max      float64 `json:"max"`
		RainProb int     `json:"rain_prob"`
		Code     int     `json:"code"`
	} `json:"months"`
}) {
	if err := json.Unmarshal(rawNormals, &n); err != nil || len(n.Months) != 12 {
		panic(fmt.Sprintf("normals.json invalide : %v", err))
	}
	return n
}()

// Hour est la prévision d'une heure locale.
type Hour struct {
	H        int      `json:"h"`
	Temp     *float64 `json:"temp,omitempty"`
	Feels    *float64 `json:"feels,omitempty"`
	RainProb *int     `json:"rain_prob,omitempty"`
	Wind     *float64 `json:"wind,omitempty"`
	Code     *int     `json:"code,omitempty"`
}

// Day est la météo d'un jour. Basis vaut "prevision" ou "climat".
type Day struct {
	Date     string   `json:"date"`
	Basis    string   `json:"basis"`
	Min      *float64 `json:"min,omitempty"`
	Max      *float64 `json:"max,omitempty"`
	RainProb *int     `json:"rain_prob,omitempty"`
	Code     *int     `json:"code,omitempty"`
	Hours    []Hour   `json:"hours,omitempty"`
}

type cache struct {
	At   time.Time      `json:"at"`
	Days map[string]Day `json:"days"`
}

// Service garde la dernière prévision, en mémoire et sur disque.
type Service struct {
	base   string
	path   string
	log    *slog.Logger
	client *http.Client
	Now    func() time.Time

	mu       sync.Mutex
	data     cache
	tried    time.Time
	inflight chan struct{} // fermé à la fin du rafraîchissement en cours
}

// New crée le service. Une base vide désigne l'API officielle ; path est le
// fichier de cache.
func New(base, path string, log *slog.Logger) *Service {
	if base == "" {
		base = defaultURL
	}
	s := &Service{base: strings.TrimRight(base, "/"), path: path, log: log,
		client: &http.Client{Timeout: 10 * time.Second}, Now: time.Now}
	if b, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(b, &s.data); err != nil {
			log.Warn("cache météo illisible", "err", err)
			s.data = cache{}
		}
	}
	return s
}

// refresh lance au plus un rafraîchissement à la fois et renvoie le canal fermé à
// sa fin, ou nil si le cache est à jour ou si un échec vient d'avoir lieu.
func (s *Service) refresh() (done chan struct{}, empty bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	empty = len(s.data.Days) == 0
	now := s.Now()
	if s.inflight != nil {
		return s.inflight, empty
	}
	if now.Sub(s.data.At) < ttl || now.Sub(s.tried) < retryAfter {
		return nil, empty
	}
	s.tried = now
	ch := make(chan struct{})
	s.inflight = ch
	go func() {
		// Indépendant de la requête : l'abandon d'un visiteur ne perd pas le résultat.
		days, err := s.fetch(context.Background())
		s.mu.Lock()
		defer s.mu.Unlock()
		defer close(ch)
		s.inflight = nil
		if err != nil {
			s.log.Warn("météo non rafraîchie", "err", err)
			return
		}
		s.data = cache{At: s.Now(), Days: days}
		if err := atomicfile.WriteJSON(s.path, s.data, 0o644); err != nil {
			s.log.Warn("cache météo non enregistré", "err", err)
		}
	}()
	return ch, empty
}

// Forecast renvoie les jours prévus. Des données périmées sont servies pendant le
// rafraîchissement ; on n'attend (jusqu'à la fin de ctx) que sans aucune donnée.
// Un service nil ne connaît que le climat.
func (s *Service) Forecast(ctx context.Context) map[string]Day {
	if s == nil {
		return nil
	}
	done, empty := s.refresh()
	if done != nil && empty {
		select {
		case <-done:
		case <-ctx.Done():
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.data.Days // jamais modifiée après publication
}

// Run tient le cache à jour jusqu'à l'arrêt.
func (s *Service) Run(ctx context.Context) {
	t := time.NewTicker(retryAfter)
	defer t.Stop()
	for {
		s.refresh()
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// Range renvoie n jours à partir de from : prévision si disponible, sinon climat.
func (s *Service) Range(ctx context.Context, from time.Time, n int) []Day {
	fc := s.Forecast(ctx)
	out := make([]Day, 0, n)
	for i := range n {
		t := from.AddDate(0, 0, i)
		date := t.Format(time.DateOnly)
		d, ok := fc[date]
		if !ok {
			m := normals.Months[int(t.Month())-1]
			d = Day{Date: date, Basis: "climat", Min: &m.Min, Max: &m.Max, RainProb: &m.RainProb, Code: &m.Code}
		}
		out = append(out, d)
	}
	return out
}

func at[T any](v []*T, i int) *T {
	if i < len(v) {
		return v[i]
	}
	return nil
}

func percent(v *float64) *int {
	if v == nil {
		return nil
	}
	n := int(math.Round(*v))
	return &n
}

func (s *Service) fetch(ctx context.Context) (map[string]Day, error) {
	u := s.base + "/forecast?latitude=48.87&longitude=2.78&timezone=Europe%2FParis&forecast_days=16" +
		"&hourly=temperature_2m,apparent_temperature,precipitation_probability,wind_speed_10m,weather_code" +
		"&daily=temperature_2m_min,temperature_2m_max,precipitation_probability_max,weather_code"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "park-planner/0.1")
	res, err := s.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("statut HTTP %d", res.StatusCode)
	}
	var body struct {
		Daily struct {
			Time []string   `json:"time"`
			Min  []*float64 `json:"temperature_2m_min"`
			Max  []*float64 `json:"temperature_2m_max"`
			Rain []*float64 `json:"precipitation_probability_max"`
			Code []*int     `json:"weather_code"`
		} `json:"daily"`
		Hourly struct {
			Time  []string   `json:"time"`
			Temp  []*float64 `json:"temperature_2m"`
			Feels []*float64 `json:"apparent_temperature"`
			Rain  []*float64 `json:"precipitation_probability"`
			Wind  []*float64 `json:"wind_speed_10m"`
			Code  []*int     `json:"weather_code"`
		} `json:"hourly"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&body); err != nil {
		return nil, fmt.Errorf("JSON illisible : %w", err)
	}
	hours := map[string][]Hour{}
	h := body.Hourly
	for i, ts := range h.Time {
		t, err := time.Parse("2006-01-02T15:04", ts)
		if err != nil || at(h.Temp, i) == nil {
			continue
		}
		date := t.Format(time.DateOnly)
		hours[date] = append(hours[date], Hour{H: t.Hour(), Temp: at(h.Temp, i), Feels: at(h.Feels, i),
			RainProb: percent(at(h.Rain, i)), Wind: at(h.Wind, i), Code: at(h.Code, i)})
	}
	out := map[string]Day{}
	d := body.Daily
	for i, date := range d.Time {
		if at(d.Min, i) == nil || at(d.Max, i) == nil {
			continue
		}
		out[date] = Day{Date: date, Basis: "prevision", Min: at(d.Min, i), Max: at(d.Max, i),
			RainProb: percent(at(d.Rain, i)), Code: at(d.Code, i), Hours: hours[date]}
	}
	if len(out) == 0 {
		return nil, errors.New("réponse sans aucun jour")
	}
	return out, nil
}
