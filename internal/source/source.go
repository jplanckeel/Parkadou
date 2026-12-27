// Package source définit ce que Parkadou attend d'un fournisseur de données.
// Remplacer ThemeParks.wiki revient à écrire une autre implémentation de Source.
package source

import (
	"context"
	"time"
)

// Kind distingue les étapes avec file d'attente des étapes à heure fixe.
type Kind string

const (
	Attraction Kind = "attraction"
	Show       Kind = "show"
	Restaurant Kind = "restaurant"
)

// Slot est une séance ou une plage horaire.
type Slot struct {
	Start time.Time  `json:"start"`
	End   *time.Time `json:"end,omitempty"`
}

// Premier est l'accès coupe-file payant à une attraction. Price est en
// centimes ; un champ absent est inconnu.
type Premier struct {
	Price    *int       `json:"price,omitempty"`
	Currency string     `json:"currency,omitempty"`
	State    string     `json:"state"`
	Start    *time.Time `json:"start,omitempty"`
	End      *time.Time `json:"end,omitempty"`
}

// Virtual est une file virtuelle. State vaut AVAILABLE, TEMP_FULL ou FINISHED.
type Virtual struct {
	State string     `json:"state"`
	Start *time.Time `json:"start,omitempty"`
	End   *time.Time `json:"end,omitempty"`
}

// Observation est l'état d'une étape à un instant donné. Wait est nil quand la
// source ne donne pas d'attente, ce qui est différent d'une attente de 0.
type Observation struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	Kind       Kind      `json:"kind"`
	Status     string    `json:"status"`
	Wait       *int      `json:"wait,omitempty"`
	SingleWait *int      `json:"single_wait,omitempty"`
	Showtimes  []Slot    `json:"showtimes,omitempty"`
	Premier    *Premier  `json:"premier,omitempty"`
	Virtual    *Virtual  `json:"virtual,omitempty"`
	Hours      []Slot    `json:"hours,omitempty"`
	UpdatedAt  time.Time `json:"updated_at"`
}

// Place est une étape et sa position, si elle est connue.
type Place struct {
	ID   string   `json:"id"`
	Name string   `json:"name"`
	Kind Kind     `json:"kind"`
	Lat  *float64 `json:"lat,omitempty"`
	Lon  *float64 `json:"lon,omitempty"`
}

// Hours est une plage d'ouverture du parc. Type vaut par exemple OPERATING ou
// EXTRA_HOURS (accès anticipé).
type Hours struct {
	Date  string    `json:"date"`
	Type  string    `json:"type"`
	Open  time.Time `json:"open"`
	Close time.Time `json:"close"`
}

// Source fournit les données d'un parc à partir de son identifiant externe.
type Source interface {
	Name() string
	Live(ctx context.Context, parkID string) ([]Observation, error)
	Places(ctx context.Context, parkID string) ([]Place, error)
	Hours(ctx context.Context, parkID string) ([]Hours, error)
}
