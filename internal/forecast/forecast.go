// Package forecast prévoit l'attente heure par heure. Il part d'estimations
// embarquées, que l'historique observé remplace peu à peu.
package forecast

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"math"
	"time"

	"github.com/jplanckeel/Parkadou/internal/calendar"
	"github.com/jplanckeel/Parkadou/internal/history"
)

const (
	priorDays   = 5.0 // poids de l'estimation de départ, en jours observés
	minDays     = 5   // jours à partir desquels la base est "historique"
	defaultWait = 15
	fade        = 3.0 // heures : durée d'effacement de l'écart du direct
)

// Valeurs de Entity.Basis.
const (
	Estimate = "estimation"
	Observed = "historique"
)

//go:embed priors.json
var raw []byte

type prior struct {
	Wait   int    `json:"wait"`
	Shape  string `json:"shape"`
	Indoor bool   `json:"indoor"`
}

var priors = func() map[string]map[string]prior {
	var v struct {
		Parks map[string]map[string]prior `json:"parks"`
	}
	if err := json.Unmarshal(raw, &v); err != nil {
		panic(fmt.Sprintf("priors.json : %v", err))
	}
	return v.Parks
}()

// shapes donne, de 8 h à 23 h, le rapport à l'attente de midi.
var shapes = map[string][16]float64{
	"headliner": {.45, .6, .95, 1.1, 1.1, 1.05, 1.1, 1.1, 1.05, 1, .9, .8, .7, .55, .45, .4},
	"family":    {.3, .45, .8, 1.05, 1.1, 1, 1.15, 1.2, 1.15, 1, .85, .65, .5, .4, .3, .3},
	"calm":      {.7, .75, .9, 1, 1.05, 1.05, 1.05, 1.05, 1, .95, .9, .85, .8, .75, .7, .7},
	"flat":      {.8, .8, .9, 1, 1, 1, 1, 1, 1, 1, .95, .9, .85, .8, .8, .8},
}

func shape(name string, h int) float64 {
	s, ok := shapes[name]
	if !ok {
		s = shapes["family"]
	}
	return s[max(0, min(h-8, len(s)-1))]
}

// Point est l'attente prévue à une heure.
type Point struct {
	Hour int `json:"h"`
	Wait int `json:"wait"`
}

// Entity est la prévision d'une attraction. Days compte les jours observés.
type Entity struct {
	Basis string  `json:"basis"`
	Days  int     `json:"days"`
	Hours []Point `json:"hours"`
}

// Input rassemble ce qu'il faut pour prévoir une date.
type Input struct {
	Park  string
	Date  string
	Score int            // affluence de la date, 0 à 100
	Hours []int          // heures d'ouverture, heure du parc
	Past  []*history.Day // résumés ; seuls les jours antérieurs à Today comptent
	Today string
	// Queues liste les attractions vues avec une file au dernier relevé.
	Queues []string
	// NowHour et Live ne servent que si Date vaut Today : Live donne l'attente
	// relevée à l'instant pour les attractions ouvertes.
	NowHour int
	Live    map[string]int
	// Rain donne la probabilité de pluie prévue par heure, en pourcentage.
	Rain map[int]int
}

type acc struct {
	sum  [24]float64 // somme des moyennes quotidiennes ramenées à un jour moyen
	n    [24]int
	days int
}

func observed(days []*history.Day, before string) map[string]*acc {
	out := map[string]*acc{}
	for _, d := range days {
		if d.Date >= before {
			continue
		}
		t, err := time.Parse(time.DateOnly, d.Date)
		if err != nil {
			continue
		}
		factor := calendar.Factor(calendar.For(t).Score)
		for id, hours := range d.Entities {
			a := out[id]
			if a == nil {
				a = &acc{}
				out[id] = a
			}
			a.days++
			for h, s := range hours {
				if h >= 0 && h < 24 && s.N > 0 {
					a.sum[h] += float64(s.Sum) / float64(s.N) / factor
					a.n[h]++
				}
			}
		}
	}
	return out
}

// Compute prévoit la journée pour les attractions connues du parc, par les
// estimations de départ ou par l'historique.
func Compute(in Input) map[string]Entity {
	past := observed(in.Past, in.Today)
	table := priors[in.Park]
	ids := map[string]bool{}
	for id := range table {
		ids[id] = true
	}
	for id := range past {
		ids[id] = true
	}
	for _, id := range in.Queues {
		ids[id] = true
	}
	factor := calendar.Factor(in.Score)
	out := map[string]Entity{}
	for id := range ids {
		p, known := table[id]
		a := past[id]
		if a == nil {
			a = &acc{}
		}
		if !known {
			p = prior{Wait: defaultWait, Shape: "family"}
			// Sans estimation écrite, on part de la moyenne observée.
			var sum float64
			var n int
			for h := range 24 {
				sum, n = sum+a.sum[h], n+a.n[h]
			}
			if n > 0 {
				p = prior{Wait: int(math.Round(sum / float64(n))), Shape: "flat"}
			}
		}
		e := Entity{Basis: Estimate, Days: a.days, Hours: []Point{}}
		if a.days >= minDays {
			e.Basis = Observed
		}
		predict := func(h int) float64 {
			base := float64(p.Wait) * shape(p.Shape, h)
			return (base*priorDays + a.sum[h]) / (priorDays + float64(a.n[h])) * factor
		}
		live, hasLive := in.Live[id]
		hasLive = hasLive && in.Date == in.Today && in.NowHour >= 0 && in.NowHour < 24
		ratio := 1.0
		if hasLive {
			// Le terme ajouté évite les rapports extrêmes sur les petites attentes.
			ratio = max(0.3, min(3, (float64(live)+10)/(predict(in.NowHour)+10)))
		}
		for _, h := range in.Hours {
			if h < 0 || h > 23 {
				continue
			}
			v := predict(h)
			if hasLive && h >= in.NowHour {
				v = (v+10)*(1+(ratio-1)*math.Exp(-float64(h-in.NowHour)/fade)) - 10
			}
			// Pluie probable : on s'abrite à l'intérieur.
			if in.Rain[h] >= 60 && (!hasLive || h > in.NowHour) {
				if p.Indoor {
					v *= 1.08
				} else {
					v *= 0.85
				}
			}
			e.Hours = append(e.Hours, Point{h, round5(v)})
		}
		out[id] = e
	}
	return out
}

// round5 arrondit à 5 minutes, comme les panneaux des parcs.
func round5(v float64) int { return max(0, int(math.Round(v/5))*5) }
