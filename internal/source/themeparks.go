package source

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	defaultThemeParksURL = "https://api.themeparks.wiki/v1"
	maxBody              = 20 << 20
	maxAttempts          = 3
	maxRetryWait         = 30 * time.Second
)

// ThemeParks lit l'API publique de ThemeParks.wiki.
type ThemeParks struct {
	base      string
	client    *http.Client
	retryWait time.Duration
}

// NewThemeParks crée le client. Une base vide désigne l'API officielle.
func NewThemeParks(base string) *ThemeParks {
	if base == "" {
		base = defaultThemeParksURL
	}
	return &ThemeParks{
		base:      strings.TrimRight(base, "/"),
		client:    &http.Client{Timeout: 20 * time.Second},
		retryWait: 2 * time.Second,
	}
}

func (t *ThemeParks) Name() string { return "themeparks" }

func kindOf(entityType string) (Kind, bool) {
	switch entityType {
	case "ATTRACTION":
		return Attraction, true
	case "SHOW":
		return Show, true
	case "RESTAURANT":
		return Restaurant, true
	}
	return "", false
}

func (t *ThemeParks) Live(ctx context.Context, parkID string) ([]Observation, error) {
	type wait struct {
		WaitTime *int `json:"waitTime"`
	}
	type paid struct {
		Price *struct {
			Amount   *int   `json:"amount"`
			Currency string `json:"currency"`
		} `json:"price"`
		State       string     `json:"state"`
		ReturnStart *time.Time `json:"returnStart"`
		ReturnEnd   *time.Time `json:"returnEnd"`
	}
	var body struct {
		LiveData []struct {
			ID         string `json:"id"`
			Name       string `json:"name"`
			EntityType string `json:"entityType"`
			Status     string `json:"status"`
			Queue      struct {
				Standby *wait `json:"STANDBY"`
				Single  *wait `json:"SINGLE_RIDER"`
				Paid    *paid `json:"PAID_RETURN_TIME"`
				Return  *paid `json:"RETURN_TIME"`
			} `json:"queue"`
			Showtimes []struct {
				StartTime *time.Time `json:"startTime"`
				EndTime   *time.Time `json:"endTime"`
			} `json:"showtimes"`
			OperatingHours []struct {
				StartTime *time.Time `json:"startTime"`
				EndTime   *time.Time `json:"endTime"`
			} `json:"operatingHours"`
			LastUpdated time.Time `json:"lastUpdated"`
		} `json:"liveData"`
	}
	if err := t.get(ctx, parkID, "live", &body); err != nil {
		return nil, err
	}
	var out []Observation
	for _, e := range body.LiveData {
		k, ok := kindOf(e.EntityType)
		if !ok {
			continue
		}
		o := Observation{ID: e.ID, Name: e.Name, Kind: k, Status: e.Status, UpdatedAt: e.LastUpdated}
		if e.Queue.Standby != nil {
			o.Wait = e.Queue.Standby.WaitTime
		}
		if e.Queue.Single != nil {
			o.SingleWait = e.Queue.Single.WaitTime
		}
		if q := e.Queue.Paid; q != nil && q.State != "" {
			o.Premier = &Premier{State: q.State, Start: q.ReturnStart, End: q.ReturnEnd}
			if q.Price != nil && q.Price.Amount != nil {
				o.Premier.Price, o.Premier.Currency = q.Price.Amount, q.Price.Currency
			}
		}
		if q := e.Queue.Return; q != nil && q.State != "" {
			o.Virtual = &Virtual{State: q.State, Start: q.ReturnStart, End: q.ReturnEnd}
		}
		for _, s := range e.OperatingHours {
			if s.StartTime != nil {
				o.Hours = append(o.Hours, Slot{Start: *s.StartTime, End: s.EndTime})
			}
		}
		for _, s := range e.Showtimes {
			if s.StartTime != nil {
				o.Showtimes = append(o.Showtimes, Slot{Start: *s.StartTime, End: s.EndTime})
			}
		}
		out = append(out, o)
	}
	if len(out) == 0 {
		return nil, errors.New("themeparks : réponse sans aucune étape")
	}
	return out, nil
}

func (t *ThemeParks) Places(ctx context.Context, parkID string) ([]Place, error) {
	var body struct {
		Children []struct {
			ID         string `json:"id"`
			Name       string `json:"name"`
			EntityType string `json:"entityType"`
			Location   *struct {
				Latitude  *float64 `json:"latitude"`
				Longitude *float64 `json:"longitude"`
			} `json:"location"`
		} `json:"children"`
	}
	if err := t.get(ctx, parkID, "children", &body); err != nil {
		return nil, err
	}
	var out []Place
	for _, e := range body.Children {
		k, ok := kindOf(e.EntityType)
		if !ok {
			continue
		}
		p := Place{ID: e.ID, Name: e.Name, Kind: k}
		if l := e.Location; l != nil && l.Latitude != nil && l.Longitude != nil {
			p.Lat, p.Lon = l.Latitude, l.Longitude
		}
		out = append(out, p)
	}
	if len(out) == 0 {
		return nil, errors.New("themeparks : aucun lieu reçu")
	}
	return out, nil
}

func (t *ThemeParks) Hours(ctx context.Context, parkID string) ([]Hours, error) {
	var body struct {
		Schedule []struct {
			Date        string     `json:"date"`
			Type        string     `json:"type"`
			OpeningTime *time.Time `json:"openingTime"`
			ClosingTime *time.Time `json:"closingTime"`
		} `json:"schedule"`
	}
	if err := t.get(ctx, parkID, "schedule", &body); err != nil {
		return nil, err
	}
	var out []Hours
	for _, h := range body.Schedule {
		if h.OpeningTime != nil && h.ClosingTime != nil {
			out = append(out, Hours{Date: h.Date, Type: h.Type, Open: *h.OpeningTime, Close: *h.ClosingTime})
		}
	}
	return out, nil
}

// get lit une ressource, en réessayant sur coupure réseau, 429 et erreurs 5xx.
func (t *ThemeParks) get(ctx context.Context, parkID, resource string, dst any) error {
	u := fmt.Sprintf("%s/entity/%s/%s", t.base, url.PathEscape(parkID), resource)
	var last error
	for attempt := 1; attempt <= maxAttempts; attempt++ {
		wait, err := t.try(ctx, u, dst)
		if err == nil {
			return nil
		}
		last = err
		if wait < 0 || attempt == maxAttempts {
			break
		}
		if wait == 0 {
			wait = t.retryWait * time.Duration(attempt)
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(min(wait, maxRetryWait)):
		}
	}
	return fmt.Errorf("themeparks %s : %w", resource, last)
}

// try renvoie, en cas d'échec, l'attente avant de réessayer : 0 pour la valeur
// par défaut, négative s'il est inutile de réessayer.
func (t *ThemeParks) try(ctx context.Context, u string, dst any) (time.Duration, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return -1, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "Parkadou/0.1 (+https://github.com/jplanckeel/Parkadou)")
	res, err := t.client.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		err := fmt.Errorf("statut HTTP %d", res.StatusCode)
		if res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= 500 {
			s, _ := strconv.Atoi(res.Header.Get("Retry-After"))
			return time.Duration(max(s, 0)) * time.Second, err
		}
		return -1, err
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, maxBody)).Decode(dst); err != nil {
		return 0, fmt.Errorf("JSON illisible : %w", err)
	}
	return 0, nil
}
