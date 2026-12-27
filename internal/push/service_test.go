package push

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jplanckeel/Parkadou/internal/disk"
	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/source"
	"github.com/jplanckeel/Parkadou/internal/store"
)

type fixture struct {
	t    *testing.T
	s    *Service
	dir  string
	park parks.Park
	sub  Subscription

	mu     sync.Mutex
	now    time.Time
	latest store.Snapshot
}

// at donne une heure du 19 avril 2027 plus days jours, à l'heure de Paris.
func (f *fixture) at(days, hour, minute int) time.Time {
	return time.Date(2027, 4, 19+days, hour, minute, 0, 0, f.park.Location)
}

func (f *fixture) clock(t time.Time) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.now = t
}

// newFixture ouvre un parc de 9 h à 21 h trois jours de suite.
func newFixture(t *testing.T, withHours bool) *fixture {
	t.Helper()
	loc, err := time.LoadLocation("Europe/Paris")
	if err != nil {
		t.Fatal(err)
	}
	f := &fixture{t: t, dir: filepath.Join(t.TempDir(), "push"), park: parks.Park{Slug: "p", Location: loc}}
	f.now = f.at(0, 8, 0)
	hours := func(string) (out []source.Hours, err error) {
		for d := range 3 {
			if withHours {
				day := f.at(d, 9, 0)
				out = append(out, source.Hours{Date: day.Format(time.DateOnly), Type: "OPERATING", Open: day, Close: f.at(d, 21, 0)})
			}
		}
		return out, nil
	}
	latest := func(string) (store.Snapshot, bool) {
		f.mu.Lock()
		defer f.mu.Unlock()
		return f.latest, !f.latest.At.IsZero()
	}
	f.s, err = New(f.dir, "x", []parks.Park{f.park}, latest, hours, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	f.s.Now = func() time.Time {
		f.mu.Lock()
		defer f.mu.Unlock()
		return f.now
	}
	f.s.Room = func(string) error { return nil }
	ua, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	f.sub.Endpoint = "https://fcm.googleapis.com/fcm/send/abc"
	f.sub.Keys.P256dh, f.sub.Keys.Auth = b64.EncodeToString(ua.PublicKey().Bytes()), b64.EncodeToString(make([]byte, 16))
	return f
}

func (f *fixture) put(alerts ...Alert) {
	f.t.Helper()
	if err := f.s.Put(f.sub, "fr", alerts); err != nil {
		f.t.Fatal(err)
	}
}

func (f *fixture) observe(at time.Time, status string, wait *int) {
	f.clock(at)
	sn := store.Snapshot{At: at, Entries: []source.Observation{{ID: "ride", Status: status, Wait: wait}}}
	f.mu.Lock()
	f.latest = sn
	f.mu.Unlock()
	f.s.OnSnapshot(f.park, sn)
}

func (f *fixture) sent() (tags string) {
	for len(f.s.queue) > 0 {
		var p map[string]string
		if err := json.Unmarshal((<-f.s.queue).payload, &p); err != nil {
			f.t.Fatal(err)
		}
		tags += p["tag"]
	}
	return tags
}

// step relève l'attraction et vérifie les alertes parties.
func (f *fixture) step(at time.Time, status string, wait int, want string) {
	f.t.Helper()
	var w *int
	if wait >= 0 {
		w = &wait
	}
	f.observe(at, status, w)
	f.s.evaluatePending()
	if got := f.sent(); got != want {
		f.t.Errorf("%s %s %d : envoyé %q, attendu %q", at.Format("02 15:04"), status, wait, got, want)
	}
}

var (
	waitAlert   = Alert{ID: "w", Park: "p", Entity: "ride", Type: WaitBelow, Threshold: 20}
	reopenAlert = Alert{ID: "r", Park: "p", Entity: "ride", Type: Reopen}
)

func TestWaitRearmsEachDay(t *testing.T) {
	f := newFixture(t, true)
	f.put(waitAlert)
	f.step(f.at(0, 10, 0), "OPERATING", 10, "w")
	f.step(f.at(0, 20, 0), "CLOSED", -1, "")
	f.step(f.at(0, 20, 5), "OPERATING", 10, "")
	f.step(f.at(1, 10, 0), "OPERATING", 10, "w")
}

func TestDateOnlyOnItsDay(t *testing.T) {
	f := newFixture(t, true)
	dated := waitAlert
	dated.Date = "2027-04-20"
	f.put(dated)
	// 23 h 30 UTC le 19 est déjà le 20 à Paris.
	f.step(f.at(0, 10, 0), "OPERATING", 10, "")
	f.step(time.Date(2027, 4, 19, 22, 30, 0, 0, time.UTC), "OPERATING", 10, "w")
	f.clock(f.at(2, 0, 1))
	f.s.expire()
	if len(f.s.subs) != 0 {
		t.Error("alerte passée conservée")
	}
	if _, err := os.Stat(f.s.path(keyOf(f.sub.Endpoint))); !errors.Is(err, os.ErrNotExist) {
		t.Error("fichier conservé", err)
	}
	f.put(dated) // déjà passée : rien n'est enregistré
	if len(f.s.subs) != 0 {
		t.Error("alerte passée acceptée")
	}
}

func TestPrunePartialAndIdle(t *testing.T) {
	f := newFixture(t, true)
	old := waitAlert
	old.ID, old.Date = "old", "2027-04-19"
	f.put(old, waitAlert)
	f.clock(f.at(1, 8, 0))
	f.s.expire()
	if r := f.s.subs[keyOf(f.sub.Endpoint)]; r == nil || len(r.Alerts) != 1 || r.Alerts[0].ID != "w" {
		t.Fatal("seule l'alerte passée doit partir", r)
	}
	f.clock(f.at(0, 8, 0).Add(idleTTL + time.Minute))
	f.s.expire()
	if len(f.s.subs) != 0 {
		t.Error("abonnement non renouvelé conservé")
	}
}

func TestReopen(t *testing.T) {
	f := newFixture(t, true)
	f.put(reopenAlert)
	// Ouverture ordinaire, y compris après un accès anticipé.
	f.step(f.at(0, 7, 0), "CLOSED", -1, "")
	f.step(f.at(0, 8, 40), "OPERATING", 5, "")
	f.step(f.at(0, 8, 55), "CLOSED", -1, "")
	f.step(f.at(0, 9, 10), "CLOSED", -1, "")
	f.step(f.at(0, 9, 20), "OPERATING", 5, "")
	// Vraie panne, puis une seule annonce dans la journée.
	f.step(f.at(0, 11, 0), "DOWN", -1, "")
	f.step(f.at(0, 11, 30), "OPERATING", 5, "r")
	f.step(f.at(0, 14, 0), "DOWN", -1, "")
	f.step(f.at(0, 14, 30), "OPERATING", 5, "")
	// Le lendemain : fermée toute la nuit puis à l'heure, rien.
	f.step(f.at(0, 22, 0), "CLOSED", -1, "")
	f.step(f.at(1, 9, 0), "OPERATING", 5, "")
	// Fermée bien après l'ouverture puis rouverte : annonce.
	f.step(f.at(2, 10, 0), "CLOSED", -1, "")
	f.step(f.at(2, 12, 0), "OPERATING", 5, "r")
}

func TestReopenSeededAtSubscription(t *testing.T) {
	f := newFixture(t, true)
	f.observe(f.at(0, 11, 0), "DOWN", nil)
	f.s.pending = map[string]observed{}
	f.put(reopenAlert)
	f.step(f.at(0, 11, 30), "OPERATING", 5, "r")
}

func TestReopenWithoutHours(t *testing.T) {
	f := newFixture(t, false)
	f.put(reopenAlert)
	f.step(f.at(0, 7, 0), "CLOSED", -1, "")
	f.step(f.at(0, 9, 0), "OPERATING", 5, "")
	f.step(f.at(0, 11, 0), "DOWN", -1, "")
	f.step(f.at(0, 11, 30), "OPERATING", 5, "r")
}

func TestQueueFullIsNotMarked(t *testing.T) {
	f := newFixture(t, true)
	f.put(waitAlert)
	f.s.queue = make(chan message)
	f.step(f.at(0, 10, 0), "OPERATING", 10, "")
	f.s.queue = make(chan message, 1)
	f.step(f.at(0, 10, 5), "OPERATING", 10, "w")
}

func TestOnSnapshotNeverBlocks(t *testing.T) {
	f := newFixture(t, true)
	f.put(waitAlert)
	f.s.mu.Lock()
	done := make(chan struct{})
	go func() {
		defer close(done)
		wait := 50
		for range 100 {
			f.observe(f.at(0, 10, 0), "OPERATING", &wait)
		}
		low := 10
		f.observe(f.at(0, 10, 0), "OPERATING", &low)
	}()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("le collecteur est bloqué")
	}
	if len(f.s.pending) != 1 {
		t.Error("un seul relevé en attente par parc", len(f.s.pending))
	}
	f.s.mu.Unlock()

	// À l'arrêt, le dernier relevé est évalué et son alerte envoyée.
	var calls atomic.Int32
	f.s.client.Transport = transport(func(*http.Request) (*http.Response, error) {
		calls.Add(1)
		return &http.Response{StatusCode: http.StatusCreated, Body: http.NoBody}, nil
	})
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	f.s.Run(ctx)
	if calls.Load() != 1 {
		t.Error("un envoi attendu", calls.Load())
	}
}

