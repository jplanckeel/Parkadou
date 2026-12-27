package weather

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

const sample = `{"daily":{"time":["2027-04-19"],"temperature_2m_min":[5],"temperature_2m_max":[15],
"precipitation_probability_max":[null],"weather_code":[3]},
"hourly":{"time":["2027-04-19T09:00"],"temperature_2m":[8],"apparent_temperature":[6],
"precipitation_probability":[20],"wind_speed_10m":[10],"weather_code":[3]}}`

func TestSingleFlightStaleAndClimate(t *testing.T) {
	var calls atomic.Int32
	var down atomic.Bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		if down.Load() {
			w.WriteHeader(500)
			return
		}
		time.Sleep(50 * time.Millisecond)
		io.WriteString(w, sample)
	}))
	defer srv.Close()
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	path := filepath.Join(t.TempDir(), "weather.json")
	s := New(srv.URL, path, log)
	from := time.Date(2027, 4, 19, 0, 0, 0, 0, time.UTC)

	var wg sync.WaitGroup
	for range 10 {
		wg.Go(func() { s.Range(context.Background(), from, 2) })
	}
	wg.Wait()
	got := s.Range(context.Background(), from, 2)
	if calls.Load() != 1 {
		t.Fatalf("un seul appel attendu, %d", calls.Load())
	}
	if got[0].Basis != "prevision" || got[0].RainProb != nil || len(got[0].Hours) != 1 {
		t.Errorf("prévision mal lue : %+v", got[0])
	}
	if got[1].Basis != "climat" || got[1].Max == nil || got[1].Hours != nil {
		t.Errorf("climat attendu : %+v", got[1])
	}

	// Redémarré en pleine panne, avec un cache périmé : on le sert quand même.
	down.Store(true)
	again := New(srv.URL, path, log)
	again.Now = func() time.Time { return time.Now().Add(3 * time.Hour) }
	if d := again.Range(context.Background(), from, 1); d[0].Basis != "prevision" {
		t.Errorf("données périmées attendues : %+v", d[0])
	}
}
