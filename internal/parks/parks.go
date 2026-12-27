// Package parks décrit les parcs suivis. Ajouter un parc se fait dans
// parks.json, sans toucher au code.
package parks

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"regexp"
	"time"
)

//go:embed parks.json
var raw []byte

// Park est un parc suivi, avec son identifiant chez chaque source de données.
type Park struct {
	Slug        string            `json:"slug"`
	Name        string            `json:"name"`
	Destination string            `json:"destination"`
	Timezone    string            `json:"timezone"`
	Enabled     bool              `json:"enabled"`
	Sources     map[string]string `json:"sources"`

	Location *time.Location `json:"-"`
}

var slugRE = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

// Enabled renvoie les parcs actifs qui ont un identifiant pour la source donnée.
func Enabled(source string) ([]Park, error) { return parse(raw, source) }

func parse(data []byte, source string) ([]Park, error) {
	var all []Park
	if err := json.Unmarshal(data, &all); err != nil {
		return nil, fmt.Errorf("parks.json : %w", err)
	}
	seen := map[string]bool{}
	var out []Park
	for _, p := range all {
		if !slugRE.MatchString(p.Slug) || seen[p.Slug] {
			return nil, fmt.Errorf("parks.json : slug invalide ou en double : %q", p.Slug)
		}
		seen[p.Slug] = true
		loc, err := time.LoadLocation(p.Timezone)
		if err != nil || p.Timezone == "" {
			return nil, fmt.Errorf("parks.json : fuseau invalide pour %s : %q", p.Slug, p.Timezone)
		}
		p.Location = loc
		if !p.Enabled {
			continue
		}
		if p.Sources[source] == "" {
			return nil, fmt.Errorf("parks.json : %s n'a pas d'identifiant %q", p.Slug, source)
		}
		out = append(out, p)
	}
	return out, nil
}
