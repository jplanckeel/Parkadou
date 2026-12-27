package push

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/jplanckeel/Parkadou/internal/atomicfile"
	"github.com/jplanckeel/Parkadou/internal/disk"
	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/source"
	"github.com/jplanckeel/Parkadou/internal/store"
)

const (
	// MaxAlerts borne le nombre d'alertes d'un abonnement.
	MaxAlerts        = 50
	maxSubscriptions = 20000
	rearmMargin      = 10
	senders          = 4
	queueSize        = 1000
	// idleTTL : un abonnement que le navigateur ne renouvelle plus est oublié.
	idleTTL = 60 * 24 * time.Hour
	// relevance : au-delà, une alerte non partie n'intéresse plus.
	relevance = 10 * time.Minute
	// openingGrace : une attraction fermée juste après l'ouverture du parc n'a
	// pas encore ouvert, ce n'est pas une panne.
	openingGrace = 30 * time.Minute
)

// Types d'alerte.
const (
	WaitBelow = "wait_below"
	Reopen    = "reopen"
	ShowStart = "show"
)

// errTransient marque un échec d'envoi qui vaut un nouvel essai.
var errTransient = errors.New("échec passager")

// ErrInvalid signale une demande refusée ; le texte complet est destiné à l'utilisateur.
var ErrInvalid = errors.New("abonnement invalide")

// Subscription est l'abonnement fourni par le navigateur.
type Subscription struct {
	Endpoint string `json:"endpoint"`
	Keys     struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
}

// Alert est une condition à surveiller.
type Alert struct {
	ID            string `json:"id"`
	Park          string `json:"park"`
	Entity        string `json:"entity"`
	Name          string `json:"name"`
	Type          string `json:"type"`
	Threshold     int    `json:"threshold,omitempty"`
	MinutesBefore int    `json:"minutes_before,omitempty"`
	Date          string `json:"date,omitempty"`
}

// Les jours sont ceux du parc (AAAA-MM-JJ) : la mémoire repart chaque matin.
type state struct {
	FiredOn    string          `json:"fired_on,omitempty"`    // wait_below envoyée
	SeenOn     string          `json:"seen_on,omitempty"`     // vue en service
	DownOn     string          `json:"down_on,omitempty"`     // arrêtée pendant l'ouverture
	ReopenedOn string          `json:"reopened_on,omitempty"` // reopen envoyée
	Sent       map[string]bool `json:"sent,omitempty"`        // séances déjà annoncées
}

type record struct {
	Subscription Subscription      `json:"subscription"`
	Lang         string            `json:"lang"`
	Alerts       []Alert           `json:"alerts"`
	State        map[string]*state `json:"state"`
	RefreshedAt  time.Time         `json:"refreshed_at"` // dernier envoi du navigateur
}

func (r *record) state(id string) *state {
	if r.State[id] == nil {
		r.State[id] = &state{}
	}
	return r.State[id]
}

type message struct {
	sub     Subscription
	alert   string
	payload []byte
	expires time.Time
	attempt int
}

type observed struct {
	park parks.Park
	sn   store.Snapshot
}

// Service garde les abonnements et envoie les alertes.
type Service struct {
	dir    string
	vapid  *vapid
	log    *slog.Logger
	parks  map[string]parks.Park
	latest func(slug string) (store.Snapshot, bool)
	hours  func(slug string) ([]source.Hours, error)
	client *http.Client
	queue  chan message
	retry  []time.Duration // attentes avant chaque nouvel essai
	Now    func() time.Time
	// Room refuse les écritures quand le disque est presque plein.
	Room func(dir string) error

	mu   sync.Mutex
	subs map[string]*record // clé : empreinte du point de terminaison

	// Relevés à évaluer : le dernier de chaque parc remplace le précédent.
	pendingMu sync.Mutex
	pending   map[string]observed
	wake      chan struct{}
}

