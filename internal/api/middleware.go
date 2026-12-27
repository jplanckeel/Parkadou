package api

import (
	"io/fs"
	"net"
	"net/http"
	"net/netip"
	"os"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"
)

type bucket struct {
	tokens float64
	at     time.Time
}

// limiter est un seau à jetons par adresse.
type limiter struct {
	burst float64
	every time.Duration // temps pour regagner un jeton
	now   func() time.Time

	mu      sync.Mutex
	buckets map[string]*bucket
}

func newLimiter(burst int, every time.Duration) *limiter {
	return &limiter{burst: float64(burst), every: every, now: time.Now, buckets: map[string]*bucket{}}
}

const maxBuckets = 20000

func (l *limiter) allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	b := l.buckets[key]
	if b == nil {
		if len(l.buckets) >= maxBuckets {
			full := time.Duration(l.burst) * l.every
			for k, v := range l.buckets {
				if now.Sub(v.at) >= full {
					delete(l.buckets, k)
				}
			}
			if len(l.buckets) >= maxBuckets {
				clear(l.buckets)
			}
		}
		b = &bucket{l.burst, now}
		l.buckets[key] = b
	}
	b.tokens = min(l.burst, b.tokens+float64(now.Sub(b.at))/float64(l.every))
	b.at = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

// clientKey identifie le visiteur. En IPv6 on regroupe par /64.
func clientKey(r *http.Request, trustProxy bool) string {
	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		ip = r.RemoteAddr
	}
	if values := r.Header.Values("X-Forwarded-For"); trustProxy && len(values) > 0 {
		// Seule la dernière adresse a été ajoutée par notre mandataire.
		parts := strings.Split(values[len(values)-1], ",")
		if v := strings.TrimSpace(parts[len(parts)-1]); v != "" {
			ip = v
		}
	}
	if a, err := netip.ParseAddr(ip); err == nil && a.Is6() && !a.Is4In6() {
		if p, err := a.Prefix(64); err == nil {
			return p.String()
		}
	}
	return ip
}

// handler pose les en-têtes, limite les écritures et aiguille entre l'API et le
// site.
func (s *server) handler(mux *http.ServeMux) http.Handler {
	writes := newLimiter(30, 2*time.Second)
	creations := newLimiter(10, time.Minute)
	mux.HandleFunc("/api/", s.unknown(mux))
	var site http.Handler
	if s.WebDir != "" {
		site = static(os.DirFS(s.WebDir))
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "same-origin")
		api := strings.HasPrefix(r.URL.Path, "/api/") || r.URL.Path == "/healthz"
		if !api && site != nil {
			site.ServeHTTP(w, r)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/v1/shares") {
			h.Set("Cache-Control", "no-store")
		}
		switch r.Method {
		case http.MethodPost, http.MethodPut, http.MethodDelete:
			key := clientKey(r, s.TrustProxy)
			ok, retry := writes.allow(key), "2"
			if ok && r.Method == http.MethodPost && r.URL.Path == "/api/v1/shares" {
				ok, retry = creations.allow(key), strconv.Itoa(60)
			}
			if !ok {
				h.Set("Retry-After", retry)
				s.fail(w, http.StatusTooManyRequests, "trop de requêtes, réessayez dans un instant")
				return
			}
		}
		mux.ServeHTTP(w, r)
	})
}

// unknown répond en JSON aux adresses ou méthodes inconnues de l'API.
func (s *server) unknown(mux *http.ServeMux) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		for _, m := range []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodDelete} {
			probe := r.Clone(r.Context())
			probe.Method = m
			if _, pattern := mux.Handler(probe); pattern != "/api/" && pattern != "" {
				s.fail(w, http.StatusMethodNotAllowed, "méthode non autorisée")
				return
			}
		}
		s.fail(w, http.StatusNotFound, "adresse inconnue")
	}
}

// static sert le site compilé. Une adresse inconnue renvoie index.html, pour
// que le site gère ses propres pages.
func static(files fs.FS) http.Handler {
	server := http.FileServerFS(files)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "méthode non autorisée", http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		info, err := fs.Stat(files, name)
		found := name != "" && err == nil && !info.IsDir()
		// Les fichiers de assets/ portent une empreinte dans leur nom.
		asset := strings.HasPrefix(name, "assets/")
		switch {
		case found && asset:
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		case found && name != "index.html":
			w.Header().Set("Cache-Control", "no-cache")
		case asset:
			http.NotFound(w, r)
			return
		default:
			w.Header().Set("Cache-Control", "no-cache")
			name = ""
		}
		// "/" sert index.html sans la redirection de FileServer.
		clone := r.Clone(r.Context())
		clone.URL.Path, clone.URL.RawPath = "/"+name, ""
		server.ServeHTTP(w, clone)
	})
}
