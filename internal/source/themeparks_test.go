package source

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path"
	"testing"
	"time"
)

func fixtures(t *testing.T) *ThemeParks {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, "testdata/"+path.Base(r.URL.Path)+".json")
	}))
	t.Cleanup(srv.Close)
	return NewThemeParks(srv.URL)
}

func TestLive(t *testing.T) {
	obs, err := fixtures(t).Live(context.Background(), "p")
	if err != nil {
		t.Fatal(err)
	}
	if len(obs) != 5 {
		t.Fatalf("5 étapes attendues (hôtel ignoré), reçu %d", len(obs))
	}
	by := map[string]Observation{}
	for _, o := range obs {
		by[o.ID] = o
	}
	if w := by["peter"].Wait; w == nil || *w != 70 {
		t.Errorf("Peter Pan : 70 attendu, reçu %v", w)
	}
	if w := by["alice"].Wait; w == nil || *w != 0 {
		t.Errorf("une attente de 0 doit rester 0, reçu %v", w)
	}
	if by["galleon"].Wait != nil || by["castle"].Wait != nil {
		t.Error("une attente absente doit rester vide")
	}
	if s := by["parade"].Showtimes; len(s) != 1 || s[0].End != nil {
		t.Errorf("séance mal lue : %+v", s)
	}
}

func TestPlacesAndHours(t *testing.T) {
	tp := fixtures(t)
	pl, err := tp.Places(context.Background(), "p")
	if err != nil || len(pl) != 2 || pl[0].Lat == nil || pl[1].Lat != nil {
		t.Fatalf("lieux mal lus : %+v, %v", pl, err)
	}
	h, err := tp.Hours(context.Background(), "p")
	if err != nil || len(h) != 2 || h[0].Type != "EXTRA_HOURS" {
		t.Fatalf("horaires mal lus : %+v, %v", h, err)
	}
}

func TestRetry(t *testing.T) {
	for _, tc := range []struct {
		name            string
		status, failFor int
		calls           int
		ok              bool
	}{
		{"panne passagère", 503, 1, 2, true},
		{"trop de requêtes", 429, 2, 3, true},
		{"panne durable", 500, 99, 3, false},
		{"introuvable, sans réessai", 404, 99, 1, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if calls++; calls <= tc.failFor {
					w.WriteHeader(tc.status)
					return
				}
				http.ServeFile(w, r, "testdata/live.json")
			}))
			defer srv.Close()
			tp := NewThemeParks(srv.URL)
			tp.retryWait = time.Millisecond
			_, err := tp.Live(context.Background(), "p")
			if (err == nil) != tc.ok || calls != tc.calls {
				t.Fatalf("err=%v, appels=%d (attendu %d)", err, calls, tc.calls)
			}
		})
	}
}

func TestPaidVirtualAndHours(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Write([]byte(`{"liveData":[
{"id":"a","entityType":"ATTRACTION","queue":{"PAID_RETURN_TIME":{"state":"AVAILABLE","price":{"amount":1600,"currency":"EUR"},"returnStart":"2026-12-27T16:05:00+01:00","returnEnd":"2026-12-27T17:05:00+01:00"},"RETURN_TIME":{"state":"FINISHED","returnStart":null,"returnEnd":null}}},
{"id":"r","entityType":"RESTAURANT","operatingHours":[{"type":"OPERATING","startTime":"2026-12-27T11:30:00+01:00","endTime":"2026-12-27T21:30:00+01:00"}]}]}`))
	}))
	defer srv.Close()
	obs, err := NewThemeParks(srv.URL).Live(context.Background(), "p")
	if err != nil {
		t.Fatal(err)
	}
	if p := obs[0].Premier; p == nil || p.Price == nil || *p.Price != 1600 || p.End == nil {
		t.Errorf("premier : %+v", p)
	}
	if v := obs[0].Virtual; v == nil || v.State != "FINISHED" || v.Start != nil {
		t.Errorf("virtual : %+v", v)
	}
	if obs[0].Wait != nil || len(obs[1].Hours) != 1 || obs[1].Premier != nil {
		t.Errorf("%+v", obs)
	}
}
