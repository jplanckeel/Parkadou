package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jplanckeel/Parkadou/internal/calendar"
	"github.com/jplanckeel/Parkadou/internal/disk"
	"github.com/jplanckeel/Parkadou/internal/forecast"
	"github.com/jplanckeel/Parkadou/internal/history"
	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/push"
	"github.com/jplanckeel/Parkadou/internal/ratings"
	"github.com/jplanckeel/Parkadou/internal/share"
	"github.com/jplanckeel/Parkadou/internal/source"
)

const (
	maxDays = 120
	// weatherWait borne l'attente de la météo quand rien n'est encore en cache.
	weatherWait = 2 * time.Second
	liveMaxAge  = 30 * time.Minute
)

func (s *server) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v1/parks/{park}/forecast", s.withPark(s.forecast))
	mux.HandleFunc("GET /api/v1/parks/{park}/stats", s.withPark(s.stats))
	mux.HandleFunc("GET /api/v1/calendar", s.calendar)
	mux.HandleFunc("GET /api/v1/weather", s.weather)
	mux.HandleFunc("POST /api/v1/shares", s.createShare)
	mux.HandleFunc("GET /api/v1/shares/{id}", s.getShare)
	mux.HandleFunc("PUT /api/v1/shares/{id}", s.updateShare)
	mux.HandleFunc("DELETE /api/v1/shares/{id}", s.deleteShare)
	mux.HandleFunc("GET /api/v1/push/key", s.withPush(s.pushKey))
	mux.HandleFunc("PUT /api/v1/push/subscription", s.withPush(s.subscribe))
	mux.HandleFunc("DELETE /api/v1/push/subscription", s.withPush(s.unsubscribe))
	mux.HandleFunc("GET /api/v1/ratings", s.withRatings(s.listRatings))
	mux.HandleFunc("PUT /api/v1/ratings/{entity}", s.withRatings(s.rate))
}

// paris est le fuseau du calendrier et de la météo : celui du premier parc.
func (s *server) paris() *time.Location {
	if len(s.col.Parks) > 0 {
		return s.col.Parks[0].Location
	}
	return time.UTC
}

// parseDate lit une date facultative (def sinon).
func (s *server) parseDate(w http.ResponseWriter, q string, def time.Time) (time.Time, bool) {
	if q == "" {
		q = def.Format(time.DateOnly)
	}
	d, err := time.Parse(time.DateOnly, q)
	if err != nil || d.Year() < 2000 || d.Year() > 2100 {
		s.fail(w, http.StatusBadRequest, "date attendue au format AAAA-MM-JJ")
		return d, false
	}
	return d, true
}

// parseRange lit ?from=&days=.
func (s *server) parseRange(w http.ResponseWriter, r *http.Request, def int) (time.Time, int, bool) {
	from, ok := s.parseDate(w, r.URL.Query().Get("from"), s.col.Now().In(s.paris()))
	if !ok {
		return from, 0, false
	}
	n := def
	if q := r.URL.Query().Get("days"); q != "" {
		v, err := strconv.Atoi(q)
		if err != nil || v < 1 || v > maxDays {
			s.fail(w, http.StatusBadRequest, "days doit être compris entre 1 et 120")
			return from, 0, false
		}
		n = v
	}
	return from, n, true
}

type parkHours struct {
	Open  time.Time  `json:"open"`
	Close time.Time  `json:"close"`
	Extra *time.Time `json:"extra_open,omitempty"`
}

// openings regroupe les horaires d'un parc par date. Les dates sans ouverture
// normale connue sont absentes.
func openings(hours []source.Hours) map[string]parkHours {
	out := map[string]parkHours{}
	for _, h := range hours {
		if h.Type != "OPERATING" {
			continue
		}
		v, ok := out[h.Date]
		if !ok || h.Open.Before(v.Open) {
			v.Open = h.Open
		}
		if h.Close.After(v.Close) {
			v.Close = h.Close
		}
		out[h.Date] = v
	}
	for _, h := range hours {
		// Seul l'accès anticipé (avant l'ouverture) nous intéresse.
		if v, ok := out[h.Date]; ok && h.Type == "EXTRA_HOURS" && h.Open.Before(v.Open) {
			if v.Extra == nil || h.Open.Before(*v.Extra) {
				open := h.Open
				v.Extra = &open
				out[h.Date] = v
			}
		}
	}
	return out
}