// New charge la clé VAPID (créée au besoin) et les abonnements rangés dans dir.
func New(dir, contact string, list []parks.Park, latest func(string) (store.Snapshot, bool),
	hours func(string) ([]source.Hours, error), log *slog.Logger) (*Service, error) {
	if err := atomicfile.Private(dir); err != nil {
		return nil, err
	}
	v, err := loadVAPID(filepath.Join(dir, "vapid.json"), contact)
	if err != nil {
		return nil, err
	}
	s := &Service{dir: filepath.Join(dir, "subs"), vapid: v, log: log, parks: map[string]parks.Park{},
		latest: latest, hours: hours, queue: make(chan message, queueSize), Now: time.Now, subs: map[string]*record{},
		Room: disk.Check, retry: []time.Duration{5 * time.Second, 30 * time.Second, 2 * time.Minute},
		pending: map[string]observed{}, wake: make(chan struct{}, 1),
		client: &http.Client{Timeout: 10 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
	}
	for _, p := range list {
		s.parks[p.Slug] = p
	}
	entries, err := os.ReadDir(s.dir)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	for _, e := range entries {
		key, ok := strings.CutSuffix(e.Name(), ".json")
		if !ok {
			continue
		}
		var r record
		b, err := os.ReadFile(filepath.Join(s.dir, e.Name()))
		if err == nil {
			err = json.Unmarshal(b, &r)
		}
		if err != nil {
			log.Warn("abonnement illisible", "fichier", e.Name(), "err", err)
			continue
		}
		if r.State == nil {
			r.State = map[string]*state{}
		}
		if r.RefreshedAt.IsZero() {
			// Abonnement d'une version précédente.
			info, err := e.Info()
			if err != nil {
				return nil, err
			}
			r.RefreshedAt = info.ModTime()
		}
		s.subs[key] = &r
	}
	return s, nil
}

// PublicKey est la clé VAPID publique, en base64url.
func (s *Service) PublicKey() string { return s.vapid.public }

func keyOf(endpoint string) string {
	h := sha256.Sum256([]byte(endpoint))
	return hex.EncodeToString(h[:])
}

func (s *Service) path(key string) string { return filepath.Join(s.dir, key+".json") }

// save enregistre la mémoire d'un abonnement, s'il existe encore. Sur un disque
// presque plein elle reste seulement en mémoire. Verrou pris.
func (s *Service) save(key string) {
	r := s.subs[key]
	if r == nil {
		return
	}
	err := s.Room(s.dir)
	if err == nil {
		err = atomicfile.WriteJSON(s.path(key), r, 0o600)
	}
	if err != nil {
		s.log.Warn("abonnement non enregistré", "err", err)
	}
}

// Known indique si cette adresse est déjà abonnée.
func (s *Service) Known(endpoint string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.subs[keyOf(endpoint)] != nil
}

// day est le jour du parc à l'instant t.
func (s *Service) day(park string, t time.Time) (string, bool) {
	loc := s.parks[park].Location
	if loc == nil {
		return "", false
	}
	return t.In(loc).Format(time.DateOnly), true
}

// valid indique si l'alerte vaut le jour de son parc à l'instant t.
func (s *Service) valid(a Alert, t time.Time) bool {
	day, ok := s.day(a.Park, t)
	return ok && (a.Date == "" || a.Date == day)
}

// expired indique qu'une alerte ne vaudra plus jamais.
func (s *Service) expired(a Alert) bool {
	day, ok := s.day(a.Park, s.Now())
	return !ok || a.Date != "" && a.Date < day
}

// window est la plage d'ouverture normale d'un parc un jour donné.
type window struct{ open, close time.Time }

func (s *Service) window(park, day string) window {
	var w window
	hours, err := s.hours(park)
	if err != nil {
		s.log.Warn("horaires illisibles", "park", park, "err", err)
	}
	for _, h := range hours {
		if h.Date != day || h.Type != "OPERATING" {
			continue
		}
		if w.open.IsZero() || h.Open.Before(w.open) {
			w.open = h.Open
		}
		if h.Close.After(w.close) {
			w.close = h.Close
		}
	}
	return w
}

func (w window) known() bool { return !w.open.IsZero() }

func (w window) contains(t time.Time) bool { return !t.Before(w.open) && t.Before(w.close) }

// track retient ce qui distingue une vraie réouverture de l'ouverture du matin.
// Sans horaire connu, seule compte une attraction vue en service puis arrêtée.
func (st *state) track(status, day string, at time.Time, w window) (changed bool) {
	before := *st
	switch {
	case status == "OPERATING":
		// Avant l'ouverture (accès anticipé), cela ne compte pas.
		if !w.known() || w.contains(at) {
			st.SeenOn = day
		}
	case !w.known():
		if st.SeenOn == day {
			st.DownOn = day
		}
	case w.contains(at) && (status == "DOWN" || st.SeenOn == day || !at.Before(w.open.Add(openingGrace))):
		st.DownOn = day
	}
	return st.SeenOn != before.SeenOn || st.DownOn != before.DownOn
}

var idRE = regexp.MustCompile(`^[A-Za-z0-9._:-]{1,100}$`)

func invalid(format string, a ...any) error {
	return fmt.Errorf("%w : "+format, append([]any{ErrInvalid}, a...)...)
}

func (s *Service) validate(alerts []Alert) error {
	if len(alerts) > MaxAlerts {
		return invalid("%d alertes au plus", MaxAlerts)
	}
	seen := map[string]bool{}
	for _, a := range alerts {
		switch {
		case !idRE.MatchString(a.ID) || seen[a.ID]:
			return invalid("identifiant d'alerte absent, incorrect ou en double")
		case s.parks[a.Park].Slug == "":
			return invalid("parc inconnu")
		case !idRE.MatchString(a.Entity):
			return invalid("étape manquante")
		case utf8.RuneCountInString(a.Name) > 120:
			return invalid("nom trop long")
		case a.Type != WaitBelow && a.Type != Reopen && a.Type != ShowStart:
			return invalid("type d'alerte inconnu")
		case a.Type == WaitBelow && (a.Threshold < 0 || a.Threshold > 600):
			return invalid("seuil incorrect")
		case a.Type == ShowStart && (a.MinutesBefore < 0 || a.MinutesBefore > 240):
			return invalid("délai incorrect")
		}
		if a.Date != "" {
			if _, err := time.Parse(time.DateOnly, a.Date); err != nil {
				return invalid("date attendue au format AAAA-MM-JJ")
			}
		}
		seen[a.ID] = true
	}
	return nil
}

// Put remplace les alertes d'un abonnement ; une liste vide le supprime.
func (s *Service) Put(sub Subscription, lang string, alerts []Alert) error {
	if err := checkEndpoint(sub.Endpoint); err != nil {
		return invalid("%v", err)
	}
	if len(alerts) == 0 {
		return s.Delete(sub.Endpoint)
	}
	if _, _, err := parseKeys(sub.Keys.P256dh, sub.Keys.Auth); err != nil {
		return invalid("%v", err)
	}
	if err := s.validate(alerts); err != nil {
		return err
	}
	switch lang {
	case "fr", "en", "es", "de":
	default:
		lang = "fr"
	}
	alerts = slices.DeleteFunc(slices.Clone(alerts), s.expired)
	if len(alerts) == 0 {
		return s.Delete(sub.Endpoint)
	}
	if err := s.Room(s.dir); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	key := keyOf(sub.Endpoint)
	old := s.subs[key]
	if old == nil && len(s.subs) >= maxSubscriptions {
		return invalid("plus de place pour de nouveaux abonnements")
	}
	now := s.Now()
	r := &record{Subscription: sub, Lang: lang, Alerts: alerts, State: map[string]*state{}, RefreshedAt: now.UTC()}
	for _, a := range alerts {
		// Une alerte inchangée garde sa mémoire : elle ne sonne pas deux fois.
		if old != nil && old.State[a.ID] != nil && slices.Contains(old.Alerts, a) {
			r.State[a.ID] = old.State[a.ID]
		}
		if a.Type != Reopen || r.State[a.ID] != nil || !s.valid(a, now) {
			continue
		}
		// L'arrêt que la famille voit à l'écran compte déjà.
		if o, at, ok := s.observation(a); ok {
			day, _ := s.day(a.Park, now)
			if seen, _ := s.day(a.Park, at); seen == day {
				r.state(a.ID).track(o.Status, day, at, s.window(a.Park, day))
			}
		}
	}
	if err := atomicfile.WriteJSON(s.path(key), r, 0o600); err != nil {
		return err
	}
	s.subs[key] = r
	return nil
}

// Delete oublie un abonnement. Un abonnement inconnu n'est pas une erreur.
func (s *Service) Delete(endpoint string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.remove(keyOf(endpoint))
}

func (s *Service) remove(key string) error {
	delete(s.subs, key)
	if err := os.Remove(s.path(key)); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

func (s *Service) observation(a Alert) (source.Observation, time.Time, bool) {
	sn, ok := s.latest(a.Park)
	if !ok {
		return source.Observation{}, time.Time{}, false
	}
	for _, e := range sn.Entries {
		if e.ID == a.Entity {
			return e, sn.At, true
		}
	}
	return source.Observation{}, time.Time{}, false
}

// OnSnapshot note le relevé à évaluer, sans jamais bloquer le collecteur.
func (s *Service) OnSnapshot(p parks.Park, sn store.Snapshot) {
	s.pendingMu.Lock()
	s.pending[p.Slug] = observed{p, sn}
	s.pendingMu.Unlock()
	select {
	case s.wake <- struct{}{}:
	default:
	}
}

// evaluatePending évalue les relevés en attente.
func (s *Service) evaluatePending() {
	s.pendingMu.Lock()
	pending := s.pending
	s.pending = map[string]observed{}
	s.pendingMu.Unlock()
	for _, o := range pending {
		s.evaluate(o.park, o.sn)
	}
}

// evaluate traite les alertes d'attente et de réouverture du parc relevé.
func (s *Service) evaluate(p parks.Park, sn store.Snapshot) {
	day, ok := s.day(p.Slug, sn.At)
	// Un relevé ancien n'annonce plus rien.
	if !ok || s.Now().Sub(sn.At) > relevance {
		return
	}
	byID := map[string]source.Observation{}
	for _, e := range sn.Entries {
		byID[e.ID] = e
	}
	w := s.window(p.Slug, day)
	for _, key := range s.apply(p.Slug, day, sn.At, w, byID) {
		// Le verrou est rendu entre deux écritures, pour ne pas bloquer l'API.
		s.mu.Lock()
		s.save(key)
		s.mu.Unlock()
	}
}

// apply met à jour la mémoire des alertes et renvoie les abonnements modifiés.
func (s *Service) apply(park, day string, at time.Time, w window, byID map[string]source.Observation) (dirty []string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for key, r := range s.subs {
		changed := false
		for _, a := range r.Alerts {
			e, ok := byID[a.Entity]
			if a.Park != park || a.Type == ShowStart || !ok || !s.valid(a, at) {
				continue
			}
			st := r.state(a.ID)
			switch a.Type {
			case Reopen:
				if e.Status == "OPERATING" && st.DownOn == day && st.ReopenedOn != day &&
					(!w.known() || w.contains(at)) &&
					s.enqueue(key, r, a, text(r.Lang, Reopen, a.Name, 0), relevance) {
					st.ReopenedOn, changed = day, true
				}
				changed = st.track(e.Status, day, at, w) || changed
			case WaitBelow:
				if e.Wait == nil {
					continue
				}
				fired := st.FiredOn == day
				switch {
				case fired && *e.Wait > a.Threshold+rearmMargin:
					st.FiredOn, changed = "", true
				case !fired && e.Status == "OPERATING" && *e.Wait <= a.Threshold &&
					s.enqueue(key, r, a, text(r.Lang, WaitBelow, a.Name, *e.Wait), relevance):
					st.FiredOn, changed = day, true
				}
			}
		}
		if changed {
			dirty = append(dirty, key)
		}
	}
	return dirty
}

// expire oublie les alertes passées, les abonnements sans alerte et ceux que le
// navigateur ne renouvelle plus.
func (s *Service) expire() {
	now := s.Now()
	s.mu.Lock()
	defer s.mu.Unlock()
	for key, r := range s.subs {
		kept := slices.DeleteFunc(slices.Clone(r.Alerts), s.expired)
		if len(kept) == 0 || now.Sub(r.RefreshedAt) > idleTTL {
			if err := s.remove(key); err != nil {
				s.log.Warn("abonnement expiré non supprimé", "err", err)
			}
			continue
		}
		if len(kept) == len(r.Alerts) {
			continue
		}
		for _, a := range r.Alerts {
			if !slices.Contains(kept, a) {
				delete(r.State, a.ID)
			}
		}
		r.Alerts = kept
		s.save(key)
	}
}

// CheckShows annonce les séances qui approchent. À appeler chaque minute.
func (s *Service) CheckShows() {
	now := s.Now()
	s.mu.Lock()
	defer s.mu.Unlock()
	for key, r := range s.subs {
		changed := false
		for _, a := range r.Alerts {
			if a.Type != ShowStart || !s.valid(a, now) {
				continue
			}
			loc := s.parks[a.Park].Location
			e, _, ok := s.observation(a)
			if !ok {
				continue
			}
			st := r.state(a.ID)
			for _, show := range e.Showtimes {
				left := show.Start.Sub(now)
				id := show.Start.UTC().Format(time.RFC3339)
				// Jusqu'à une minute après le début, pour un délai de 0.
				if st.Sent[id] || left <= -time.Minute || left > time.Duration(a.MinutesBefore)*time.Minute {
					continue
				}
				if a.Date != "" && show.Start.In(loc).Format(time.DateOnly) != a.Date {
					continue
				}
				minutes := max(0, int((left+time.Minute-time.Second)/time.Minute))
				if !s.enqueue(key, r, a, text(r.Lang, ShowStart, a.Name, minutes), min(relevance, left+time.Minute)) {
					continue
				}
				if st.Sent == nil {
					st.Sent = map[string]bool{}
				}
				st.Sent[id], changed = true, true
			}
			for id := range st.Sent {
				if t, err := time.Parse(time.RFC3339, id); err != nil || now.Sub(t) > 24*time.Hour {
					delete(st.Sent, id)
					changed = true
				}
			}
		}
		if changed {
			s.save(key)
		}
	}
}

var texts = map[string]map[string][2]string{
	"fr": {WaitBelow: {"C'est le bon moment", "%[1]s : %[2]d min d'attente."},
		Reopen:    {"De nouveau ouvert", "%[1]s a rouvert."},
		ShowStart: {"Bientôt", "%[1]s commence dans %[2]d min."}},
	"en": {WaitBelow: {"Good time to go", "%[1]s: %[2]d min wait."},
		Reopen:    {"Open again", "%[1]s has reopened."},
		ShowStart: {"Starting soon", "%[1]s starts in %[2]d min."}},
	"es": {WaitBelow: {"Buen momento", "%[1]s: %[2]d min de espera."},
		Reopen:    {"Abierto de nuevo", "%[1]s ha vuelto a abrir."},
		ShowStart: {"Muy pronto", "%[1]s empieza en %[2]d min."}},
	"de": {WaitBelow: {"Jetzt lohnt es sich", "%[1]s: %[2]d Min. Wartezeit."},
		Reopen:    {"Wieder geöffnet", "%[1]s ist wieder geöffnet."},
		ShowStart: {"Gleich geht es los", "%[1]s beginnt in %[2]d Min."}},
}

func text(lang, kind, name string, n int) [2]string {
	t := texts[lang][kind]
	if name == "" {
		name = "Parkadou"
	}
	body := strings.NewReplacer("%[1]s", name, "%[2]d", fmt.Sprint(n)).Replace(t[1])
	return [2]string{t[0], body}
}

// enqueue met un message en file sans jamais bloquer, et dit s'il y est entré.
func (s *Service) enqueue(key string, r *record, a Alert, t [2]string, ttl time.Duration) bool {
	payload, err := json.Marshal(map[string]string{"title": t[0], "body": t[1], "url": "/", "tag": a.ID})
	if err != nil {
		return false
	}
	return s.push(message{sub: r.Subscription, alert: a.ID, payload: payload, expires: s.Now().Add(ttl)})
}

func (s *Service) push(m message) bool {
	select {
	case s.queue <- m:
		return true
	default:
		s.log.Warn("file d'alertes pleine, message reporté ou abandonné")
		return false
	}
}

// current reprend l'abonnement d'un message, s'il attend toujours cette alerte.
func (s *Service) current(m message) (Subscription, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r := s.subs[keyOf(m.sub.Endpoint)]
	if r == nil || !slices.ContainsFunc(r.Alerts, func(a Alert) bool { return a.ID == m.alert }) {
		return Subscription{}, false
	}
	return r.Subscription, true
}

// deliver envoie un message encore utile. En cas d'échec passager, il renvoie
// le message à retenter et le délai à attendre.
func (s *Service) deliver(ctx context.Context, m message) (again *message, wait time.Duration) {
	sub, ok := s.current(m)
	if !ok || !s.Now().Before(m.expires) {
		return nil, 0
	}
	m.sub = sub
	err := s.send(ctx, m)
	if err == nil {
		return nil, 0
	}
	s.log.Warn("alerte non envoyée", "err", err, "essai", m.attempt+1)
	if !errors.Is(err, errTransient) || m.attempt >= len(s.retry) {
		return nil, 0
	}
	wait = s.retry[m.attempt]
	if !s.Now().Add(wait).Before(m.expires) {
		return nil, 0
	}
	m.attempt++
	return &m, wait
}

func (s *Service) send(ctx context.Context, m message) error {
	if err := checkEndpoint(m.sub.Endpoint); err != nil {
		return err
	}
	body, err := Encrypt(m.payload, m.sub.Keys.P256dh, m.sub.Keys.Auth)
	if err != nil {
		return err
	}
	auth, err := s.vapid.authorization(m.sub.Endpoint, s.Now())
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, m.sub.Endpoint, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", auth)
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("Content-Encoding", "aes128gcm")
	// Une alerte périme vite.
	ttl := relevance
	if !m.expires.IsZero() {
		ttl = max(0, m.expires.Sub(s.Now()))
	}
	req.Header.Set("TTL", strconv.Itoa(int(ttl/time.Second)))
	// Un nouvel essai remplace le message que le service n'a pas encore remis.
	topic := sha256.Sum256([]byte(m.alert))
	req.Header.Set("Topic", hex.EncodeToString(topic[:16]))
	req.Header.Set("Urgency", "high")
	res, err := s.client.Do(req)
	if err != nil {
		// Sans l'adresse, qui identifie l'appareil.
		return fmt.Errorf("service push injoignable : %w", errTransient)
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4<<10))
	switch {
	case res.StatusCode == http.StatusNotFound || res.StatusCode == http.StatusGone:
		return s.Delete(m.sub.Endpoint)
	case res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= 500:
		return fmt.Errorf("service push : statut HTTP %d : %w", res.StatusCode, errTransient)
	case res.StatusCode >= 300:
		return fmt.Errorf("service push : statut HTTP %d", res.StatusCode)
	}
	return nil
}

// safely contient une panique : les alertes ne doivent pas arrêter les relevés.
func (s *Service) safely(f func()) {
	defer func() {
		if r := recover(); r != nil {
			s.log.Error("alertes interrompues", "err", r)
		}
	}()
	f()
}

// Run évalue les relevés, envoie les messages et surveille les séances jusqu'à
// l'arrêt.
func (s *Service) Run(ctx context.Context) {
	var wg sync.WaitGroup
	// Borne les messages en attente d'un nouvel essai.
	retries := make(chan struct{}, queueSize)
	for range senders {
		wg.Go(func() {
			for {
				select {
				case <-ctx.Done():
					return
				case m := <-s.queue:
					s.safely(func() {
						again, wait := s.deliver(ctx, m)
						if again == nil {
							return
						}
						select {
						case retries <- struct{}{}:
						default:
							return
						}
						wg.Go(func() {
							defer func() { <-retries }()
							select {
							case <-ctx.Done():
							case <-time.After(wait):
								s.push(*again)
							}
						})
					})
				}
			}
		})
	}
	wg.Go(func() {
		for {
			select {
			case <-ctx.Done():
				return
			case <-s.wake:
				s.safely(s.evaluatePending)
			}
		}
	})
	s.safely(s.expire)
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			wg.Wait()
			s.drain()
			return
		case <-t.C:
			s.safely(s.expire)
			s.safely(s.CheckShows)
		}
	}
}

// drain évalue le dernier relevé et tente une fois les messages restants, déjà
// marqués comme envoyés.
func (s *Service) drain() {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	s.safely(s.evaluatePending)
	for ctx.Err() == nil {
		select {
		case m := <-s.queue:
			s.safely(func() { s.deliver(ctx, m) })
		default:
			return
		}
	}
}
