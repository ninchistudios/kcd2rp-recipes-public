package recipes

import (
	"encoding/json"
	"strings"
	"testing"
)

func overrides(t *testing.T, js string) *Overrides {
	t.Helper()
	var ov Overrides
	if err := json.Unmarshal([]byte(js), &ov); err != nil {
		t.Fatal(err)
	}
	return &ov
}

func viewByID(v *View) map[string]ViewRecipe {
	m := map[string]ViewRecipe{}
	for _, r := range v.Recipes {
		m[r.ID] = r
	}
	return m
}

func wikiCopy(t *testing.T, d *Data, id string) string {
	b, _ := json.Marshal(byID(d)[id])
	return string(b)
}

func TestBuildPatch(t *testing.T) {
	d := mustParse(t)
	ov := overrides(t, `{"overrides":[{"id":"smithing/iron","reason":"game takes 2 coal","date":"2026-12-10",
		"wiki":`+wikiCopy(t, d, "smithing/iron")+`,
		"set":{"inputs":[{"item":"iron ore","qty":2},{"item":"coal","qty":2}]}}]}`)
	v, err := Build(d, ov)
	if err != nil {
		t.Fatal(err)
	}
	r := viewByID(v)["smithing/iron"]
	if r.Override == nil || r.Override.Kind != "patched" || r.Override.Stale {
		t.Fatalf("override = %+v", r.Override)
	}
	if r.Inputs[1].Qty != 2 || r.Override.Wiki.Inputs[1].Qty != 1 {
		t.Errorf("inputs %v, wiki %v", r.Inputs, r.Override.Wiki.Inputs)
	}
	if r.Yield != 3 || r.Fee != 1 {
		t.Errorf("unpatched fields changed: %+v", r.Recipe)
	}
	if len(v.Problems) != 0 {
		t.Errorf("problems: %v", v.Problems)
	}
}

func TestBuildStale(t *testing.T) {
	d := mustParse(t)
	old := byID(d)["smithing/iron"]
	old.Fee = 5 // the wiki said 5 when the override was written; it says 1 now
	b, _ := json.Marshal(old)
	ov := overrides(t, `{"overrides":[{"id":"smithing/iron","reason":"r","date":"2026-12-10","wiki":`+string(b)+`,"set":{"fee":2}}]}`)
	v, err := Build(d, ov)
	if err != nil {
		t.Fatal(err)
	}
	if r := viewByID(v)["smithing/iron"]; !r.Override.Stale || r.Fee != 2 {
		t.Errorf("want a stale override still applied, got %+v fee %d", r.Override, r.Fee)
	}
	if len(v.Problems) != 1 || !strings.Contains(v.Problems[0], "stale") {
		t.Errorf("problems: %v", v.Problems)
	}
}

func TestBuildRemoveAndAdd(t *testing.T) {
	d := mustParse(t)
	ov := overrides(t, `{"overrides":[
		{"id":"brewing/wine","remove":true,"reason":"not in game","date":"2026-12-10","wiki":`+wikiCopy(t, d, "brewing/wine")+`},
		{"add":{"id":"brewing/plum-wine","craft":"brewing","level":4,"item":"Plum wine","yield":3,
			"inputs":[{"item":"plums","qty":3}],"fee":1,"time":9},"reason":"in game, not on wiki","date":"2026-12-10"}]}`)
	v, err := Build(d, ov)
	if err != nil {
		t.Fatal(err)
	}
	m := viewByID(v)
	if _, ok := m["brewing/wine"]; ok {
		t.Error("removed recipe still listed")
	}
	if len(v.Removed) != 1 || v.Removed[0].ID != "brewing/wine" || v.Removed[0].Override.Kind != "removed" {
		t.Errorf("removed = %+v", v.Removed)
	}
	add, ok := m["brewing/plum-wine"]
	if !ok || add.Override.Kind != "added" || add.Name != "Plum wine" {
		t.Errorf("added = %+v", add)
	}
	for _, it := range v.Items {
		if it.Key == "plums" && (len(it.UsedIn) != 1 || !it.Raw) {
			t.Errorf("plums = %+v", it)
		}
		if it.Key == "wine" {
			t.Errorf("wine still indexed: %+v", it)
		}
	}
}

