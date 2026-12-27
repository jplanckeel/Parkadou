package store

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/source"
)

func paris(t *testing.T) parks.Park {
	t.Helper()
	loc, err := time.LoadLocation("Europe/Paris")
	if err != nil {
		t.Fatal(err)
	}
	return parks.Park{Slug: "demo", Location: loc}
}

func TestDayFollowsParkTimezone(t *testing.T) {
	st, _ := Open(t.TempDir())
	// 22 h 30 UTC le 19 avril = 0 h 30 le 20 avril à Paris.
	at := time.Date(2027, 4, 19, 22, 30, 0, 0, time.UTC)
	if err := st.Append(paris(t), Snapshot{At: at}); err != nil {
		t.Fatal(err)
	}
	if d, _ := st.Days("demo"); len(d) != 1 || d[0] != "2027-04-20" {
		t.Fatalf("jour de Paris attendu, reçu %v", d)
	}
}

func TestSurvivesTruncatedLine(t *testing.T) {
	st, _ := Open(t.TempDir())
	p, at := paris(t), time.Date(2027, 4, 19, 8, 0, 0, 0, time.UTC)
	if err := st.Append(p, Snapshot{At: at}); err != nil {
		t.Fatal(err)
	}
	f, err := os.OpenFile(st.liveFile("demo", "2027-04-19"), os.O_APPEND|os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	f.WriteString(`{"at":"2027-04-19T08:05`) // coupure de courant
	f.Close()
	if err := st.Append(p, Snapshot{At: at.Add(10 * time.Minute)}); err != nil {
		t.Fatal(err)
	}
	if day, err := st.Day("demo", "2027-04-19"); err != nil || len(day) != 2 {
		t.Fatalf("2 relevés valides attendus, reçu %d, %v", len(day), err)
	}
	if l, _ := st.Latest("demo"); l == nil || !l.At.Equal(at.Add(10*time.Minute)) {
		t.Fatalf("dernier relevé incorrect : %+v", l)
	}
}

func TestHoursKeepPast(t *testing.T) {
	st, _ := Open(t.TempDir())
	h := func(d int, typ string) source.Hours {
		o := time.Date(2027, 4, d, 7, 0, 0, 0, time.UTC)
		return source.Hours{Date: o.Format(time.DateOnly), Type: typ, Open: o, Close: o.Add(time.Hour)}
	}
	st.SaveHours("demo", []source.Hours{h(19, "OPERATING"), h(20, "OPERATING"), h(20, "EXTRA_HOURS")})
	st.SaveHours("demo", []source.Hours{h(20, "OPERATING"), h(21, "OPERATING")})
	got, err := st.Hours("demo")
	if err != nil || len(got) != 3 || got[0].Date != "2027-04-19" {
		t.Fatalf("le passé doit rester et le 20 être remplacé : %+v, %v", got, err)
	}
}

func TestReadsOldLines(t *testing.T) {
	st, _ := Open(t.TempDir())
	if err := os.MkdirAll(filepath.Dir(st.liveFile("demo", "2027-04-19")), 0o755); err != nil {
		t.Fatal(err)
	}
	old := `{"at":"2027-04-19T08:00:00Z","source":"themeparks","entries":[{"id":"a","name":"A","kind":"attraction","status":"OPERATING","wait":0,"updated_at":"2027-04-19T08:00:00Z"}]}` + "\n"
	if err := os.WriteFile(st.liveFile("demo", "2027-04-19"), []byte(old), 0o644); err != nil {
		t.Fatal(err)
	}
	day, err := st.Day("demo", "2027-04-19")
	if err != nil || len(day) != 1 {
		t.Fatal(day, err)
	}
	if e := day[0].Entries[0]; e.Wait == nil || *e.Wait != 0 || e.SingleWait != nil || e.Premier != nil {
		t.Errorf("ancienne ligne mal lue : %+v", e)
	}
}
