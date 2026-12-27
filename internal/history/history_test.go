package history

import (
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/source"
	"github.com/jplanckeel/Parkadou/internal/store"
)

func TestAggregates(t *testing.T) {
	st, err := store.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	p := parks.Park{Slug: "p", Location: time.UTC}
	add := func(at time.Time, wait *int) {
		t.Helper()
		err := st.Append(p, store.Snapshot{At: at, Entries: []source.Observation{
			{ID: "ride", Kind: source.Attraction, Status: "OPERATING", Wait: wait},
		}})
		if err != nil {
			t.Fatal(err)
		}
	}
	zero, ten := 0, 10
	day := time.Date(2027, 4, 19, 10, 0, 0, 0, time.UTC)
	add(day, &zero)
	add(day.Add(5*time.Minute), &ten)
	add(day.Add(10*time.Minute), nil) // une attente absente ne compte pas
	h := New(st, slog.New(slog.NewTextHandler(io.Discard, nil)))
	now := day.AddDate(0, 0, 1)
	stats := func() Stats {
		t.Helper()
		days, err := h.Days(p, now)
		if err != nil {
			t.Fatal(err)
		}
		return Summarize(days, "ride")
	}
	got := stats()
	if got.Days != 1 || got.ByHour[0] != (HourStat{10, 5, 0, 10}) || got.ByWeekday[0].Day != 1 {
		t.Errorf("%+v", got)
	}
	if _, err := os.Stat(filepath.Join(st.Dir(), "agg", "p", "2027-04-19.json")); err != nil {
		t.Error("résumé du jour passé non enregistré", err)
	}
	// Le jour en cours suit les nouveaux relevés.
	add(now, &ten)
	if stats().Days != 2 {
		t.Error("jour en cours absent")
	}
	add(now.Add(time.Minute), &zero)
	if r := stats().Recent; r[1].Avg != 5 {
		t.Errorf("jour en cours non rafraîchi : %+v", r)
	}
}
