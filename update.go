package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/ninchistudios/kcd2rp-recipes-public/internal/recipes"
)

const wikiURL = "https://wiki.kcdroleplay.com/recipes/"

func update(args []string) error {
	fl := flag.NewFlagSet("update", flag.ExitOnError)
	src := fl.String("url", wikiURL, "page to fetch")
	in := fl.String("in", "", "read this saved HTML file instead of fetching")
	dataDir := fl.String("data", defaultDataDir(), "data directory")
	_ = fl.Parse(args)

	var page []byte
	var err error
	if *in != "" {
		page, err = os.ReadFile(*in)
	} else {
		page, err = fetch(*src)
	}
	if err != nil {
		return err
	}

	d, err := recipes.Parse(string(page))
	if err != nil {
		return fmt.Errorf("parse: %w", err)
	}
	d.Source = *src
	d.Fetched = time.Now().Format("2006-01-02")

	path := filepath.Join(*dataDir, recipes.RecipesFile)
	old, err := recipes.LoadData(path)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}

	ov, err := recipes.LoadOverrides(filepath.Join(*dataDir, recipes.OverridesFile))
	if err != nil {
		return err
	}
	v, err := recipes.Build(d, ov)
	if err != nil {
		return err
	}

	if err := recipes.WriteJSON(path, d); err != nil {
		return err
	}
	fmt.Printf("wrote %s: %d recipes\n\n", path, len(d.Recipes))
	report(os.Stdout, d, v, old)
	return nil
}

func check(args []string) error {
	fl := flag.NewFlagSet("check", flag.ExitOnError)
	dataDir := fl.String("data", defaultDataDir(), "data directory")
	_ = fl.Parse(args)
	d, err := recipes.LoadData(filepath.Join(*dataDir, recipes.RecipesFile))
	if err != nil {
		return err
	}
	ov, err := recipes.LoadOverrides(filepath.Join(*dataDir, recipes.OverridesFile))
	if err != nil {
		return err
	}
	v, err := recipes.Build(d, ov)
	if err != nil {
		return err
	}
	report(os.Stdout, d, v, nil)
	return nil
}

func fetch(url string) ([]byte, error) {
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "kcd2rp-recipes (personal recipe browser)")
	c := &http.Client{Timeout: 30 * time.Second}
	resp, err := c.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("fetch %s: %s", url, resp.Status)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 16<<20))
}

func report(w io.Writer, d *recipes.Data, v *recipes.View, old *recipes.Data) {
	p := func(f string, a ...any) { fmt.Fprintf(w, f, a...) }

	p("Crafts (pieces parsed / the wiki heading's count, plus part recipes):\n")
	pieces := map[string]int{}
	parts := map[string]int{}
	for _, r := range d.Recipes {
		if r.Part {
			parts[r.Craft]++
		} else {
			pieces[r.Craft]++
		}
	}
	total := 0
	for _, c := range d.Crafts {
		mark := "ok"
		if pieces[c.ID] != c.Pieces {
			mark = "MISMATCH"
		}
		p("  %-10s %4d / %4d %-8s + %d parts\n", c.Name, pieces[c.ID], c.Pieces, mark, parts[c.ID])
		total += pieces[c.ID]
	}
	p("  total      %4d pieces + %d part recipes\n\n", total, len(d.Recipes)-total)

	var dups, named []string
	seen := map[string]int{}
	for _, r := range d.Recipes {
		if r.Part {
			continue
		}
		k := r.Craft + "/" + r.Name
		if seen[k]++; seen[k] == 2 {
			dups = append(dups, k)
		}
		if strings.Contains(r.Name, "(") && r.Name != r.Item {
			named = append(named, fmt.Sprintf("%s -> %s", r.Name, r.Item))
		}
	}
	if len(dups) > 0 {
		p("Recipes sharing a name within a craft (numbered IDs): %s\n\n", strings.Join(dups, ", "))
	}
	p("Names read as another recipe for an item (%d):\n", len(named))
	for _, n := range named {
		p("  %s\n", n)
	}

	var raw []string
	multi := 0
	for _, it := range v.Items {
		if it.Raw {
			raw = append(raw, fmt.Sprintf("%s (%d)", it.Name, len(it.UsedIn)))
		}
		if len(it.Makes) > 1 {
			multi++
		}
	}
	p("\nItems: %d, of which %d have more than one recipe.\n", len(v.Items), multi)
	p("Raw materials, nothing makes them (recipes using each) (%d):\n  %s\n", len(raw), strings.Join(raw, ", "))

	if len(v.Problems) > 0 {
		p("\nOVERRIDE PROBLEMS:\n")
		for _, pr := range v.Problems {
			p("  %s\n", pr)
		}
	}

	if old != nil {
		p("\nChanges since the previous update (%s):\n", old.Fetched)
		before := map[string]recipes.Recipe{}
		for _, r := range old.Recipes {
			before[r.ID] = r
		}
		var added, changed []string
		for _, r := range d.Recipes {
			o, ok := before[r.ID]
			delete(before, r.ID)
			switch {
			case !ok:
				added = append(added, r.ID)
			case !equalJSON(o, r):
				changed = append(changed, r.ID)
			}
		}
		var removed []string
		for id := range before {
			removed = append(removed, id)
		}
		sort.Strings(removed)
		if len(added)+len(changed)+len(removed) == 0 {
			p("  none\n")
		}
		for _, x := range []struct {
			label string
			ids   []string
		}{{"added", added}, {"changed", changed}, {"removed", removed}} {
			if len(x.ids) > 0 {
				p("  %s (%d): %s\n", x.label, len(x.ids), strings.Join(x.ids, ", "))
			}
		}
	}
}

func equalJSON(a, b any) bool {
	ja, _ := json.Marshal(a)
	jb, _ := json.Marshal(b)
	return string(ja) == string(jb)
}
