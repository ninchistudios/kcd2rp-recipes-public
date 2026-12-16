package web

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNotes(t *testing.T) {
	h, dir := newTestServer(t)
	if rec := do(t, h, "GET", "/api/notes", ""); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"notes":{}`) {
		t.Fatalf("empty: %d %s", rec.Code, rec.Body)
	}
	for _, body := range []string{
		`{"target":"recipe:smithing/iron","text":"bench says 13 s"}`,
		`{"target":"item:steel","text":" sold at 12 gr. in Kuttenberg "}`,
	} {
		if rec := do(t, h, "POST", "/api/notes", body); rec.Code != 200 {
			t.Fatalf("%s: %d %s", body, rec.Code, rec.Body)
		}
	}
	for _, bad := range []string{`{"target":"recipe:nope","text":"x"}`, `{"target":"steel","text":"x"}`, `{"target":"item:nope","text":"x"}`} {
		if rec := do(t, h, "POST", "/api/notes", bad); rec.Code != 404 {
			t.Errorf("%s: %d", bad, rec.Code)
		}
	}
	// Empty text clears the note.
	if rec := do(t, h, "POST", "/api/notes", `{"target":"recipe:smithing/iron","text":""}`); rec.Code != 200 {
		t.Fatalf("clear: %d", rec.Code)
	}
	b, _ := os.ReadFile(filepath.Join(dir, NotesFile))
	var n Notes
	if err := json.Unmarshal(b, &n); err != nil {
		t.Fatal(err)
	}
	if len(n.Notes) != 1 || n.Notes["item:steel"].Text != "sold at 12 gr. in Kuttenberg" || n.Notes["item:steel"].Date == "" {
		t.Errorf("notes file: %s", b)
	}
}

func TestXP(t *testing.T) {
	h, dir := newTestServer(t)
	if rec := do(t, h, "POST", "/api/xp", `{"recipe":"smithing/iron","xp":15.519,"atLevel":3,"source":"board"}`); rec.Code != 200 {
		t.Fatalf("record: %d %s", rec.Code, rec.Body)
	}
	if rec := do(t, h, "POST", "/api/xp", `{"recipe":"brewing/wine","xp":9,"atLevel":3}`); rec.Code != 200 {
		t.Fatalf("record: %d %s", rec.Code, rec.Body)
	}
	for _, bad := range []string{
		`{"recipe":"smithing/iron","xp":5,"atLevel":0}`,
		`{"recipe":"smithing/iron","xp":5,"atLevel":3,"source":"guess"}`,
		`{"recipe":"smithing/iron","xp":-1,"atLevel":3}`,
	} {
		if rec := do(t, h, "POST", "/api/xp", bad); rec.Code != 400 {
			t.Errorf("%s: %d", bad, rec.Code)
		}
	}
	if rec := do(t, h, "POST", "/api/xp", `{"recipe":"smithing/nope","xp":5,"atLevel":3}`); rec.Code != 404 {
		t.Errorf("unknown recipe: %d", rec.Code)
	}
	if rec := do(t, h, "POST", "/api/xp", `{"recipe":"brewing/wine","xp":0}`); rec.Code != 200 {
		t.Errorf("clear: %d", rec.Code)
	}
	b, _ := os.ReadFile(filepath.Join(dir, XPFile))
	var x XPLog
	if err := json.Unmarshal(b, &x); err != nil {
		t.Fatal(err)
	}
	o := x.XP["smithing/iron"]
	if len(x.XP) != 1 || o.XP != 15.52 || o.AtLevel != 3 || o.Source != "board" {
		t.Errorf("xp file: %s", b)
	}
	if rec := do(t, h, "GET", "/api/xp", ""); !strings.Contains(rec.Body.String(), "smithing/iron") {
		t.Errorf("list: %s", rec.Body)
	}
}
