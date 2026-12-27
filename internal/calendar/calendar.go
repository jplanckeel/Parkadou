// Package calendar estime l'affluence d'un jour à partir du calendrier : jour de
// semaine, vacances scolaires, jours fériés et saisons. C'est une estimation,
// pas une mesure.
package calendar

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"slices"
	"time"
)

//go:embed holidays.json
var raw []byte

type period struct {
	Zone    string   `json:"zone"`
	Country string   `json:"country"`
	Regions []string `json:"regions"`
	Name    string   `json:"name"`
	Start   string   `json:"start"` // AAAA-MM-JJ, inclus
	End     string   `json:"end"`   // AAAA-MM-JJ, inclus
}

func (p period) covers(date string) bool { return p.Start <= date && date <= p.End }

var data = func() (d struct {
	FR      []period `json:"fr"`
	Foreign []period `json:"foreign"`
}) {
	if err := json.Unmarshal(raw, &d); err != nil {
		panic(fmt.Sprintf("holidays.json : %v", err)) // fichier embarqué, vérifié par les tests
	}
	return d
}()

// Reason explique une note.
type Reason struct {
	Code      string   `json:"code"`
	Zones     []string `json:"zones,omitempty"`
	Countries []string `json:"countries,omitempty"`
	Name      string   `json:"name,omitempty"`
}

// Day est l'affluence attendue d'une date : Score de 0 à 100, Grade de A
// (calme) à F (très chargé).
type Day struct {
	Date    string   `json:"date"`
	Grade   string   `json:"grade"`
	Score   int      `json:"score"`
	Reasons []Reason `json:"reasons"`
}

// Factor est le coefficient d'attente d'une note : 1 pour une journée moyenne.
func Factor(score int) float64 { return 0.55 + float64(score)/100 }

// Grade convertit un score en lettre.
func Grade(score int) string {
	for i, limit := range []int{35, 50, 63, 75, 86} {
		if score < limit {
			return string("ABCDE"[i])
		}
	}
	return "F"
}

// easter renvoie le dimanche de Pâques (algorithme grégorien de Meeus).
func easter(y int) time.Time {
	a, b, c := y%19, y/100, y%100
	h := (19*a + b - b/4 - (b-(b+8)/25+1)/3 + 15) % 30
	l := (32 + 2*(b%4) + 2*(c/4) - h - c%4) % 7
	m := (a + 11*h + 22*l) / 451
	n := h + l - 7*m + 114
	return time.Date(y, time.Month(n/31), n%31+1, 0, 0, 0, 0, time.UTC)
}

// publicHoliday renvoie le nom du jour férié français, ou "".
func publicHoliday(t time.Time) string {
	switch t.Format("01-02") {
	case "01-01":
		return "Jour de l'an"
	case "05-01":
		return "Fête du Travail"
	case "05-08":
		return "Victoire de 1945"
	case "07-14":
		return "Fête nationale"
	case "08-15":
		return "Assomption"
	case "11-01":
		return "Toussaint"
	case "11-11":
		return "Armistice de 1918"
	case "12-25":
		return "Noël"
	}
	e := easter(t.Year())
	for offset, name := range map[int]string{1: "Lundi de Pâques", 39: "Ascension", 50: "Lundi de Pentecôte"} {
		if t.Equal(e.AddDate(0, 0, offset)) {
			return name
		}
	}
	return ""
}

func isWeekend(t time.Time) bool { return t.Weekday() == time.Saturday || t.Weekday() == time.Sunday }

// bridge signale un jour de pont, ou un week-end prolongé par un jour férié.
func bridge(t time.Time) bool {
	if publicHoliday(t) != "" {
		return false
	}
	switch t.Weekday() {
	case time.Monday:
		return publicHoliday(t.AddDate(0, 0, 1)) != ""
	case time.Friday:
		return publicHoliday(t.AddDate(0, 0, -1)) != ""
	case time.Saturday:
		return publicHoliday(t.AddDate(0, 0, -1)) != "" || publicHoliday(t.AddDate(0, 0, 2)) != ""
	case time.Sunday:
		return publicHoliday(t.AddDate(0, 0, -2)) != "" || publicHoliday(t.AddDate(0, 0, 1)) != ""
	}
	return false
}

