package api

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jplanckeel/Parkadou/internal/collector"
	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/ratings"
	"github.com/jplanckeel/Parkadou/internal/store"
)

func setup(t *testing.T, deps Deps) (http.Handler, *collector.Collector) {
	t.Helper()
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	st, err := store.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	park := parks.Park{Slug: "a", Location: time.UTC, Sources: map[string]string{"fake": "a"}}
	col, err := collector.New(&fake{}, st, []parks.Park{park}, 5*time.Minute, log)
	if err != nil {
		t.Fatal(err)
	}
	col.Now = func() time.Time { return time.Date(2027, 4, 19, 10, 0, 0, 0, time.UTC) }
	if err := col.Once(context.Background()); err != nil {
		t.Fatal(err)
	}
	return New(col, st, log, deps), col
}

func do(h http.Handler, method, path, body string, header ...string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	for i := 0; i+1 < len(header); i += 2 {
		req.Header.Set(header[i], header[i+1])
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestFeatures(t *testing.T) {
	rt, err := ratings.Open(filepath.Join(t.TempDir(), "r.json"))
	if err != nil {
		t.Fatal(err)
	}
	h, _ := setup(t, Deps{Ratings: rt})
	check := func(method, path, body string, code int, contains string) {
		t.Helper()
		rec := do(h, method, path, body)
		if rec.Code != code || !strings.Contains(rec.Body.String(), contains) {
			t.Errorf("%s %s : %d %s", method, path, rec.Code, rec.Body)
		}
	}
	check("GET", "/api/v1/parks/a/forecast", "", 200, `"ride":{"basis":"estimation","days":0`)
	check("GET", "/api/v1/parks/a/forecast?date=x", "", 400, "date")
	check("GET", "/api/v1/parks/a/stats?entity=ride", "", 200, `"days":1,"by_hour":[{"h":10,"avg":25`)
	check("GET", "/api/v1/parks/a/stats?entity=none", "", 200, `"by_hour":[]`)
	check("GET", "/api/v1/calendar?from=2027-04-19&days=2", "", 200, `"date":"2027-04-20"`)
	check("GET", "/api/v1/calendar?days=121", "", 400, "days")
	check("GET", "/api/v1/weather?days=1", "", 200, `"basis":"climat"`)
	check("GET", "/api/v1/push/key", "", 503, "indisponibles")
	check("GET", "/api/v1/nope", "", 404, "adresse inconnue")
	check("POST", "/api/v1/calendar", "", 405, "méthode")
	check("PUT", "/api/v1/ratings/inconnu", `{"voter":"00000000-0000-0000-0000-000000000000","stars":3}`, 404, "étape")

	rec := do(h, "POST", "/api/v1/shares", `{"trip":{"days":[]}}`)
	var created struct{ ID, Token string }
	if rec.Code != 201 || json.Unmarshal(rec.Body.Bytes(), &created) != nil {
		t.Fatal(rec.Code, rec.Body)
	}
	url := "/api/v1/shares/" + created.ID
	check("PUT", url, `{"trip":{"days":[{"id":"1"}]},"rev":1}`, 401, "jeton")
	auth := []string{"Authorization", "Bearer " + created.Token}
	if rec := do(h, "PUT", url, `{"trip":{"days":[{"id":"1"}]},"rev":1}`, auth...); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"rev":2`) {
		t.Error(rec.Code, rec.Body)
	}
	if rec := do(h, "PUT", url, `{"trip":{"days":[{"id":"2"}]},"rev":1}`, auth...); rec.Code != 409 || !strings.Contains(rec.Body.String(), `"days":[{"id":"1"}]`) {
		t.Error(rec.Code, rec.Body)
	}
	check("GET", url, "", 200, `"rev":2`)
	if rec := do(h, "DELETE", url, "", auth...); rec.Code != 204 {
		t.Error(rec.Code, rec.Body)
	}
	check("GET", url, "", 404, "introuvable")
	check("POST", "/api/v1/shares", `{"trip":{"days":["`+strings.Repeat("x", 300<<10)+`"]}}`, 413, "volumineuse")
}

func TestRateLimit(t *testing.T) {
	for _, trust := range []bool{false, true} {
		h, _ := setup(t, Deps{TrustProxy: trust})
		last := 0
		for i := range 12 {
			// Une adresse annoncée différente à chaque fois.
			last = do(h, "POST", "/api/v1/shares", `{}`, "X-Forwarded-For", "10.0.0."+string(rune('a'+i))).Code
		}
		if want := map[bool]int{false: 429, true: 400}[trust]; last != want {
			t.Errorf("confiance=%v : %d, attendu %d", trust, last, want)
		}
	}
}

func TestStaticSite(t *testing.T) {
	dir := t.TempDir()
	os.MkdirAll(filepath.Join(dir, "assets"), 0o755)
	for name, body := range map[string]string{"index.html": "<html>accueil", "sw.js": "sw", "assets/app-1.js": "js"} {
		os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644)
	}
	h, _ := setup(t, Deps{WebDir: dir})
	for _, tc := range []struct {
		path, cache, body string
		code              int
	}{
		{"/", "no-cache", "accueil", 200},
		{"/index.html", "no-cache", "accueil", 200},
		{"/sejour/abc", "no-cache", "accueil", 200},
		{"/sw.js", "no-cache", "sw", 200},
		{"/assets/app-1.js", "immutable", "js", 200},
		{"/assets/absent.js", "", "", 404},
		{"/assets", "no-cache", "accueil", 200},
		{"/../../etc/passwd", "no-cache", "accueil", 200},
		{"/api/v1/nope", "", "adresse inconnue", 404},
		{"/healthz", "", "ok", 200},
	} {
		rec := do(h, "GET", tc.path, "")
		if rec.Code != tc.code || !strings.Contains(rec.Header().Get("Cache-Control"), tc.cache) || !strings.Contains(rec.Body.String(), tc.body) {
			t.Errorf("%s : %d %q %s", tc.path, rec.Code, rec.Header().Get("Cache-Control"), rec.Body)
		}
	}
}
