package recipes

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func mustParse(t *testing.T) *Data {
	t.Helper()
	b, err := os.ReadFile("testdata/mini.html")
	if err != nil {
		t.Fatal(err)
	}
	d, err := Parse(string(b))
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func byID(d *Data) map[string]Recipe {
	m := map[string]Recipe{}
	for _, r := range d.Recipes {
		m[r.ID] = r
	}
	return m
}

func TestParseCrafts(t *testing.T) {
	d := mustParse(t)
	want := []Craft{
		{ID: "smithing", Name: "Smithing", Anchor: "smithing", Station: "a smith's forge", Pieces: 4},
		{ID: "brewing", Name: "Brewing", Anchor: "brewing", Station: "a tavern's brewing vat", Pieces: 2},
		{ID: "carpentry", Name: "Carpentry", Anchor: "joinery", Station: "a carpenter's bench", Pieces: 2},
	}
	got, _ := json.Marshal(d.Crafts)
	exp, _ := json.Marshal(want)
	if string(got) != string(exp) {
		t.Errorf("crafts\n got %s\nwant %s", got, exp)
	}
	if len(d.Recipes) != 11 {
		t.Errorf("got %d recipes, want 11 (8 pieces + 3 parts)", len(d.Recipes))
	}
}

func TestParseRows(t *testing.T) {
	m := byID(mustParse(t))
	worth := func(n int) *int { return &n }
	cases := []Recipe{
		{ID: "smithing/steel-from-iron-ore-coal", Craft: "smithing", Level: 2, Name: "steel", Item: "steel", Yield: 2, Part: true,
			Inputs: []Input{{"iron ore", 3}, {"coal", 2}}},
		{ID: "smithing/iron", Craft: "smithing", Level: 1, Name: "Iron", Item: "Iron", Yield: 3,
			Inputs: []Input{{"iron ore", 2}, {"coal", 1}}, Fee: 1, Time: 6, Worth: worth(15)},
		{ID: "smithing/painted-pavese", Craft: "smithing", Level: 1, Name: "Painted pavese", Item: "Painted pavese", Yield: 1, Variants: 39,
			Inputs: []Input{{"logs", 1}}, Fee: 1, Time: 10, Worth: worth(30)},
		{ID: "smithing/farmers-horseshoes", Craft: "smithing", Level: 1, Name: "Farmer's horseshoes", Item: "Farmer's horseshoes", Yield: 1,
			Inputs: []Input{{"Scrap metal", 1}}, Time: 10, Worth: worth(20)},
		{ID: "smithing/hunting-sword-recipe-2", Craft: "smithing", Level: 2, Name: "Hunting sword (recipe 2)", Item: "Hunting sword", Yield: 1,
			Inputs: []Input{{"Scrap metal", 1}, {"steel", 1}, {"coal", 3}}, Fee: 3, Time: 10, Worth: worth(82)},
		{ID: "brewing/wine", Craft: "brewing", Level: 3, Name: "Wine", Item: "Wine", Yield: 3,
			Inputs: []Input{{"grapes", 2}}, Fee: 1, Time: 8, Worth: worth(9)},
		{ID: "carpentry/straw-bed", Craft: "carpentry", Level: 1, Name: "Straw bed", Item: "Straw bed", Yield: 1,
			Inputs: []Input{{"logs", 17}, {"hay", 3}}, Fee: 2, Time: 10, Kind: "Beds", Size: "large"},
		{ID: "carpentry/wash-bucket", Craft: "carpentry", Level: 1, Name: "Wash bucket", Item: "Wash bucket", Yield: 1,
			Inputs: []Input{}, Fee: 2, Time: 10, Kind: "Comfort", Size: "small"},
	}
	for _, want := range cases {
		got, ok := m[want.ID]
		if !ok {
			t.Errorf("missing %s", want.ID)
			continue
		}
		if !sameRecipe(got, want) {
			g, _ := json.Marshal(got)
			w, _ := json.Marshal(want)
			t.Errorf("%s\n got %s\nwant %s", want.ID, g, w)
		}
	}
}

func TestParseRejectsUnknownMarkup(t *testing.T) {
	b, _ := os.ReadFile("testdata/mini.html")
	page := strings.Replace(string(b), "<td>6 s</td>", "<td>6 min</td>", 1)
	if _, err := Parse(page); err == nil {
		t.Error("want an error for an unrecognised time cell")
	}
	page = strings.Replace(string(b), "from level 2 (1 Iron)", "from level two (1 Iron)", 1)
	if _, err := Parse(page); err == nil {
		t.Error("want an error for a parts entry that doesn't parse")
	}
	// A craft heading that changes must not merge that craft into the one
	// before it.
	page = strings.Replace(string(b), "<h3 id='brewing'>", `<h3 id="brewing">`, 1)
	if _, err := Parse(page); err == nil {
		t.Error("want an error for a craft heading that doesn't parse")
	}
	// A table or row the parser skips leaves pieces unread.
	page = strings.Replace(string(b), "<table>", `<table class="x">`, 1)
	if _, err := Parse(page); err == nil {
		t.Error("want an error for a table that doesn't parse")
	}
	page = strings.Replace(string(b), "<p>Its parts:", `<p class="x">Its parts:`, 1)
	if _, err := Parse(page); err == nil {
		t.Error("want an error for a parts line that doesn't parse")
	}
}

func TestItemOf(t *testing.T) {
	for in, want := range map[string]string{
		"Hunting sword (recipe 2)":          "Hunting sword",
		"Iron (Armouring)":                  "Iron",
		"Training longsword (plain)":        "Training longsword (plain)",
		"Decorated sword pommel (Smithing)": "Decorated sword pommel",
		"Leather apron (style 2)":           "Leather apron (style 2)",
	} {
		if got := ItemOf(in); got != want {
			t.Errorf("ItemOf(%q) = %q, want %q", in, got, want)
		}
	}
}
