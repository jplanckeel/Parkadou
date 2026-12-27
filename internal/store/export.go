package store

import (
	"encoding/csv"
	"io"
	"strconv"
	"time"

	"github.com/jplanckeel/Parkadou/internal/parks"
	"github.com/jplanckeel/Parkadou/internal/source"
)

func exportCSV(s *Store, w io.Writer, list []parks.Park) error {
	c := csv.NewWriter(w)
	if err := c.Write([]string{"observed_at", "park", "entity_id", "name", "status", "wait_minutes", "single_rider_minutes"}); err != nil {
		return err
	}
	num := func(n *int) string {
		if n == nil {
			return ""
		}
		return strconv.Itoa(*n)
	}
	for _, p := range list {
		days, err := s.Days(p.Slug)
		if err != nil {
			return err
		}
		for _, d := range days {
			err := s.each(p.Slug, d, func(sn Snapshot) error {
				for _, e := range sn.Entries {
					if e.Kind != source.Attraction {
						continue
					}
					if err := c.Write([]string{sn.At.UTC().Format(time.RFC3339), p.Slug, e.ID, e.Name, e.Status, num(e.Wait), num(e.SingleWait)}); err != nil {
						return err
					}
				}
				return nil
			})
			if err != nil {
				return err
			}
		}
	}
	c.Flush()
	return c.Error()
}
