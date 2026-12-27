package api

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jplanckeel/Parkadou/internal/collector"
	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/source"
	"github.com/jplanckeel/Parkadou/internal/store"
)

type fake struct{ down map[string]bool }

func (f *fake) Name() string { return "fake" }
func (f *fake) Live(_ context.Context, id string) ([]source.Observation, error) {
	if f.down[id] {
		return nil, errors.New("en panne")
	}
	w := 25
	return []source.Observation{{ID: "ride", Name: "Manège", Kind: source.Attraction, Status: "OPERATING", Wait: &w}}, nil
}
func (f *fake) Places(context.Context, string) ([]source.Place, error) { return nil, nil }
func (f *fake) Hours(context.Context, string) ([]source.Hours, error)  { return nil, nil }

func TestAPI(t *testing.T) {
	now := time.Date(2027, 4, 19, 8, 0, 0, 0, time.UTC)
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	st, _ := store.Open(t.TempDir())
	src := &fake{down: map[string]bool{"b": true}}
	park := func(s string) parks.Park {
		return parks.Park{Slug: s, Name: s, Location: time.UTC, Sources: map[string]string{"fake": s}}
	}
	col, err := collector.New(src, st, []parks.Park{park("b"), park("a")}, 5*time.Minute, log)
	if err != nil {
		t.Fatal(err)
	}
	col.Now = func() time.Time { return now }
	h := New(col, st, log)
	check := func(path string, code int, contains string) {
		t.Helper()
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != code || !strings.Contains(rec.Body.String(), contains) {
			t.Errorf("%s : %d %s", path, rec.Code, rec.Body)
		}
	}

	if err := col.Once(context.Background()); err == nil {
		t.Error("la panne du parc b doit être signalée")
	}
	check("/api/v1/parks/a/live", 200, `"wait":25`) // a est relevé malgré la panne de b
	check("/api/v1/parks/b/live", 503, "aucun relevé")
	check("/healthz", 503, `"parks":["b"]`)
	src.down = nil
	if err := col.Once(context.Background()); err != nil {
		t.Fatal(err)
	}
	check("/healthz", 200, "ok")
	check("/api/v1/parks/a/places", 200, "[]")
	check("/api/v1/parks/a/history?entity=ride", 200, `"wait":25`)
	check("/api/v1/parks/a/history", 400, "entity")
	check("/api/v1/parks/a/history?entity=ride&date=../../x", 400, "date")
	check("/api/v1/parks/inconnu/live", 404, "parc inconnu")
	now = now.Add(16 * time.Minute)
	check("/healthz", 503, "stale")
}
