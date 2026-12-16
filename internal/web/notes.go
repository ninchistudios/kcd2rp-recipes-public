package web

import (
	"encoding/json"
	"errors"
	"io/fs"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/ninchistudios/kcd2rp-recipes-public/internal/recipes"
)

// Notes is data/notes.json: free-text notes on recipes and items. Keyed by
// "recipe:<id>" or "item:<key>".
type Notes struct {
	Notes map[string]Note `json:"notes"`
}

// Note is one piece of feedback.
type Note struct {
	Text string `json:"text"`
	Date string `json:"date"`
}

// XPLog is data/xp.json: crafting XP seen in the game, one per recipe, used
// to estimate the XP of recipes nobody has looked at yet.
type XPLog struct {
	XP map[string]XPObs `json:"xp"`
}

// XPObs is the XP one piece gave, as the game showed it at the player's level
// then (a piece below your level gives less).
type XPObs struct {
	XP      float64 `json:"xp"`
	AtLevel int     `json:"atLevel"`
	Source  string  `json:"source"` // "bench" (the craft window) or "board" (worked back from a commission)
	Date    string  `json:"date"`
}

const (
	NotesFile = "notes.json"
	XPFile    = "xp.json"
)

// readFile decodes name from the data dir into v; a missing file leaves v as is.
func (s *Server) readFile(name string, v any) error {
	b, err := os.ReadFile(filepath.Join(s.dir, name))
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return json.Unmarshal(b, v)
}

func (s *Server) loadNotes() (*Notes, error) {
	n := &Notes{}
	if err := s.readFile(NotesFile, n); err != nil {
		return nil, err
	}
	if n.Notes == nil {
		n.Notes = map[string]Note{}
	}
	return n, nil
}

func (s *Server) loadXP() (*XPLog, error) {
	x := &XPLog{}
	if err := s.readFile(XPFile, x); err != nil {
		return nil, err
	}
	if x.XP == nil {
		x.XP = map[string]XPObs{}
	}
	return x, nil
}

func (s *Server) listNotes(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	n, err := s.loadNotes()
	s.mu.Unlock()
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, n)
}

// putNote sets the note on a recipe or item; empty text removes it.
func (s *Server) putNote(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Target string `json:"target"`
		Text   string `json:"text"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Text = strings.TrimSpace(in.Text)
	if utf8.RuneCountInString(in.Text) > maxNote {
		httpError(w, http.StatusBadRequest, "note too long")
		return
	}
	v, err := recipes.LoadView(s.dir)
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if !targetExists(v, in.Target) {
		httpError(w, http.StatusNotFound, "no such recipe or item: "+in.Target)
		return
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	n, err := s.loadNotes()
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if in.Text == "" {
		delete(n.Notes, in.Target)
	} else {
		n.Notes[in.Target] = Note{Text: in.Text, Date: s.now().Format("2006-01-02")}
	}
	if err := recipes.WriteJSON(filepath.Join(s.dir, NotesFile), n); err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, n)
}

func (s *Server) listXP(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	x, err := s.loadXP()
	s.mu.Unlock()
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, x)
}

// putXP records the XP a recipe gave; xp 0 removes the record.
func (s *Server) putXP(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Recipe  string  `json:"recipe"`
		XP      float64 `json:"xp"`
		AtLevel int     `json:"atLevel"`
		Source  string  `json:"source"`
	}
	if !decode(w, r, &in) {
		return
	}
	if in.XP < 0 || in.XP > 100000 || math.IsNaN(in.XP) {
		httpError(w, http.StatusBadRequest, "xp out of range")
		return
	}
	if in.XP > 0 && (in.AtLevel < 1 || in.AtLevel > 10) {
		httpError(w, http.StatusBadRequest, "atLevel must be 1 to 10")
		return
	}
	if in.Source == "" {
		in.Source = "bench"
	}
	if in.Source != "bench" && in.Source != "board" {
		httpError(w, http.StatusBadRequest, `source must be "bench" or "board"`)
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

	s.mu.Lock()
	defer s.mu.Unlock()
	x, err := s.loadXP()
	if err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if in.XP == 0 {
		delete(x.XP, in.Recipe)
	} else {
		x.XP[in.Recipe] = XPObs{XP: math.Round(in.XP*100) / 100, AtLevel: in.AtLevel, Source: in.Source, Date: s.now().Format("2006-01-02")}
	}
	if err := recipes.WriteJSON(filepath.Join(s.dir, XPFile), x); err != nil {
		httpError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, x)
}

func targetExists(v *recipes.View, target string) bool {
	kind, id, ok := strings.Cut(target, ":")
	if !ok {
		return false
	}
	switch kind {
	case "recipe":
		for _, list := range [][]recipes.ViewRecipe{v.Recipes, v.Removed} {
			for _, r := range list {
				if r.ID == id {
					return true
				}
			}
		}
	case "item":
		for _, it := range v.Items {
			if it.Key == id {
				return true
			}
		}
	}
	return false
}

// decode reads a JSON request body into v, answering the error itself.
func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	if !isJSON(r) {
		httpError(w, http.StatusUnsupportedMediaType, "send application/json")
		return false
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(v); err != nil {
		httpError(w, http.StatusBadRequest, "bad JSON: "+err.Error())
		return false
	}
	return true
}
