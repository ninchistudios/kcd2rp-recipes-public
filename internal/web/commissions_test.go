package web

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCommissions(t *testing.T) {
	h, dir := newTestServer(t)
	if rec := do(t, h, "GET", "/api/commissions", ""); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"entries":[]`) {
		t.Fatalf("empty: %d %s", rec.Code, rec.Body)
	}
	for _, body := range []string{
		`{"id":"a","recipe":"smithing/iron","qty":12,"pay":500,"boardXP":90,"bonus":0.2,"atLevel":3}`,
		`{"id":"b","recipe":"brewing/wine","qty":6,"pay":200.555,"atLevel":2}`,
		// The same card again: replaces its entry.
		`{"id":"a","recipe":"smithing/iron","qty":12,"pay":510,"boardXP":91,"bonus":0.22,"atLevel":3}`,
	} {
		if rec := do(t, h, "POST", "/api/commissions", body); rec.Code != 200 {
			t.Fatalf("%s: %d %s", body, rec.Code, rec.Body)
		}
	}
	for _, bad := range []string{
		`{"recipe":"smithing/iron","qty":12,"pay":5,"atLevel":3}`,
		`{"id":"c","recipe":"smithing/iron","qty":0,"pay":5,"atLevel":3}`,
		`{"id":"c","recipe":"smithing/iron","qty":12,"pay":5,"atLevel":0}`,
		`{"id":"c","recipe":"smithing/iron","qty":12,"pay":-5,"atLevel":3}`,
		`{"id":"c","recipe":"smithing/iron","qty":12,"pay":5,"bonus":2,"atLevel":3}`,
	} {
		if rec := do(t, h, "POST", "/api/commissions", bad); rec.Code != 400 {
			t.Errorf("%s: %d", bad, rec.Code)
		}
	}
	if rec := do(t, h, "POST", "/api/commissions", `{"id":"c","recipe":"smithing/nope","qty":12,"pay":5,"atLevel":3}`); rec.Code != 404 {
		t.Errorf("unknown recipe: %d", rec.Code)
	}
	// Neither pay nor XP: the entry goes.
	if rec := do(t, h, "POST", "/api/commissions", `{"id":"b"}`); rec.Code != 200 {
		t.Errorf("remove: %d %s", rec.Code, rec.Body)
	}
	b, _ := os.ReadFile(filepath.Join(dir, CommissionsFile))
	var c CommissionLog
	if err := json.Unmarshal(b, &c); err != nil {
		t.Fatal(err)
	}
	if len(c.Entries) != 1 {
		t.Fatalf("entries: %s", b)
	}
	e := c.Entries[0]
	if e.ID != "a" || e.Pay != 510 || e.BoardXP != 91 || e.Bonus != 0.22 || e.AtLevel != 3 || e.Date == "" {
		t.Errorf("entry: %+v", e)
	}
}
