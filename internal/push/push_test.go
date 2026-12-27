package push

import (
	"context"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/source"
	"github.com/jplanckeel/Parkadou/internal/store"
)

func dec(t *testing.T, s string) []byte {
	t.Helper()
	b, err := decode(s)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// Vecteur de la RFC 8291, section 5 et annexe A.
func TestRFC8291(t *testing.T) {
	ua, err := ecdh.P256().NewPublicKey(dec(t, "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"))
	if err != nil {
		t.Fatal(err)
	}
	as, err := ecdh.P256().NewPrivateKey(dec(t, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"))
	if err != nil {
		t.Fatal(err)
	}
	got, err := seal([]byte("When I grow up, I want to be a watermelon"), dec(t, "BTBZMqHH6r4Tts7J_aSIgg"), dec(t, "DGv6ra1nlYgDCS1FRnbzlw"), ua, as)
	if err != nil {
		t.Fatal(err)
	}
	want := "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
	if b64.EncodeToString(got) != want {
		t.Errorf("chiffrement incorrect :\n%s", b64.EncodeToString(got))
	}
}

func TestVAPID(t *testing.T) {
	path := filepath.Join(t.TempDir(), "vapid.json")
	v, err := loadVAPID(path, "mailto:a@b.c")
	if err != nil {
		t.Fatal(err)
	}
	again, err := loadVAPID(path, "x")
	if err != nil || again.public != v.public {
		t.Fatal("la clé doit être conservée", err)
	}
	if st, _ := os.Stat(path); st.Mode().Perm() != 0o600 {
		t.Error("droits", st.Mode())
	}
	auth, err := v.authorization("https://fcm.googleapis.com/fcm/send/abc", time.Now())
	if err != nil {
		t.Fatal(err)
	}
	jwt, _, _ := strings.Cut(strings.TrimPrefix(auth, "vapid t="), ", k=")
	parts := strings.Split(jwt, ".")
	if len(parts) != 3 {
		t.Fatal(jwt)
	}
	pub, err := ecdsa.ParseUncompressedPublicKey(elliptic.P256(), dec(t, v.public))
	if err != nil {
		t.Fatal(err)
	}
	sig, h := dec(t, parts[2]), sha256.Sum256([]byte(parts[0]+"."+parts[1]))
	if !ecdsa.Verify(pub, h[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:])) {
		t.Error("signature invalide")
	}
	if !strings.Contains(string(dec(t, parts[1])), `"aud":"https://fcm.googleapis.com"`) {
		t.Error("audience incorrecte")
	}
}

func TestEndpointAllowlist(t *testing.T) {
	for url, ok := range map[string]bool{
		"https://fcm.googleapis.com/x": true, "https://web.push.apple.com/x": true,
		"https://updates.push.services.mozilla.com/x": true, "https://db5.notify.windows.com/?t=1": true,
		"http://fcm.googleapis.com/x": false, "https://127.0.0.1/x": false, "https://localhost/x": false,
		"https://evil.com/x": false, "https://fcm.googleapis.com.evil.com/x": false,
		"https://evilpush.apple.com/x": false, "https://a@fcm.googleapis.com/x": false,
		"https://fcm.googleapis.com:8443/x": false,
	} {
		if (checkEndpoint(url) == nil) != ok {
			t.Errorf("%s : autorisé=%v attendu", url, ok)
		}
	}
}

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestAlerts(t *testing.T) {
	now := time.Date(2027, 4, 19, 10, 0, 0, 0, time.UTC)
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	park := parks.Park{Slug: "p", Location: time.UTC}
	var snap store.Snapshot
	observe := func(status string, wait int) {
		snap = store.Snapshot{At: now, Entries: []source.Observation{
			{ID: "ride", Status: status, Wait: &wait},
			{ID: "parade", Status: "OPERATING", Showtimes: []source.Slot{{Start: now.Add(30 * time.Minute)}}},
		}}
	}
	observe("CLOSED", 50)
	dir := t.TempDir()
	latest := func(string) (store.Snapshot, bool) { return snap, true }
	hours := func(string) ([]source.Hours, error) { return nil, nil }
	s, err := New(dir, "x", []parks.Park{park}, latest, hours, log)
	if err != nil {
		t.Fatal(err)
	}
	s.Now = func() time.Time { return now }

	ua, _ := ecdh.P256().GenerateKey(rand.Reader)
	var sub Subscription
	sub.Endpoint = "https://fcm.googleapis.com/fcm/send/abc"
	sub.Keys.P256dh, sub.Keys.Auth = b64.EncodeToString(ua.PublicKey().Bytes()), b64.EncodeToString(make([]byte, 16))
	alerts := []Alert{
		{ID: "w", Park: "p", Entity: "ride", Name: "Manège", Type: WaitBelow, Threshold: 20},
		{ID: "r", Park: "p", Entity: "ride", Name: "Manège", Type: Reopen},
		{ID: "s", Park: "p", Entity: "parade", Name: "Parade", Type: ShowStart, MinutesBefore: 20},
		{ID: "d", Park: "p", Entity: "ride", Type: WaitBelow, Threshold: 90, Date: "2027-04-20"},
	}
	if err := s.Put(sub, "en", alerts); err != nil {
		t.Fatal(err)
	}
	sent := func() (tags string) {
		for len(s.queue) > 0 {
			var p map[string]string
			json.Unmarshal((<-s.queue).payload, &p)
			tags += p["tag"]
		}
		return tags
	}
	step := func(status string, wait int, want string) {
		t.Helper()
		observe(status, wait)
		s.OnSnapshot(park, snap)
		s.evaluatePending()
		if got := sent(); got != want {
			t.Errorf("%s %d : envoyé %q, attendu %q", status, wait, got, want)
		}
	}
	step("CLOSED", 10, "")     // fermé : pas d'alerte d'attente
	step("OPERATING", 20, "w") // première ouverture : pas une réouverture
	step("OPERATING", 15, "")  // une seule fois
	step("OPERATING", 30, "")  // pas encore réarmée
	step("OPERATING", 15, "")
	step("OPERATING", 31, "")
	step("OPERATING", 15, "w")

	s.CheckShows()
	if got := sent(); got != "" {
		t.Error("trop tôt :", got)
	}
	now = now.Add(11 * time.Minute) // la séance reste fixée à 10 h 30
	s.CheckShows()
	s.CheckShows()
	if got := sent(); got != "s" {
		t.Error("une annonce attendue :", got)
	}

	// Rechargé depuis le disque, avec la même mémoire ; un 410 supprime tout.
	again, err := New(dir, "x", []parks.Park{park}, latest, hours, log)
	if err != nil || len(again.subs) != 1 || again.subs[keyOf(sub.Endpoint)].State["w"].FiredOn != "2027-04-19" {
		t.Fatal("abonnement non rechargé", err)
	}
	again.client.Transport = transport(func(r *http.Request) (*http.Response, error) {
		if r.Header.Get("Content-Encoding") != "aes128gcm" || !strings.HasPrefix(r.Header.Get("Authorization"), "vapid ") {
			t.Error("en-têtes", r.Header)
		}
		return &http.Response{StatusCode: http.StatusGone, Body: http.NoBody}, nil
	})
	if err := again.send(context.Background(), message{sub: sub, payload: []byte("{}")}); err != nil || len(again.subs) != 0 {
		t.Error("410 : abonnement à supprimer", err)
	}

	sub.Endpoint = "https://example.com/x"
	if err := s.Put(sub, "fr", alerts); !errors.Is(err, ErrInvalid) {
		t.Error("hôte refusé attendu", err)
	}
}
