package forecast

import (
	"testing"
	"time"

	"github.com/jplanckeel/Parkadou/internal/history"
)

const park, peter = "disneyland-park", "7c5b2c2d-1082-4e5c-b155-dc492db16e6e"

func past(n, wait int) (out []*history.Day) {
	for i := range n {
		date := time.Date(2027, 3, 1+i, 0, 0, 0, 0, time.UTC).Format(time.DateOnly)
		out = append(out, &history.Day{Date: date, Entities: map[string]map[int]history.Stat{
			peter: {12: {Sum: wait, N: 1, Min: wait, Max: wait}},
		}})
	}
	return out
}

func compute(in Input) Entity {
	in.Park, in.Score = park, 45 // coefficient 1
	in.Hours = []int{12, 13, 14, 20}
	if in.Date == "" {
		in.Date, in.Today = "2027-04-19", "2027-04-01"
	}
	return Compute(in)[peter]
}

func TestBasisAndShrinkage(t *testing.T) {
	none := compute(Input{})
	if none.Basis != Estimate || none.Days != 0 || len(none.Hours) != 4 {
		t.Fatalf("%+v", none)
	}
	four, many := compute(Input{Past: past(4, 150)}), compute(Input{Past: past(20, 150)})
	if four.Basis != Estimate || four.Days != 4 || many.Basis != Observed || many.Days != 20 {
		t.Errorf("base : %+v / %+v", four, many)
	}
	if a, b, c := none.Hours[0].Wait, four.Hours[0].Wait, many.Hours[0].Wait; !(a < b && b < c && c < 150) {
		t.Errorf("l'historique doit peser de plus en plus : %d %d %d", a, b, c)
	}
}

func TestLiveFades(t *testing.T) {
	base := compute(Input{})
	live := compute(Input{Date: "2027-04-19", Today: "2027-04-19", NowHour: 12, Live: map[string]int{peter: 120}})
	d0, d8 := live.Hours[0].Wait-base.Hours[0].Wait, live.Hours[3].Wait-base.Hours[3].Wait
	if d0 < 40 || d8 > 10 {
		t.Errorf("écart à 12 h %d, à 20 h %d", d0, d8)
	}
}

func TestPriorsCoverShapes(t *testing.T) {
	for p, list := range priors {
		for id, v := range list {
			if _, ok := shapes[v.Shape]; !ok {
				t.Errorf("%s %s : forme inconnue %q", p, id, v.Shape)
			}
		}
	}
}
