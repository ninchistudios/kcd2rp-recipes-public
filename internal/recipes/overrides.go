package recipes

import (
	"bytes"
	"encoding/json"
	"fmt"
	"sort"
)

// Overrides is data/overrides.json: corrections to the wiki, kept in code.
type Overrides struct {
	Overrides []Override `json:"overrides"`
}

// Override does exactly one of: patch fields of a wiki recipe (Set), remove a
// wiki recipe (Remove), or add a recipe the wiki lacks (Add).
//
// Wiki is a copy of the wiki row the override was written against. When the
// fetched row stops matching it, the override is stale: the wiki has been
// fixed or has changed again, and the override needs a look.
type Override struct {
	ID     string          `json:"id,omitempty"` // target of Set or Remove
	Reason string          `json:"reason"`
	Date   string          `json:"date"` // YYYY-MM-DD
	Wiki   *Recipe         `json:"wiki,omitempty"`
	Set    json.RawMessage `json:"set,omitempty"`
	Remove bool            `json:"remove,omitempty"`
	Add    *Recipe         `json:"add,omitempty"`
}

// View is the wiki with the overrides applied, plus the item index: what the
// UI loads.
type View struct {
	Source   string       `json:"source"`
	Fetched  string       `json:"fetched"`
	Crafts   []Craft      `json:"crafts"`
	Recipes  []ViewRecipe `json:"recipes"`
	Removed  []ViewRecipe `json:"removed"` // wiki recipes an override removed
	Items    []Item       `json:"items"`
	Problems []string     `json:"problems"` // stale or broken overrides
}

// ViewRecipe is a recipe as the UI sees it, marked if an override touched it.
type ViewRecipe struct {
	Recipe
	Override *Applied `json:"override,omitempty"`
}

// Applied describes the override behind a ViewRecipe.
type Applied struct {
	Kind   string  `json:"kind"` // patched, added or removed
	Reason string  `json:"reason"`
	Date   string  `json:"date"`
	Wiki   *Recipe `json:"wiki,omitempty"` // what the wiki says now; absent for added
	Stale  bool    `json:"stale,omitempty"`
}

// Item is anything that is made or used.
type Item struct {
	Key    string   `json:"key"`
	Name   string   `json:"name"`
	Raw    bool     `json:"raw"`    // nothing makes it: gathered or bought
	Makes  []string `json:"makes"`  // IDs of recipes that make it
	UsedIn []string `json:"usedIn"` // IDs of recipes that use it
}

// Build applies the overrides to the wiki data and indexes the items.
func Build(d *Data, ov *Overrides) (*View, error) {
	v := &View{Source: d.Source, Fetched: d.Fetched, Crafts: d.Crafts, Recipes: []ViewRecipe{}, Removed: []ViewRecipe{}, Problems: []string{}}

	byID := map[string]int{}
	for i, r := range d.Recipes {
		byID[r.ID] = i
	}
	type change struct {
		o      Override
		recipe Recipe
		remove bool
	}
	changes := map[string]change{}
	var added []ViewRecipe

	for n, o := range ov.Overrides {
		label := fmt.Sprintf("override %d (%s)", n+1, o.ID)
		ops := 0
		for _, set := range []bool{len(o.Set) > 0, o.Remove, o.Add != nil} {
			if set {
				ops++
			}
		}
		if ops != 1 {
			return nil, fmt.Errorf("%s: needs exactly one of set, remove or add", label)
		}
		if o.Reason == "" || o.Date == "" {
			return nil, fmt.Errorf("%s: needs a reason and a date", label)
		}

		if o.Add != nil {
			r := *o.Add
			label = fmt.Sprintf("override %d (add %s)", n+1, r.ID)
			if r.ID == "" || r.Craft == "" || r.Item == "" || r.Level == 0 || r.Yield == 0 {
				return nil, fmt.Errorf("%s: an added recipe needs id, craft, item, level and yield", label)
			}
			if err := checkRecipe(r); err != nil {
				return nil, fmt.Errorf("%s: %w", label, err)
			}
			if _, clash := byID[r.ID]; clash {
				v.Problems = append(v.Problems, label+": the wiki now has a recipe with this ID; check whether the override is still needed (not applied)")
				continue
			}
			if r.Name == "" {
				r.Name = r.Item
			}
			if r.Inputs == nil {
				r.Inputs = []Input{}
			}
			added = append(added, ViewRecipe{Recipe: r, Override: &Applied{Kind: "added", Reason: o.Reason, Date: o.Date}})
			byID[r.ID] = -1
			continue
		}

		i, ok := byID[o.ID]
		if !ok || i < 0 {
			v.Problems = append(v.Problems, label+": the wiki has no recipe with this ID (not applied)")
			continue
		}
		if _, dup := changes[o.ID]; dup {
			return nil, fmt.Errorf("%s: more than one override for this recipe", label)
		}
		if o.Wiki == nil {
			return nil, fmt.Errorf("%s: needs a copy of the wiki row it was written against", label)
		}
		wiki := d.Recipes[i]
		c := change{o: o, remove: o.Remove, recipe: wiki}
		if !o.Remove {
			patched, err := applySet(wiki, o.Set)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", label, err)
			}
			c.recipe = patched
		}
		if !sameRecipe(*o.Wiki, wiki) {
			v.Problems = append(v.Problems, label+": stale, the wiki row has changed since the override was written")
		}
		changes[o.ID] = c
	}

	for _, r := range d.Recipes {
		c, ok := changes[r.ID]
		if !ok {
			v.Recipes = append(v.Recipes, ViewRecipe{Recipe: r})
			continue
		}
		wiki := r
		a := &Applied{Kind: "patched", Reason: c.o.Reason, Date: c.o.Date, Wiki: &wiki, Stale: !sameRecipe(*c.o.Wiki, r)}
		if c.remove {
			a.Kind = "removed"
			v.Removed = append(v.Removed, ViewRecipe{Recipe: r, Override: a})
			continue
		}
		v.Recipes = append(v.Recipes, ViewRecipe{Recipe: c.recipe, Override: a})
	}
	v.Recipes = append(v.Recipes, added...)
	v.Items = indexItems(v.Recipes)
	return v, nil
}