func TestRetries(t *testing.T) {
	f := newFixture(t, true)
	f.put(waitAlert)
	f.s.retry = []time.Duration{time.Millisecond, time.Millisecond}
	var calls atomic.Int32
	status := []int{http.StatusServiceUnavailable, http.StatusTooManyRequests, http.StatusCreated}
	f.s.client.Transport = transport(func(r *http.Request) (*http.Response, error) {
		if r.Header.Get("Topic") == "" {
			t.Error("Topic absent")
		}
		n := calls.Add(1)
		return &http.Response{StatusCode: status[min(int(n), len(status))-1], Body: http.NoBody}, nil
	})
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { defer close(done); f.s.Run(ctx) }()
	wait := 10
	f.observe(f.at(0, 10, 0), "OPERATING", &wait)
	for end := time.Now().Add(5 * time.Second); calls.Load() < 3 && time.Now().Before(end); {
		time.Sleep(time.Millisecond)
	}
	time.Sleep(20 * time.Millisecond)
	cancel()
	<-done
	if calls.Load() != 3 {
		t.Error("deux échecs puis un succès, sans doublon", calls.Load())
	}
}

func TestDeliverGivesUp(t *testing.T) {
	f := newFixture(t, true)
	f.put(waitAlert)
	calls, code := 0, http.StatusBadGateway
	var failure error
	f.s.client.Transport = transport(func(*http.Request) (*http.Response, error) {
		calls++
		return &http.Response{StatusCode: code, Body: http.NoBody}, failure
	})
	now := f.at(0, 8, 0)
	m := message{sub: f.sub, alert: "w", payload: []byte("{}"), expires: now.Add(relevance)}
	ctx := context.Background()
	if again, _ := f.s.deliver(ctx, m); again == nil || again.attempt != 1 {
		t.Error("5xx : nouvel essai attendu")
	}
	failure = context.DeadlineExceeded
	if again, _ := f.s.deliver(ctx, m); again == nil {
		t.Error("délai dépassé : nouvel essai attendu")
	}
	failure, code = nil, http.StatusBadRequest
	if again, _ := f.s.deliver(ctx, m); again != nil {
		t.Error("400 : pas de nouvel essai")
	}
	code = http.StatusBadGateway
	last := m
	last.attempt = len(f.s.retry)
	if again, _ := f.s.deliver(ctx, last); again != nil {
		t.Error("essais épuisés")
	}
	before := calls
	gone := m
	gone.alert = "retirée"
	f.s.deliver(ctx, gone)
	f.clock(now.Add(relevance))
	f.s.deliver(ctx, m)
	if calls != before {
		t.Error("alerte retirée ou périmée : aucun envoi")
	}
}

func TestPushDiskAndPermissions(t *testing.T) {
	f := newFixture(t, true)
	f.put(waitAlert)
	for path, want := range map[string]os.FileMode{
		f.dir: 0o700, f.s.dir: 0o700, f.s.path(keyOf(f.sub.Endpoint)): 0o600,
	} {
		if st, err := os.Stat(path); err != nil || st.Mode().Perm() != want {
			t.Error(path, st.Mode().Perm(), err)
		}
	}
	f.s.Room = func(string) error { return disk.ErrLow }
	if err := f.s.Put(f.sub, "fr", []Alert{reopenAlert}); !errors.Is(err, disk.ErrLow) {
		t.Error("refus attendu", err)
	}
	if err := f.s.Put(f.sub, "fr", nil); err != nil || len(f.s.subs) != 0 {
		t.Error("la suppression reste permise", err)
	}
}