func TestBuildErrors(t *testing.T) {
	d := mustParse(t)
	iron := wikiCopy(t, d, "smithing/iron")
	for name, js := range map[string]string{
		"typo in set":       `{"overrides":[{"id":"smithing/iron","reason":"r","date":"d","wiki":` + iron + `,"set":{"feee":2}}]}`,
		"craft in set":      `{"overrides":[{"id":"smithing/iron","reason":"r","date":"d","wiki":` + iron + `,"set":{"craft":"armouring"}}]}`,
		"no wiki copy":      `{"overrides":[{"id":"smithing/iron","reason":"r","date":"d","set":{"fee":2}}]}`,
		"no reason":         `{"overrides":[{"id":"smithing/iron","date":"d","wiki":` + iron + `,"set":{"fee":2}}]}`,
		"two operations":    `{"overrides":[{"id":"smithing/iron","reason":"r","date":"d","wiki":` + iron + `,"set":{"fee":2},"remove":true}]}`,
		"two on a recipe":   `{"overrides":[{"id":"smithing/iron","reason":"r","date":"d","wiki":` + iron + `,"set":{"fee":2}},{"id":"smithing/iron","reason":"r","date":"d","wiki":` + iron + `,"remove":true}]}`,
		"yield 0 in set":    `{"overrides":[{"id":"smithing/iron","reason":"r","date":"d","wiki":` + iron + `,"set":{"yield":0}}]}`,
		"yield null in set": `{"overrides":[{"id":"smithing/iron","reason":"r","date":"d","wiki":` + iron + `,"set":{"yield":null}}]}`,
		"negative yield":    `{"overrides":[{"id":"smithing/iron","reason":"r","date":"d","wiki":` + iron + `,"set":{"yield":-1}}]}`,
		"qty 0 input":       `{"overrides":[{"id":"smithing/iron","reason":"r","date":"d","wiki":` + iron + `,"set":{"inputs":[{"item":"coal","qty":0}]}}]}`,
		"added yield -1":    `{"overrides":[{"add":{"id":"x/y","craft":"x","item":"Y","level":1,"yield":-1},"reason":"r","date":"d"}]}`,
		"added level -2":    `{"overrides":[{"add":{"id":"x/y","craft":"x","item":"Y","level":-2,"yield":1},"reason":"r","date":"d"}]}`,
	} {
		if _, err := Build(d, overrides(t, js)); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}

func TestBuildNullInputs(t *testing.T) {
	d := mustParse(t)
	iron := wikiCopy(t, d, "smithing/iron")
	v, err := Build(d, overrides(t, `{"overrides":[{"id":"smithing/iron","reason":"r","date":"d","wiki":`+iron+`,"set":{"inputs":null}}]}`))
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range v.Recipes {
		if r.ID == "smithing/iron" && r.Inputs == nil {
			t.Error("inputs set to null should become an empty list, not null")
		}
	}
}

func TestBuildProblems(t *testing.T) {
	d := mustParse(t)
	ov := overrides(t, `{"overrides":[
		{"id":"smithing/gone","remove":true,"reason":"r","date":"d","wiki":{"id":"smithing/gone"}},
		{"add":{"id":"smithing/iron","craft":"smithing","level":1,"item":"Iron","yield":1},"reason":"r","date":"d"}]}`)
	v, err := Build(d, ov)
	if err != nil {
		t.Fatal(err)
	}
	if len(v.Problems) != 2 {
		t.Errorf("want 2 problems (missing target, add clashes with wiki), got %v", v.Problems)
	}
	if r := viewByID(v)["smithing/iron"]; r.Override != nil {
		t.Errorf("clashing add was applied: %+v", r)
	}
}

func TestItems(t *testing.T) {
	v, err := Build(mustParse(t), &Overrides{})
	if err != nil {
		t.Fatal(err)
	}
	items := map[string]Item{}
	for _, it := range v.Items {
		items[it.Key] = it
	}
	steel := items["steel"]
	if steel.Raw || len(steel.Makes) != 1 || len(steel.UsedIn) != 1 || steel.UsedIn[0] != "smithing/hunting-sword-recipe-2" {
		t.Errorf("steel = %+v", steel)
	}
	if iron := items["iron"]; iron.Name != "Iron" || len(iron.UsedIn) != 1 {
		t.Errorf("iron = %+v", iron)
	}
	if coal := items["coal"]; !coal.Raw || len(coal.UsedIn) != 3 {
		t.Errorf("coal = %+v", coal)
	}
	if hs := items["hunting sword"]; len(hs.Makes) != 1 {
		t.Errorf("hunting sword = %+v", hs)
	}
}