func (s *server) calendar(w http.ResponseWriter, r *http.Request) {
	from, n, ok := s.parseRange(w, r, 30)
	if !ok {
		return
	}
	hours := map[string]map[string]parkHours{}
	for _, p := range s.col.Parks {
		h, err := s.st.Hours(p.Slug)
		if err != nil {
			s.log.Warn("horaires illisibles", "park", p.Slug, "err", err)
			continue
		}
		hours[p.Slug] = openings(h)
	}
	ctx, cancel := context.WithTimeout(r.Context(), weatherWait)
	defer cancel()
	forecasts := s.Weather.Forecast(ctx)

	type meteo struct {
		Min      *float64 `json:"min,omitempty"`
		Max      *float64 `json:"max,omitempty"`
		RainProb *int     `json:"rain_prob,omitempty"`
		Code     *int     `json:"code,omitempty"`
	}
	type day struct {
		calendar.Day
		Parks   map[string]parkHours `json:"parks,omitempty"`
		Weather *meteo               `json:"weather,omitempty"`
	}
	out := make([]day, 0, n)
	for i := range n {
		d := day{Day: calendar.For(from.AddDate(0, 0, i)), Parks: map[string]parkHours{}}
		for slug, byDate := range hours {
			if h, ok := byDate[d.Date]; ok {
				d.Parks[slug] = h
			}
		}
		if f, ok := forecasts[d.Date]; ok {
			d.Weather = &meteo{f.Min, f.Max, f.RainProb, f.Code}
		}
		out = append(out, d)
	}
	s.json(w, http.StatusOK, map[string]any{"days": out})
}

func (s *server) weather(w http.ResponseWriter, r *http.Request) {
	from, n, ok := s.parseRange(w, r, 16)
	if !ok {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	s.json(w, http.StatusOK, map[string]any{"days": s.Weather.Range(ctx, from, n)})
}

// openHours liste les heures d'ouverture d'une date, à l'heure du parc. Sans
// horaire connu, on suppose 9 h à 21 h.
func openHours(h parkHours, known bool, loc *time.Location) []int {
	var out []int
	if known {
		open := h.Open.In(loc)
		t := time.Date(open.Year(), open.Month(), open.Day(), open.Hour(), 0, 0, 0, loc)
		for ; t.Before(h.Close) && t.Day() == open.Day(); t = t.Add(time.Hour) {
			out = append(out, t.Hour())
		}
		return out
	}
	for i := 9; i < 21; i++ {
		out = append(out, i)
	}
	return out
}

func (s *server) forecast(w http.ResponseWriter, r *http.Request, p parks.Park) {
	now := s.col.Now().In(p.Location)
	date, ok := s.parseDate(w, r.URL.Query().Get("date"), now)
	if !ok {
		return
	}
	cal := calendar.For(date)
	in := forecast.Input{Park: p.Slug, Date: cal.Date, Score: cal.Score, Today: now.Format(time.DateOnly), NowHour: now.Hour()}
	var err error
	if in.Past, err = s.hist.Days(p, now); err != nil {
		// Sans historique, les estimations de départ restent utiles.
		s.log.Warn("historique illisible", "park", p.Slug, "err", err)
		in.Past = []*history.Day{}
	}
	hours, err := s.st.Hours(p.Slug)
	if err != nil {
		s.log.Warn("horaires illisibles", "park", p.Slug, "err", err)
	}
	h, known := openings(hours)[in.Date]
	in.Hours = openHours(h, known, p.Location)

	if sn, ok := s.col.Latest(p.Slug); ok {
		fresh := in.Date == in.Today && s.col.Now().Sub(sn.At) <= liveMaxAge
		in.Live = map[string]int{}
		for _, e := range sn.Entries {
			if e.Kind != source.Attraction || e.Wait == nil {
				continue
			}
			in.Queues = append(in.Queues, e.ID)
			if fresh && e.Status == "OPERATING" {
				in.Live[e.ID] = *e.Wait
			}
		}
	}
	if in.Date >= in.Today {
		ctx, cancel := context.WithTimeout(r.Context(), weatherWait)
		defer cancel()
		in.Rain = map[int]int{}
		for _, hour := range s.Weather.Forecast(ctx)[in.Date].Hours {
			if hour.RainProb != nil {
				in.Rain[hour.H] = *hour.RainProb
			}
		}
	}
	s.json(w, http.StatusOK, map[string]any{"date": in.Date, "grade": cal.Grade, "entities": forecast.Compute(in)})
}

func (s *server) stats(w http.ResponseWriter, r *http.Request, p parks.Park) {
	entity := r.URL.Query().Get("entity")
	if entity == "" {
		s.fail(w, http.StatusBadRequest, "paramètre entity manquant")
		return
	}
	days, err := s.hist.Days(p, s.col.Now())
	if err != nil {
		s.internal(w, err)
		return
	}
	s.json(w, http.StatusOK, history.Summarize(days, entity))
}

// body lit un corps JSON d'au plus limit octets.
func (s *server) body(w http.ResponseWriter, r *http.Request, limit int64, dst any) bool {
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit)).Decode(dst)
	if err == nil {
		return true
	}
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		s.fail(w, http.StatusRequestEntityTooLarge, "requête trop volumineuse")
	} else {
		s.fail(w, http.StatusBadRequest, "JSON illisible")
	}
	return false
}

