// Package collector relève les parcs à intervalle régulier.
package collector

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/source"
	"github.com/jplanckeel/Parkadou/internal/store"
)

const referenceEvery = 6 * time.Hour

type Collector struct {
	Source   source.Source
	Store    *store.Store
	Parks    []parks.Park
	Interval time.Duration
	Log      *slog.Logger
	Now      func() time.Time
	// OnSnapshot, s'il est défini, reçoit chaque relevé une fois enregistré.
	// Il ne doit pas bloquer ; une panique y est contenue.
	OnSnapshot func(parks.Park, store.Snapshot)

	mu     sync.RWMutex
	latest map[string]store.Snapshot
	refAt  map[string]time.Time
}

func New(src source.Source, st *store.Store, list []parks.Park, every time.Duration, log *slog.Logger) (*Collector, error) {
	c := &Collector{Source: src, Store: st, Parks: list, Interval: every, Log: log, Now: time.Now,
		latest: map[string]store.Snapshot{}, refAt: map[string]time.Time{}}
	for _, p := range list {
		sn, err := st.Latest(p.Slug)
		if err != nil {
			return nil, fmt.Errorf("reprise de %s : %w", p.Slug, err)
		}
		if sn != nil {
			c.latest[p.Slug] = *sn
		}
	}
	return c, nil
}

// Latest renvoie le dernier relevé réussi d'un parc.
func (c *Collector) Latest(slug string) (store.Snapshot, bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	sn, ok := c.latest[slug]
	return sn, ok
}

// Stale liste les parcs sans relevé réussi depuis plus de trois intervalles.
func (c *Collector) Stale() []string {
	var out []string
	for _, p := range c.Parks {
		if sn, ok := c.Latest(p.Slug); !ok || c.Now().Sub(sn.At) > 3*c.Interval {
			out = append(out, p.Slug)
		}
	}
	return out
}

// Run relève tout de suite, puis à heures rondes (9:00, 9:05…), jusqu'à l'arrêt.
func (c *Collector) Run(ctx context.Context) {
	for {
		_ = c.Once(ctx) // déjà journalisé ; on retentera au prochain tour
		now := c.Now()
		next := now.Truncate(c.Interval).Add(c.Interval)
		select {
		case <-ctx.Done():
			return
		case <-time.After(next.Sub(now)):
		}
	}
}

// Once relève chaque parc une fois. L'échec d'un parc n'empêche pas les autres.
func (c *Collector) Once(ctx context.Context) error {
	var errs []error
	for _, p := range c.Parks {
		if err := c.live(ctx, p); err != nil {
			c.Log.Error("relevé échoué", "park", p.Slug, "err", err)
			errs = append(errs, fmt.Errorf("%s : %w", p.Slug, err))
		}
		if err := c.reference(ctx, p); err != nil {
			c.Log.Warn("lieux ou horaires non mis à jour", "park", p.Slug, "err", err)
		}
	}
	return errors.Join(errs...)
}

func (c *Collector) live(ctx context.Context, p parks.Park) error {
	obs, err := c.Source.Live(ctx, p.Sources[c.Source.Name()])
	if err != nil {
		return err
	}
	sn := store.Snapshot{At: c.Now().UTC().Truncate(time.Second), Source: c.Source.Name(), Entries: obs}
	if err := c.Store.Append(p, sn); err != nil {
		return fmt.Errorf("écriture : %w", err)
	}
	c.mu.Lock()
	c.latest[p.Slug] = sn
	c.mu.Unlock()
	c.Log.Info("relevé enregistré", "park", p.Slug, "etapes", len(obs))
	c.notify(p, sn)
	return nil
}

// notify isole les traitements annexes : ils ne doivent jamais gêner les relevés.
func (c *Collector) notify(p parks.Park, sn store.Snapshot) {
	if c.OnSnapshot == nil {
		return
	}
	defer func() {
		if r := recover(); r != nil {
			c.Log.Error("traitement après relevé interrompu", "park", p.Slug, "err", r)
		}
	}()
	c.OnSnapshot(p, sn)
}

func (c *Collector) reference(ctx context.Context, p parks.Park) error {
	if at, ok := c.refAt[p.Slug]; ok && c.Now().Sub(at) < referenceEvery {
		return nil
	}
	id := p.Sources[c.Source.Name()]
	places, err := c.Source.Places(ctx, id)
	if err != nil {
		return err
	}
	hours, err := c.Source.Hours(ctx, id)
	if err != nil {
		return err
	}
	if err := errors.Join(c.Store.SavePlaces(p.Slug, places), c.Store.SaveHours(p.Slug, hours)); err != nil {
		return err
	}
	c.refAt[p.Slug] = c.Now()
	return nil
}
