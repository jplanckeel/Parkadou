package collector

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/source"
	"github.com/jplanckeel/Parkadou/internal/store"
)

// fakeSource échoue sur demande, parc par parc.
type fakeSource struct {
	liveErr, placesErr map[string]error
	places             map[string]int
}

func (f *fakeSource) Name() string { return "fake" }
func (f *fakeSource) Live(_ context.Context, id string) ([]source.Observation, error) {
	if err := f.liveErr[id]; err != nil {
		return nil, err
	}
	return []source.Observation{{ID: "ride", Name: "Manège", Kind: source.Attraction, Status: "OPERATING"}}, nil
}
func (f *fakeSource) Places(_ context.Context, id string) ([]source.Place, error) {
	f.places[id]++
	return []source.Place{{ID: "ride", Name: "Manège"}}, f.placesErr[id]
}
func (f *fakeSource) Hours(context.Context, string) ([]source.Hours, error) { return nil, nil }

type fixture struct {
	*Collector
	src *fakeSource
	st  *store.Store
	now time.Time
}

func setup(t *testing.T) *fixture {
	t.Helper()
	paris, err := time.LoadLocation("Europe/Paris")
	if err != nil {
		t.Fatal(err)
	}
	st, err := store.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	f := &fixture{src: &fakeSource{liveErr: map[string]error{}, placesErr: map[string]error{}, places: map[string]int{}}, st: st,
		now: time.Date(2027, 4, 19, 10, 0, 0, 0, paris)}
	list := []parks.Park{
		{Slug: "un", Location: paris, Sources: map[string]string{"fake": "1"}},
		{Slug: "deux", Location: paris, Sources: map[string]string{"fake": "2"}},
	}
	if f.Collector, err = New(f.src, st, list, 5*time.Minute, slog.New(slog.NewTextHandler(io.Discard, nil))); err != nil {
		t.Fatal(err)
	}
	f.Now = func() time.Time { return f.now }
	return f
}

func TestOneParkFailingKeepsOthers(t *testing.T) {
	f := setup(t)
	f.src.liveErr["1"] = errors.New("panne")
	if err := f.Once(t.Context()); err == nil {
		t.Fatal("l'échec d'un parc doit être signalé")
	}
	if _, ok := f.Latest("un"); ok {
		t.Error("un relevé échoué ne doit pas être gardé")
	}
	if _, ok := f.Latest("deux"); !ok {
		t.Error("le second parc devait être relevé")
	}
	if got, _ := f.st.Day("deux", "2027-04-19"); len(got) != 1 {
		t.Errorf("relevés enregistrés = %d, attendu 1", len(got))
	}
}

func TestMissingWaitStaysMissing(t *testing.T) {
	f := setup(t)
	if err := f.Once(t.Context()); err != nil {
		t.Fatal(err)
	}
	got, err := f.st.Latest("un")
	if err != nil || got == nil {
		t.Fatalf("relevé illisible : %v", err)
	}
	if got.Entries[0].Wait != nil {
		t.Error("une attente absente ne doit pas devenir 0")
	}
}

func TestReferenceIsRefreshedEverySixHours(t *testing.T) {
	f := setup(t)
	for _, step := range []struct {
		after time.Duration
		want  int
	}{{0, 1}, {5 * time.Minute, 1}, {referenceEvery, 2}} {
		f.now = f.now.Add(step.after)
		if err := f.Once(t.Context()); err != nil {
			t.Fatal(err)
		}
		if f.src.places["1"] != step.want {
			t.Errorf("après %s : %d lectures des lieux, attendu %d", step.after, f.src.places["1"], step.want)
		}
	}
}

func TestReferenceFailureIsRetriedAndNotFatal(t *testing.T) {
	f := setup(t)
	f.src.placesErr["1"] = errors.New("panne")
	for range 2 {
		if err := f.Once(t.Context()); err != nil {
			t.Fatalf("les lieux ne doivent pas faire échouer le relevé : %v", err)
		}
	}
	if f.src.places["1"] != 2 {
		t.Errorf("lectures = %d, attendu 2 : un échec se retente au tour suivant", f.src.places["1"])
	}
}

func TestStaleAfterThreeIntervals(t *testing.T) {
	f := setup(t)
	if len(f.Stale()) != 2 {
		t.Fatal("sans relevé, tous les parcs sont en retard")
	}
	if err := f.Once(t.Context()); err != nil {
		t.Fatal(err)
	}
	f.now = f.now.Add(15 * time.Minute)
	if s := f.Stale(); len(s) != 0 {
		t.Errorf("à trois intervalles pile : %v", s)
	}
	f.now = f.now.Add(time.Second)
	if s := f.Stale(); len(s) != 2 {
		t.Errorf("au-delà : %v", s)
	}
}

func TestLatestSurvivesRestart(t *testing.T) {
	f := setup(t)
	if err := f.Once(t.Context()); err != nil {
		t.Fatal(err)
	}
	again, err := New(f.src, f.st, f.Parks, f.Interval, f.Log)
	if err != nil {
		t.Fatal(err)
	}
	if sn, ok := again.Latest("un"); !ok || !sn.At.Equal(f.now) {
		t.Errorf("relevé repris = %v, %v", sn.At, ok)
	}
}

func TestPanickingListenerDoesNotStopCollection(t *testing.T) {
	f := setup(t)
	calls := 0
	f.OnSnapshot = func(parks.Park, store.Snapshot) { calls++; panic("oups") }
	if err := f.Once(t.Context()); err != nil {
		t.Fatal(err)
	}
	if calls != 2 {
		t.Errorf("appels = %d, attendu 2", calls)
	}
}