func (s *server) shareError(w http.ResponseWriter, err error) {
	code := map[error]int{
		share.ErrNotFound: http.StatusNotFound, share.ErrToken: http.StatusForbidden,
		share.ErrTrip: http.StatusBadRequest, share.ErrTooLarge: http.StatusRequestEntityTooLarge,
		share.ErrFull: http.StatusInsufficientStorage, disk.ErrLow: http.StatusInsufficientStorage,
	}
	for target, status := range code {
		if errors.Is(err, target) {
			s.fail(w, status, target.Error())
			return
		}
	}
	s.internal(w, err)
}

type tripBody struct {
	Trip json.RawMessage `json:"trip"`
	Rev  int             `json:"rev"`
}

const shareBodyLimit = share.MaxTrip + 1<<10

func (s *server) createShare(w http.ResponseWriter, r *http.Request) {
	var b tripBody
	if !s.body(w, r, shareBodyLimit, &b) {
		return
	}
	id, token, rev, err := s.Shares.Create(b.Trip)
	if err != nil {
		s.shareError(w, err)
		return
	}
	s.json(w, http.StatusCreated, map[string]any{"id": id, "token": token, "rev": rev})
}

func (s *server) getShare(w http.ResponseWriter, r *http.Request) {
	sh, err := s.Shares.Get(r.PathValue("id"))
	if err != nil {
		s.shareError(w, err)
		return
	}
	s.json(w, http.StatusOK, sh)
}

func (s *server) bearer(w http.ResponseWriter, r *http.Request) (string, bool) {
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || token == "" {
		s.fail(w, http.StatusUnauthorized, "jeton manquant")
		return "", false
	}
	return token, true
}

func (s *server) updateShare(w http.ResponseWriter, r *http.Request) {
	token, ok := s.bearer(w, r)
	if !ok {
		return
	}
	var b tripBody
	if !s.body(w, r, shareBodyLimit, &b) {
		return
	}
	sh, err := s.Shares.Update(r.PathValue("id"), token, b.Trip, b.Rev)
	switch {
	case errors.Is(err, share.ErrConflict):
		s.json(w, http.StatusConflict, sh)
	case err != nil:
		s.shareError(w, err)
	default:
		s.json(w, http.StatusOK, map[string]int{"rev": sh.Rev})
	}
}

