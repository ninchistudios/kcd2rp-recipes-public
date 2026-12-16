// Package web serves the UI and its small JSON API on localhost.
//
//	GET    /                  the UI
//	GET    /static/...        UI assets, embedded in the binary
//	GET    /api/data          the wiki recipes with overrides applied (recipes.View)
//	GET    /api/flags         mismatch flags
//	POST   /api/flags         {"recipe": id, "note": text}: flag a recipe, or update its note
//	DELETE /api/flags?recipe= clear a flag
//	GET    /api/notes         feedback notes on recipes and items
//	POST   /api/notes         {"target": "recipe:<id>"|"item:<key>", "text": ...}: set, or clear with ""
//	GET    /api/xp            crafting XP seen in game, per recipe
//	POST   /api/xp            {"recipe", "xp", "atLevel", "source"}: record, or clear with xp 0
//	GET    /api/commissions   the commission board figures entered, kept for the estimates
//	POST   /api/commissions   {"id", "recipe", "qty", "pay", "boardXP", "bonus", "atLevel"}: record by
//	                          card id, or remove with pay and boardXP 0
//	GET    /api/trips         gathering trips timed (running, paused, done)
//	POST   /api/trips         a whole trip, saved by id; {"id", "remove": true} deletes it
//
// Recipes and overrides are re-read on every /api/data request, so an edited
// overrides.json shows on the next page load without a restart.
package web

import (
	"embed"
	"encoding/json"
	"io/fs"
	"log"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/ninchistudios/kcd2rp-recipes-public/internal/recipes"
)

//go:embed static
var static embed.FS

// Server holds the data directory and guards writes to flags.json.
type Server struct {
	dir string
	mu  sync.Mutex
	now func() time.Time
}

// New returns the app's handler, reading and writing files in dataDir.
func New(dataDir string) http.Handler {
	s := &Server{dir: dataDir, now: time.Now}
	assets, _ := fs.Sub(static, "static")

	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeFileFS(w, r, assets, "index.html")
	})
	mux.Handle("GET /static/", http.StripPrefix("/static/", noCache(http.FileServerFS(assets))))
	mux.HandleFunc("GET /api/data", s.data)
	mux.HandleFunc("GET /api/flags", s.listFlags)
	mux.HandleFunc("POST /api/flags", s.putFlag)
	mux.HandleFunc("DELETE /api/flags", s.deleteFlag)
	mux.HandleFunc("GET /api/notes", s.listNotes)
	mux.HandleFunc("POST /api/notes", s.putNote)
	mux.HandleFunc("GET /api/xp", s.listXP)
	mux.HandleFunc("POST /api/xp", s.putXP)
	mux.HandleFunc("GET /api/commissions", s.listCommissions)
	mux.HandleFunc("POST /api/commissions", s.putCommission)
	mux.HandleFunc("GET /api/trips", s.listTrips)
	mux.HandleFunc("POST /api/trips", s.putTrip)
	return localOnly(mux)
}

func (s *Server) data(w http.ResponseWriter, r *http.Request) {
	v, err := recipes.LoadView(s.dir)
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, v)
}

// localOnly refuses requests whose Host isn't this machine, so a web page on
// another site can't reach the API through DNS rebinding.
func localOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		if IsLocalHost(host) {
			next.ServeHTTP(w, r)
		} else {
			httpError(w, http.StatusForbidden, "local requests only")
		}
	})
}

// IsLocalHost reports whether host (without its port) is one the planner
// answers to. The server must listen only on one of these, too.
func IsLocalHost(host string) bool {
	switch host {
	case "localhost", "127.0.0.1", "::1", "[::1]":
		return true
	}
	return false
}

func noCache(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		h.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("write response: %v", err)
	}
}

func httpError(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

// isJSON reports whether the request says its body is JSON. A cross-site form
// can't send that without a CORS preflight, which this server never grants.
func isJSON(r *http.Request) bool {
	return strings.HasPrefix(r.Header.Get("Content-Type"), "application/json")
}