// applySet overlays the JSON fields in set onto r. Unknown fields are an
// error, so a typo in overrides.json can't silently do nothing.
func applySet(r Recipe, set json.RawMessage) (Recipe, error) {
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(set, &fields); err != nil {
		return r, fmt.Errorf("set: %w", err)
	}
	for _, k := range []string{"id", "craft"} {
		if _, ok := fields[k]; ok {
			return r, fmt.Errorf("set: %q can't be changed; remove the recipe and add a new one", k)
		}
	}
	base, _ := json.Marshal(r)
	var m map[string]json.RawMessage
	_ = json.Unmarshal(base, &m)
	for k, val := range fields {
		m[k] = val
	}
	merged, _ := json.Marshal(m)
	dec := json.NewDecoder(bytes.NewReader(merged))
	dec.DisallowUnknownFields()
	var out Recipe
	if err := dec.Decode(&out); err != nil {
		return r, fmt.Errorf("set: %w", err)
	}
	if _, ok := fields["name"]; ok {
		if _, ok := fields["item"]; !ok {
			out.Item = ItemOf(out.Name)
		}
	}
	if out.Inputs == nil {
		out.Inputs = []Input{}
	}
	if err := checkRecipe(out); err != nil {
		return r, fmt.Errorf("set: %w", err)
	}
	return out, nil
}

// checkRecipe rejects values the planner can't work with: it divides by the
// yield and multiplies by the input quantities.
func checkRecipe(r Recipe) error {
	switch {
	case r.Item == "":
		return fmt.Errorf("item can't be empty")
	case r.Level < 1:
		return fmt.Errorf("level must be 1 or more, not %d", r.Level)
	case r.Yield < 1:
		return fmt.Errorf("yield must be 1 or more, not %d", r.Yield)
	case r.Fee < 0:
		return fmt.Errorf("fee can't be negative")
	case r.Time < 0:
		return fmt.Errorf("time can't be negative")
	}
	for _, in := range r.Inputs {
		if in.Item == "" || in.Qty < 1 {
			return fmt.Errorf("each input needs an item and a qty of 1 or more (got %q × %d)", in.Item, in.Qty)
		}
	}
	return nil
}

func sameRecipe(a, b Recipe) bool {
	ja, _ := json.Marshal(a)
	jb, _ := json.Marshal(b)
	return bytes.Equal(ja, jb)
}

func indexItems(rs []ViewRecipe) []Item {
	items := map[string]*Item{}
	get := func(name string, made bool) *Item {
		k := Key(name)
		it, ok := items[k]
		if !ok {
			it = &Item{Key: k, Name: name, Makes: []string{}, UsedIn: []string{}}
			items[k] = it
		} else if made && len(it.Makes) == 0 {
			// Prefer the spelling of a recipe's output over an input's.
			it.Name = name
		}
		return it
	}
	for _, r := range rs {
		it := get(r.Item, true)
		it.Makes = append(it.Makes, r.ID)
	}
	for _, r := range rs {
		for _, in := range r.Inputs {
			it := get(in.Item, false)
			if n := len(it.UsedIn); n == 0 || it.UsedIn[n-1] != r.ID {
				it.UsedIn = append(it.UsedIn, r.ID)
			}
		}
	}
	out := make([]Item, 0, len(items))
	for _, it := range items {
		it.Raw = len(it.Makes) == 0
		out = append(out, *it)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Key < out[j].Key })
	return out
}