func (s *server) deleteShare(w http.ResponseWriter, r *http.Request) {
	token, ok := s.bearer(w, r)
	if !ok {
		return
	}
	if err := s.Shares.Delete(r.PathValue("id"), token); err != nil {
		s.shareError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) withPush(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.Push == nil {
			s.fail(w, http.StatusServiceUnavailable, "alertes indisponibles")
			return
		}
		h(w, r)
	}
}

func (s *server) pushKey(w http.ResponseWriter, _ *http.Request) {
	s.json(w, http.StatusOK, map[string]string{"key": s.Push.PublicKey()})
}

func (s *server) pushDone(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, disk.ErrLow):
		s.fail(w, http.StatusInsufficientStorage, err.Error())
	case errors.Is(err, push.ErrInvalid):
		s.fail(w, http.StatusBadRequest, err.Error())
	case err != nil:
		s.internal(w, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (s *server) subscribe(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Subscription push.Subscription `json:"subscription"`
		Lang         string            `json:"lang"`
		Alerts       []push.Alert      `json:"alerts"`
	}
	if !s.body(w, r, 64<<10, &b) {
		return
	}
	// Seuls les nouveaux abonnements sont comptés : les mises à jour restent libres.
	if len(b.Alerts) > 0 && !s.Push.Known(b.Subscription.Endpoint) && !s.subscriptions.allow(clientKey(r, s.TrustProxy)) {
		w.Header().Set("Retry-After", "60")
		s.fail(w, http.StatusTooManyRequests, "trop de requêtes, réessayez dans un instant")
		return
	}
	s.pushDone(w, s.Push.Put(b.Subscription, b.Lang, b.Alerts))
}

func (s *server) unsubscribe(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Endpoint string `json:"endpoint"`
	}
	if !s.body(w, r, 4<<10, &b) {
		return
	}
	if b.Endpoint == "" {
		s.fail(w, http.StatusBadRequest, "endpoint manquant")
		return
	}
	s.pushDone(w, s.Push.Delete(b.Endpoint))
}

func (s *server) withRatings(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.Ratings == nil {
			s.fail(w, http.StatusServiceUnavailable, "notes indisponibles")
			return
		}
		h(w, r)
	}
}

func (s *server) listRatings(w http.ResponseWriter, _ *http.Request) {
	s.json(w, http.StatusOK, s.Ratings.All())
}

// known indique si une étape figure dans les lieux d'un parc suivi.
func (s *server) known(entity string) (bool, error) {
	for _, p := range s.col.Parks {
		places, err := s.st.Places(p.Slug)
		if err != nil {
			return false, err
		}
		for _, pl := range places {
			if pl.ID == entity {
				return true, nil
			}
		}
	}
	return false, nil
}

func (s *server) rate(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Voter string `json:"voter"`
		Stars *int   `json:"stars"`
	}
	if !s.body(w, r, 1<<10, &b) {
		return
	}
	if b.Stars == nil {
		s.fail(w, http.StatusBadRequest, ratings.ErrStars.Error())
		return
	}
	entity := r.PathValue("entity")
	ok, err := s.known(entity)
	if err != nil {
		s.internal(w, err)
		return
	}
	if !ok {
		s.fail(w, http.StatusNotFound, "étape inconnue")
		return
	}
	switch err := s.Ratings.Set(entity, b.Voter, *b.Stars); {
	case errors.Is(err, ratings.ErrVoter), errors.Is(err, ratings.ErrStars):
		s.fail(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, ratings.ErrFull):
		s.fail(w, http.StatusServiceUnavailable, err.Error())
	case errors.Is(err, disk.ErrLow):
		s.fail(w, http.StatusInsufficientStorage, err.Error())
	case err != nil:
		s.internal(w, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
