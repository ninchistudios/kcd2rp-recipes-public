package web

import (
	"math"
	"net/http"
	"path/filepath"

	"github.com/ninchistudios/kcd2rp-recipes-public/internal/recipes"
)

// CommissionLog is data/commissions.json: what the commission board showed
// for each ware the user entered, kept after the card is removed so the pay
// and XP estimates learn from every board seen.
type CommissionLog struct {
	Entries []CommissionEntry `json:"entries"`
}

// CommissionEntry is one commission card's board figures. ID is the card's,
// so editing a card updates its entry rather than adding another.
type CommissionEntry struct {
	ID      string  `json:"id"`
	Recipe  string  `json:"recipe"`
	Qty     int     `json:"qty"`
	Pay     float64 `json:"pay"`
	BoardXP float64 `json:"boardXP"`
	Bonus   float64 `json:"bonus"`   // waiting + distance, as a fraction
	AtLevel int     `json:"atLevel"` // the player's level in the craft then
	Date    string  `json:"date"`
}

const CommissionsFile = "commissions.json"

func (s *Server) loadCommissions() (*CommissionLog, error) {
	c := &CommissionLog{}
	if err := s.readFile(CommissionsFile, c); err != nil {
		return nil, err
	}
	if c.Entries == nil {
		c.Entries = []CommissionEntry{}
	}
	return c, nil
}

func (s *Server) listCommissions(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	c, err := s.loadCommissions()
	s.mu.Unlock()
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, c)
}

// putCommission records a card's board figures, replacing the entry with the
// same id; with neither pay nor board XP it removes that entry.
func (s *Server) putCommission(w http.ResponseWriter, r *http.Request) {
	var in CommissionEntry
	if !decode(w, r, &in) {
		return
	}
	bad := func(v, max float64) bool { return v < 0 || v > max || math.IsNaN(v) }
	switch {
	case in.ID == "" || len(in.ID) > 64:
		httpError(w, http.StatusBadRequest, "id must be 1 to 64 characters")
		return
	case bad(in.Pay, 1e6) || bad(in.BoardXP, 1e5) || bad(in.Bonus, 1):
		httpError(w, http.StatusBadRequest, "pay, boardXP or bonus out of range")
		return
	}
	remove := in.Pay == 0 && in.BoardXP == 0
	if !remove {
		if in.Qty < 1 || in.Qty > 10000 {
			httpError(w, http.StatusBadRequest, "qty must be 1 to 10000")
			return
		}
		if in.AtLevel < 1 || in.AtLevel > 10 {
			httpError(w, http.StatusBadRequest, "atLevel must be 1 to 10")
			return
		}
		v, err := recipes.LoadView(s.dir)
		if err != nil {
			httpError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if !targetExists(v, "recipe:"+in.Recipe) {
			httpError(w, http.StatusNotFound, "no recipe "+in.Recipe)
			return
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	c, err := s.loadCommissions()
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	kept := c.Entries[:0]
	for _, e := range c.Entries {
		if e.ID != in.ID {
			kept = append(kept, e)
		}
	}
	c.Entries = kept
	if !remove {
		in.Pay = math.Round(in.Pay*100) / 100
		in.BoardXP = math.Round(in.BoardXP*100) / 100
		in.Bonus = math.Round(in.Bonus*1000) / 1000
		in.Date = s.now().Format("2006-01-02")
		c.Entries = append(c.Entries, in)
	}
	if err := recipes.WriteJSON(filepath.Join(s.dir, CommissionsFile), c); err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, c)
}
