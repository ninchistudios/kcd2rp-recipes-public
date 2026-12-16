// Package recipes holds the recipe data model, the wiki parser and the
// overrides that correct the wiki where it disagrees with the game.
package recipes

import (
	"regexp"
	"strings"
)

// Data is what the update command writes to data/recipes.json: the wiki, unchanged.
type Data struct {
	Source  string   `json:"source"`
	Fetched string   `json:"fetched"` // YYYY-MM-DD
	Crafts  []Craft  `json:"crafts"`
	Recipes []Recipe `json:"recipes"`
}

// Craft is one of the nine crafts.
type Craft struct {
	ID      string `json:"id"`      // e.g. "smithing"
	Name    string `json:"name"`    // e.g. "Smithing"
	Anchor  string `json:"anchor"`  // its section on the wiki page, e.g. "joinery" for Carpentry
	Station string `json:"station"` // e.g. "a smith's forge"
	Pieces  int    `json:"pieces"`  // the count the wiki heading claims
}

// Recipe is one way of making one item.
type Recipe struct {
	ID       string  `json:"id"`    // craft/slug, stable across updates
	Craft    string  `json:"craft"` // Craft.ID
	Level    int     `json:"level"` // craft level the recipe opens at
	Name     string  `json:"name"`  // as the wiki shows it, e.g. "Hunting sword (recipe 2)"
	Item     string  `json:"item"`  // the item it makes, e.g. "Hunting sword"
	Yield    int     `json:"yield"` // items per craft
	Variants int     `json:"variants,omitempty"`
	Part     bool    `json:"part,omitempty"` // from the craft's "Its parts" line
	Inputs   []Input `json:"inputs"`
	Fee      int     `json:"fee"`             // groschen per craft
	Time     int     `json:"time"`            // seconds per craft, for a novice
	Worth    *int    `json:"worth,omitempty"` // groschen, absent for carpentry
	Kind     string  `json:"kind,omitempty"`  // carpentry only
	Size     string  `json:"size,omitempty"`  // carpentry only
}

// Input is one ingredient line of a recipe.
type Input struct {
	Item string `json:"item"`
	Qty  int    `json:"qty"`
}

// Key normalises an item name for matching: the wiki's capitalisation varies
// ("steel" vs "Steel").
func Key(name string) string {
	return strings.ToLower(strings.TrimSpace(name))
}

var (
	reRecipeN   = regexp.MustCompile(`\s*\(recipe \d+\)$`)
	reCraftNote = regexp.MustCompile(`\s*\((Smithing|Armouring|Tailoring|Bowyery|Jewelling|Alchemy|Cooking|Brewing|Carpentry)\)$`)
)

// ItemOf turns a recipe's display name into the item it makes: "Hunting sword
// (recipe 2)" and "Iron (Armouring)" are other recipes for "Hunting sword" and
// "Iron".
func ItemOf(name string) string {
	n := reRecipeN.ReplaceAllString(name, "")
	n = reCraftNote.ReplaceAllString(n, "")
	return strings.TrimSpace(n)
}

// Slug makes an ID fragment from a name.
func Slug(s string) string {
	var b strings.Builder
	dash := false
	for _, r := range strings.ToLower(s) {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
			b.WriteRune(r)
			dash = false
		case r == '\'':
			// "Farmer's" -> "farmers"
		default:
			if !dash && b.Len() > 0 {
				b.WriteByte('-')
				dash = true
			}
		}
	}
	return strings.TrimSuffix(b.String(), "-")
}
