package api

import (
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/jplanckeel/Parkadou/internal/disk"
	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/push"
	"github.com/jplanckeel/Parkadou/internal/share"
	"github.com/jplanckeel/Parkadou/internal/source"
	"github.com/jplanckeel/Parkadou/internal/store"
)

func TestSubscriptionLimit(t *testing.T) {
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	ps, err := push.New(t.TempDir(), "x", []parks.Park{{Slug: "a", Location: time.UTC}},
		func(string) (store.Snapshot, bool) { return store.Snapshot{}, false },
		func(string) ([]source.Hours, error) { return nil, nil }, log)
	if err != nil {
		t.Fatal(err)
	}
	ps.Room = func(string) error { return nil }
	h, _ := setup(t, Deps{Push: ps})
	ua, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	b64 := base64.RawURLEncoding
	body := func(n int) string {
		return fmt.Sprintf(`{"subscription":{"endpoint":"https://fcm.googleapis.com/%d","keys":{"p256dh":"%s","auth":"%s"}},`+
			`"alerts":[{"id":"w","park":"a","entity":"ride","type":"reopen"}]}`,
			n, b64.EncodeToString(ua.PublicKey().Bytes()), b64.EncodeToString(make([]byte, 16)))
	}
	const url = "/api/v1/push/subscription"
	for i := range 10 {
		if rec := do(h, "PUT", url, body(i)); rec.Code != 204 {
			t.Fatal(i, rec.Code, rec.Body)
		}
	}
	if rec := do(h, "PUT", url, body(10)); rec.Code != 429 || rec.Header().Get("Retry-After") == "" {
		t.Error("limite attendue", rec.Code)
	}
	if rec := do(h, "PUT", url, body(0)); rec.Code != 204 {
		t.Error("une mise à jour reste permise", rec.Code, rec.Body)
	}
	ps.Room = func(string) error { return disk.ErrLow }
	if rec := do(h, "PUT", url, body(0)); rec.Code != 507 || !strings.Contains(rec.Body.String(), "espace disque") {
		t.Error("disque plein", rec.Code, rec.Body)
	}
}

func TestShareQuotaStatus(t *testing.T) {
	s := share.New(t.TempDir())
	s.MaxBytes = 1
	h, _ := setup(t, Deps{Shares: s})
	rec := do(h, "POST", "/api/v1/shares", `{"trip":{"days":[]}}`)
	if rec.Code != 507 || !strings.Contains(rec.Body.String(), "plus de place") {
		t.Error(rec.Code, rec.Body)
	}
}
