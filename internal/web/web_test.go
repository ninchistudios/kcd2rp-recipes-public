package web

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/ninchistudios/kcd2rp-recipes-public/internal/recipes"
)

// newTestServer parses the recipes package's fixture into a temp data dir.
func newTestServer(t *testing.T) (http.Handler, string) {
	t.Helper()
	b, err := os.ReadFile("../recipes/testdata/mini.html")
	if err != nil {
		t.Fatal(err)
	}
	d, err := recipes.Parse(string(b))
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err := recipes.WriteJSON(filepath.Join(dir, recipes.RecipesFile), d); err != nil {
		t.Fatal(err)
	}
	return New(dir), dir
}

func do(t *testing.T, h http.Handler, method, target, body string) *httptest.ResponseRecorder {
	t.Helper()
	var req *http.Request
	if body != "" {
		req = httptest.NewRequest(method, target, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
	} else {
		req = httptest.NewRequest(method, target, nil)
	}
	req.Host = "127.0.0.1:8765"
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestData(t *testing.T) {
	h, _ := newTestServer(t)
	rec := do(t, h, "GET", "/api/data", "")
	if rec.Code != 200 {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	var v recipes.View
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		t.Fatal(err)
	}
	if len(v.Recipes) != 11 || len(v.Items) == 0 {
		t.Errorf("got %d recipes, %d items", len(v.Recipes), len(v.Items))
	}
}

func TestIndexAndAssets(t *testing.T) {
	h, _ := newTestServer(t)
	if rec := do(t, h, "GET", "/", ""); rec.Code != 200 || !strings.Contains(rec.Body.String(), "<html") {
		t.Errorf("index: %d", rec.Code)
	}
	if rec := do(t, h, "GET", "/nope", ""); rec.Code != 404 {
		t.Errorf("unknown path: %d", rec.Code)
	}
}

func TestFlags(t *testing.T) {
	h, dir := newTestServer(t)

	if rec := do(t, h, "GET", "/api/flags", ""); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"flags":[]`) {
		t.Fatalf("empty list: %d %s", rec.Code, rec.Body)
	}
	if rec := do(t, h, "POST", "/api/flags", `{"recipe":"smithing/iron","note":"game wants 2 coal"}`); rec.Code != 200 {
		t.Fatalf("flag: %d %s", rec.Code, rec.Body)
	}
	// Flagging again updates the note instead of adding a second flag.
	if rec := do(t, h, "POST", "/api/flags", `{"recipe":"smithing/iron","note":" 3 coal actually "}`); rec.Code != 200 {
		t.Fatalf("reflag: %d %s", rec.Code, rec.Body)
	}

	b, err := os.ReadFile(filepath.Join(dir, recipes.FlagsFile))
	if err != nil {
		t.Fatal(err)
	}
	var f Flags
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	if len(f.Flags) != 1 || f.Flags[0].Note != "3 coal actually" || f.Flags[0].Seen == nil || f.Flags[0].Seen.Yield != 3 || f.Flags[0].Date == "" {
		t.Errorf("flags file: %s", b)
	}

	if rec := do(t, h, "POST", "/api/flags", `{"recipe":"smithing/nothing"}`); rec.Code != 404 {
		t.Errorf("unknown recipe: %d", rec.Code)
	}
	if rec := do(t, h, "DELETE", "/api/flags?recipe=smithing/iron", ""); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"flags":[]`) {
		t.Errorf("delete: %d %s", rec.Code, rec.Body)
	}
	if rec := do(t, h, "DELETE", "/api/flags?recipe=smithing/iron", ""); rec.Code != 404 {
		t.Errorf("delete again: %d", rec.Code)
	}
}

func TestRefusals(t *testing.T) {
	h, _ := newTestServer(t)

	// A form post from another site can't set a JSON content type.
	req := httptest.NewRequest("POST", "/api/flags", strings.NewReader(`{"recipe":"smithing/iron"}`))
	req.Host = "127.0.0.1:8765"
	req.Header.Set("Content-Type", "text/plain")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnsupportedMediaType {
		t.Errorf("non-JSON post: %d", rec.Code)
	}

	// DNS rebinding: a request for another host name is refused.
	req = httptest.NewRequest("GET", "/api/data", nil)
	req.Host = "evil.example:8765"
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Errorf("foreign host: %d", rec.Code)
	}
}

func TestIsLocalHost(t *testing.T) {
	for host, want := range map[string]bool{
		"localhost": true, "127.0.0.1": true, "::1": true,
		"127.0.0.2": false, "0.0.0.0": false, "": false, "192.168.1.5": false, "evil.example": false,
	} {
		if got := IsLocalHost(host); got != want {
			t.Errorf("IsLocalHost(%q) = %v, want %v", host, got, want)
		}
	}
}
