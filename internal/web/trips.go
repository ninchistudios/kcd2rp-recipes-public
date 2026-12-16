package web

import (
	"math"
	"net/http"
	"path/filepath"

	"github.com/ninchistudios/kcd2rp-recipes-public/internal/recipes"
)

// TripLog is data/gathering.json: the gathering trips the user has timed,
// running, paused and done. The Gathering tab learns each good's rate an hour
// from the done ones.
type TripLog struct {
	Trips []Trip `json:"trips"`
}

// Trip is one gathering trip. The UI keeps the clock: Seconds is the time run
// so far, not counting a run in progress, which began at RunningSince. Times
// are Unix milliseconds.
type Trip struct {
	ID           string         `json:"id"`
	Trade        string         `json:"trade"`          // woodcutter, miner, ...
	Amateur      bool           `json:"amateur"`        // gathered without the trade
	Site         string         `json:"site,omitempty"` // a place with goods of its own: "charcoal" (a charcoal wood)
	Status       string         `json:"status"`         // running, paused or done
	Started      int64          `json:"started"`
	RunningSince int64          `json:"runningSince,omitempty"`
	Ended        int64          `json:"ended,omitempty"`
	Seconds      float64        `json:"seconds"`
	Counts       map[string]int `json:"counts"` // item key -> gathered; 0 keeps a field shown
	Remove       bool           `json:"remove,omitempty"`
}

const TripsFile = "gathering.json"

var tripTrades = map[string]bool{"woodcutter": true, "miner": true, "herbalist": true, "fisher": true, "hunter": true, "farmer": true}

// tripSites are the places with goods of their own, and the trade they're for.
var tripSites = map[string]string{"charcoal": "woodcutter"}

func (s *Server) loadTrips() (*TripLog, error) {
	t := &TripLog{}
	if err := s.readFile(TripsFile, t); err != nil {
		return nil, err
	}
	if t.Trips == nil {
		t.Trips = []Trip{}
	}
	return t, nil
}

func (s *Server) listTrips(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	t, err := s.loadTrips()
	s.mu.Unlock()
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, t)
}

// checkTrip says what's wrong with a trip, or "".
func checkTrip(t *Trip, v *recipes.View) string {
	switch {
	case t.ID == "" || len(t.ID) > 64:
		return "id must be 1 to 64 characters"
	case !tripTrades[t.Trade]:
		return "unknown trade " + t.Trade
	case t.Site != "" && tripSites[t.Site] != t.Trade:
		return "no site " + t.Site + " for " + t.Trade
	case t.Started <= 0:
		return "started must be set"
	case t.Seconds < 0 || t.Seconds > 30*24*3600 || math.IsNaN(t.Seconds):
		return "seconds out of range"
	case len(t.Counts) > 100:
		return "too many goods"
	}
	switch t.Status {
	case "running":
		if t.RunningSince <= 0 || t.Ended != 0 {
			return "a running trip needs runningSince and no ended"
		}
	case "paused":
		if t.RunningSince != 0 || t.Ended != 0 {
			return "a paused trip has no runningSince or ended"
		}
	case "done":
		if t.RunningSince != 0 || t.Ended <= 0 {
			return "a done trip needs ended and no runningSince"
		}
	default:
		return "status must be running, paused or done"
	}
	for k, n := range t.Counts {
		if n < 0 || n > 1e6 {
			return "count out of range for " + k
		}
		if !targetExists(v, "item:"+k) {
			return "no item " + k
		}
	}
	return ""
}

// putTrip saves a trip, replacing the one with the same id in place; with
// remove set it deletes that trip.
func (s *Server) putTrip(w http.ResponseWriter, r *http.Request) {
	var in Trip
	if !decode(w, r, &in) {
		return
	}
	if !in.Remove {
		v, err := recipes.LoadView(s.dir)
		if err != nil {
			httpError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if in.Counts == nil {
			in.Counts = map[string]int{}
		}
		if msg := checkTrip(&in, v); msg != "" {
			httpError(w, http.StatusBadRequest, msg)
			return
		}
		in.Seconds = math.Round(in.Seconds)
	} else if in.ID == "" {
		httpError(w, http.StatusBadRequest, "id must be set")
		return
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	t, err := s.loadTrips()
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	found := false
	kept := t.Trips[:0]
	for _, x := range t.Trips {
		if x.ID != in.ID {
			kept = append(kept, x)
			continue
		}
		found = true
		if !in.Remove {
			kept = append(kept, in)
		}
	}
	t.Trips = kept
	if !found && !in.Remove {
		t.Trips = append(t.Trips, in)
	}
	if err := recipes.WriteJSON(filepath.Join(s.dir, TripsFile), t); err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, t)
}
