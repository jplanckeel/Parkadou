package history

import (
	"math"
	"slices"
	"time"
)

// recentDays borne la liste des derniers jours.
const recentDays = 30

// HourStat résume une heure de la journée sur tout l'historique.
type HourStat struct {
	Hour int     `json:"h"`
	Avg  float64 `json:"avg"`
	Min  int     `json:"min"`
	Max  int     `json:"max"`
}

// WeekdayStat résume un jour de semaine, de 1 (lundi) à 7.
type WeekdayStat struct {
	Day int     `json:"d"`
	Avg float64 `json:"avg"`
}

// DateStat résume une date.
type DateStat struct {
	Date string  `json:"date"`
	Avg  float64 `json:"avg"`
	Max  int     `json:"max"`
}

// Stats est le bilan d'une attraction.
type Stats struct {
	Entity    string        `json:"entity"`
	Days      int           `json:"days"`
	ByHour    []HourStat    `json:"by_hour"`
	ByWeekday []WeekdayStat `json:"by_weekday"`
	Recent    []DateStat    `json:"recent"`
}

func round1(v float64) float64 { return math.Round(v*10) / 10 }

// Summarize calcule le bilan d'une entité à partir des résumés quotidiens.
func Summarize(days []*Day, entity string) Stats {
	out := Stats{Entity: entity, ByHour: []HourStat{}, ByWeekday: []WeekdayStat{}, Recent: []DateStat{}}
	hours := map[int]Stat{}
	var weekSum [8]float64
	var weekN [8]int
	for _, d := range days {
		byHour := d.Entities[entity]
		if len(byHour) == 0 {
			continue
		}
		var total Stat
		for h, s := range byHour {
			t := hours[h]
			if t.N == 0 || s.Min < t.Min {
				t.Min = s.Min
			}
			t.Max, t.Sum, t.N = max(t.Max, s.Max), t.Sum+s.Sum, t.N+s.N
			hours[h] = t
			total.Max, total.Sum, total.N = max(total.Max, s.Max), total.Sum+s.Sum, total.N+s.N
		}
		avg := float64(total.Sum) / float64(total.N)
		out.Days++
		out.Recent = append(out.Recent, DateStat{d.Date, round1(avg), total.Max})
		if t, err := time.Parse(time.DateOnly, d.Date); err == nil {
			wd := (int(t.Weekday())+6)%7 + 1
			weekSum[wd] += avg
			weekN[wd]++
		}
	}
	for h, s := range hours {
		out.ByHour = append(out.ByHour, HourStat{h, round1(float64(s.Sum) / float64(s.N)), s.Min, s.Max})
	}
	slices.SortFunc(out.ByHour, func(a, b HourStat) int { return a.Hour - b.Hour })
	for d := 1; d <= 7; d++ {
		if weekN[d] > 0 {
			out.ByWeekday = append(out.ByWeekday, WeekdayStat{d, round1(weekSum[d] / float64(weekN[d]))})
		}
	}
	if len(out.Recent) > recentDays {
		out.Recent = out.Recent[len(out.Recent)-recentDays:]
	}
	return out
}
