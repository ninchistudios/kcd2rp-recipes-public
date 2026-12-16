package web

import (
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/ninchistudios/kcd2rp-recipes-public/internal/recipes"
)

// Flags is data/flags.json: recipes the user has seen differ in game. Read
// it to write overrides (see AGENTS.md), then clear the flags handled.
type Flags struct {
	Flags []Flag `json:"flags"`
}

// Flag marks one recipe as not matching the game.
type Flag struct {
	Recipe string              `json:"recipe"`
	Note   string              `json:"note"`
	Date   string              `json:"date"` // YYYY-MM-DD
	Seen   *recipes.ViewRecipe `json:"seen"` // the recipe as the app showed it when flagged
}

const maxNote = 2000

func (s *Server) loadFlags() (*Flags, error) {
	f := &Flags{Flags: []Flag{}}
	b, err := os.ReadFile(filepath.Join(s.dir, recipes.FlagsFile))
	if errors.Is(err, fs.ErrNotExist) {
		return f, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, f); err != nil {
		return nil, err
	}
	if f.Flags == nil {
		f.Flags = []Flag{}
	}
	return f, nil
}

func (s *Server) listFlags(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	f, err := s.loadFlags()
	s.mu.Unlock()
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, f)
}

func (s *Server) putFlag(w http.ResponseWriter, r *http.Request) {
	if !isJSON(r) {
		httpError(w, http.StatusUnsupportedMediaType, "send application/json")
		return
	}
	var in struct {
		Recipe string `json:"recipe"`
		Note   string `json:"note"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&in); err != nil {
		httpError(w, http.StatusBadRequest, "bad JSON: "+err.Error())
		return
	}
	in.Note = strings.TrimSpace(in.Note)
	if utf8.RuneCountInString(in.Note) > maxNote {
		httpError(w, http.StatusBadRequest, "note too long")
		return
	}

	v, err := recipes.LoadView(s.dir)
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	var seen *recipes.ViewRecipe
	for _, list := range [][]recipes.ViewRecipe{v.Recipes, v.Removed} {
		for i := range list {
			if list[i].ID == in.Recipe {
				seen = &list[i]
			}
		}
	}
	if seen == nil {
		httpError(w, http.StatusNotFound, "no recipe "+in.Recipe)
		return
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	f, err := s.loadFlags()
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	flag := Flag{Recipe: in.Recipe, Note: in.Note, Date: s.now().Format("2006-01-02"), Seen: seen}
	replaced := false
	for i := range f.Flags {
		if f.Flags[i].Recipe == in.Recipe {
			f.Flags[i] = flag
			replaced = true
		}
	}
	if !replaced {
		f.Flags = append(f.Flags, flag)
	}
	if err := recipes.WriteJSON(filepath.Join(s.dir, recipes.FlagsFile), f); err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, f)
}

func (s *Server) deleteFlag(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("recipe")
	s.mu.Lock()
	defer s.mu.Unlock()
	f, err := s.loadFlags()
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	kept := []Flag{}
	for _, fl := range f.Flags {
		if fl.Recipe != id {
			kept = append(kept, fl)
		}
	}
	if len(kept) == len(f.Flags) {
		httpError(w, http.StatusNotFound, "no flag on "+id)
		return
	}
	f.Flags = kept
	if err := recipes.WriteJSON(filepath.Join(s.dir, recipes.FlagsFile), f); err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, f)
}
