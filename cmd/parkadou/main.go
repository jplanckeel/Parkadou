// Commande parkadou : relève les temps d'attente et expose une petite API.
package main

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"sync"
	"syscall"
	"time"
	_ "time/tzdata"

	"github.com/jplanckeel/Parkadou/internal/api"
	"github.com/jplanckeel/Parkadou/internal/collector"
	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/push"
	"github.com/jplanckeel/Parkadou/internal/ratings"
	"github.com/jplanckeel/Parkadou/internal/share"
	"github.com/jplanckeel/Parkadou/internal/source"
	"github.com/jplanckeel/Parkadou/internal/store"
	"github.com/jplanckeel/Parkadou/internal/weather"
)

const usage = `Utilisation : parkadou <commande>

  serve    relève les parcs en continu et sert l'API
  once     fait un seul relevé, puis s'arrête
  export   écrit l'historique en CSV sur la sortie standard

Variables : PARKADOU_DATA (data), PARKADOU_INTERVAL (5m), PARKADOU_ADDR (:8080),
            THEMEPARKS_URL (API officielle), OPENMETEO_URL (API officielle),
            PARKADOU_CONTACT (contact VAPID), PARKADOU_WEB (dossier du site compilé),
            PARKADOU_TRUST_PROXY (1 derrière un mandataire)`

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, usage)
		os.Exit(2)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, os.Args[1]); err != nil {
		fmt.Fprintln(os.Stderr, "erreur :", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, cmd string) error {
	log := slog.New(slog.NewTextHandler(os.Stderr, nil))
	src := source.NewThemeParks(os.Getenv("THEMEPARKS_URL"))
	list, err := parks.Enabled(src.Name())
	if err != nil {
		return err
	}
	st, err := store.Open(env("PARKADOU_DATA", "data"))
	if err != nil {
		return err
	}
	if cmd == "export" {
		return st.ExportCSV(os.Stdout, list)
	}
	every, err := time.ParseDuration(env("PARKADOU_INTERVAL", "5m"))
	if err != nil || every < time.Minute {
		return errors.New("PARKADOU_INTERVAL doit être une durée d'au moins 1m, par exemple 5m")
	}
	col, err := collector.New(src, st, list, every, log)
	if err != nil {
		return err
	}
	switch cmd {
	case "once":
		return col.Once(ctx)
	case "serve":
		return serve(ctx, col, st, log)
	}
	return fmt.Errorf("commande inconnue : %s\n\n%s", cmd, usage)
}

func serve(ctx context.Context, col *collector.Collector, st *store.Store, log *slog.Logger) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	// Un service annexe en panne est désactivé ; les relevés continuent.
	deps := api.Deps{
		Weather:    weather.New(os.Getenv("OPENMETEO_URL"), filepath.Join(st.Dir(), "weather.json"), log),
		Shares:     share.New(filepath.Join(st.Dir(), "shares")),
		WebDir:     os.Getenv("PARKADOU_WEB"),
		TrustProxy: os.Getenv("PARKADOU_TRUST_PROXY") == "1",
	}
	var err error
	if deps.Ratings, err = openRatings(st.Dir()); err != nil {
		log.Error("notes désactivées", "err", err)
		deps.Ratings = nil
	}
	contact := os.Getenv("PARKADOU_CONTACT")
	if contact == "" {
		log.Warn("PARKADOU_CONTACT absent : Apple peut refuser les alertes")
	}
	if deps.Push, err = push.New(filepath.Join(st.Dir(), "push"), contact, col.Parks, col.Latest, st.Hours, log); err != nil {
		log.Error("alertes désactivées", "err", err)
		deps.Push = nil
	} else {
		col.OnSnapshot = deps.Push.OnSnapshot
	}

	srv := &http.Server{
		Addr: env("PARKADOU_ADDR", ":8080"), Handler: api.New(col, st, log, deps),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 30 * time.Second,
		WriteTimeout: 30 * time.Second, IdleTimeout: time.Minute,
	}
	var wg sync.WaitGroup
	wg.Go(func() { col.Run(ctx) })
	wg.Go(func() { deps.Weather.Run(ctx) })
	wg.Go(func() { purge(ctx, deps.Shares, log) })
	if deps.Ratings != nil {
		wg.Go(func() { deps.Ratings.Run(ctx) })
	}
	if deps.Push != nil {
		wg.Go(func() { deps.Push.Run(ctx) })
	}
	fail := make(chan error, 1)
	go func() { fail <- srv.ListenAndServe() }()
	log.Info("Parkadou démarré", "addr", srv.Addr, "intervalle", col.Interval)

	select {
	case err = <-fail:
	case <-ctx.Done():
		sctx, c := context.WithTimeout(context.Background(), 10*time.Second)
		defer c()
		err = srv.Shutdown(sctx)
	}
	cancel()
	wg.Wait() // laisse finir l'écriture en cours
	if deps.Ratings != nil {
		// Les votes reçus pendant l'arrêt du serveur sont écrits ici.
		err = errors.Join(err, deps.Ratings.Flush())
	}
	return err
}

// openRatings ouvre les notes dans leur dossier privé. Le fichier d'une version
// précédente, rangé à la racine des données, y est déplacé.
func openRatings(dir string) (*ratings.Store, error) {
	path := filepath.Join(dir, "ratings", "ratings.json")
	old := filepath.Join(dir, "ratings.json")
	if _, err := os.Stat(path); errors.Is(err, fs.ErrNotExist) {
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			return nil, err
		}
		if err := os.Rename(old, path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return nil, err
		}
	}
	return ratings.Open(path)
}

// purge supprime chaque jour les partages expirés.
func purge(ctx context.Context, shares *share.Store, log *slog.Logger) {
	t := time.NewTicker(24 * time.Hour)
	defer t.Stop()
	for {
		if err := shares.Purge(); err != nil {
			log.Warn("partages expirés non supprimés", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}
