package calendar

import (
	"slices"
	"testing"
	"time"
)

func day(s string) Day {
	t, err := time.Parse(time.DateOnly, s)
	if err != nil {
		panic(err)
	}
	return For(t)
}

func codes(d Day) (out []string) {
	for _, r := range d.Reasons {
		out = append(out, r.Code)
	}
	return out
}

func TestEaster(t *testing.T) {
	for y, want := range map[int]string{2026: "2026-04-05", 2027: "2027-03-28", 2028: "2028-04-16"} {
		if got := easter(y).Format(time.DateOnly); got != want {
			t.Errorf("Pâques %d : %s, attendu %s", y, got, want)
		}
	}
}

func TestDays(t *testing.T) {
	for _, tc := range []struct {
		date   string
		grades string
		want   []string
	}{
		{"2026-12-27", "F", []string{"weekend", "fr_school", "foreign_school", "season"}},
		{"2026-09-15", "A", []string{"quiet"}},
		{"2027-05-06", "CDE", []string{"public_holiday"}}, // Ascension
		{"2027-05-07", "BCDE", []string{"fr_school", "bridge"}},
		{"2027-03-02", "ABC", []string{"fr_school"}},
	} {
		d := day(tc.date)
		if !slices.Contains([]byte(tc.grades), d.Grade[0]) {
			t.Errorf("%s : note %s (%d)", tc.date, d.Grade, d.Score)
		}
		for _, c := range tc.want {
			if !slices.Contains(codes(d), c) {
				t.Errorf("%s : raison %s absente de %v", tc.date, c, codes(d))
			}
		}
	}
}

func TestSchoolBoundaries(t *testing.T) {
	// Toussaint 2026 : du 17 octobre au 1er novembre, reprise le 2.
	for date, want := range map[string]bool{"2026-10-16": false, "2026-10-17": true, "2026-11-01": true, "2026-11-02": false} {
		if got := slices.Contains(codes(day(date)), "fr_school"); got != want {
			t.Errorf("%s : vacances=%v, attendu %v", date, got, want)
		}
	}
}

func TestCoverage(t *testing.T) {
	// Les vacances embarquées doivent aller au moins jusqu'à janvier 2028.
	if !slices.Contains(codes(day("2028-01-02")), "fr_school") {
		t.Error("vacances de Noël 2027 absentes")
	}
	for d := time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC); d.Year() < 2029; d = d.AddDate(0, 0, 1) {
		if v := For(d); v.Score < 0 || v.Score > 100 {
			t.Fatalf("score hors bornes : %+v", v)
		}
	}
}