// season renvoie la saison forte et son poids.
func season(t time.Time) (string, int) {
	md := t.Format("01-02")
	switch {
	case md >= "12-19" || md <= "01-03":
		return "Fêtes de fin d'année", 20
	case md >= "07-05" && md <= "08-31":
		return "Été", 16
	case md >= "10-01" && md <= "11-07":
		return "Automne et Halloween", 9
	}
	return "", 0
}

// lowSeason repère les périodes habituellement calmes, hors vacances françaises.
func lowSeason(t time.Time) bool {
	md := t.Format("01-02")
	return (md >= "01-04" && md <= "02-05") || (md >= "03-01" && md <= "03-31") ||
		(md >= "05-15" && md <= "06-20") || (md >= "09-05" && md <= "09-30") ||
		(md >= "11-08" && md <= "12-12")
}

// part des régions d'un pays, pour pondérer les vacances étrangères.
var countries = []struct {
	code    string
	weight  float64 // points quand tout le pays est en vacances
	regions float64
}{
	{"BE", 6, 2}, {"NL", 5, 12}, {"DE", 7, 16}, {"LU", 1, 1},
}

var baseByWeekday = [7]int{46, 30, 25, 31, 28, 35, 56} // dimanche en tête

// For note la date de t (seuls année, mois et jour comptent).
func For(t time.Time) Day {
	t = time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
	date := t.Format(time.DateOnly)
	out := Day{Date: date, Reasons: []Reason{}}
	score := baseByWeekday[t.Weekday()]
	if isWeekend(t) {
		out.Reasons = append(out.Reasons, Reason{Code: "weekend"})
	}

	var zones []string
	var frName string
	for _, p := range data.FR {
		if p.covers(date) && !slices.Contains(zones, p.Zone) {
			zones, frName = append(zones, p.Zone), p.Name
		}
	}
	if len(zones) > 0 {
		slices.Sort(zones)
		pts := 0
		for _, z := range zones {
			if z == "C" { // Île-de-France
				pts += 11
			} else {
				pts += 8
			}
		}
		score += pts
		out.Reasons = append(out.Reasons, Reason{Code: "fr_school", Zones: zones, Name: frName})
	}

	foreign, abroad := 0.0, []string{}
	for _, c := range countries {
		regions := map[string]bool{}
		for _, p := range data.Foreign {
			if p.Country == c.code && p.covers(date) {
				for _, r := range p.Regions {
					regions[r] = true
				}
			}
		}
		if n := float64(len(regions)); n > 0 {
			share := min(n/c.regions, 1)
			foreign += c.weight * share
			// Un pays n'est cité que si une part notable est en vacances.
			if share >= 0.25 {
				abroad = append(abroad, c.code)
			}
		}
	}
	score += int(min(foreign, 14) + 0.5)
	if len(abroad) > 0 {
		out.Reasons = append(out.Reasons, Reason{Code: "foreign_school", Countries: abroad})
	}

	if name := publicHoliday(t); name != "" {
		score += 20
		out.Reasons = append(out.Reasons, Reason{Code: "public_holiday", Name: name})
	} else if bridge(t) {
		score += 13
		out.Reasons = append(out.Reasons, Reason{Code: "bridge", Name: "Pont ou week-end prolongé"})
	}

	name, pts := season(t)
	if name != "" {
		score += pts
		out.Reasons = append(out.Reasons, Reason{Code: "season", Name: name})
	}
	if name == "" && len(zones) == 0 && publicHoliday(t) == "" && lowSeason(t) {
		score -= 10
		if !isWeekend(t) {
			out.Reasons = append(out.Reasons, Reason{Code: "quiet", Name: "Période habituellement calme"})
		}
	}
	out.Score = max(0, min(100, score))
	out.Grade = Grade(out.Score)
	return out
}
