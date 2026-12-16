package web

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTrips(t *testing.T) {
	h, dir := newTestServer(t)
	if rec := do(t, h, "GET", "/api/trips", ""); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"trips":[]`) {
		t.Fatalf("empty: %d %s", rec.Code, rec.Body)
	}
	for _, body := range []string{
		`{"id":"a","trade":"woodcutter","status":"running","started":1000,"runningSince":1000,"counts":{"logs":3}}`,
		`{"id":"b","trade":"miner","status":"paused","started":2000,"seconds":60,"counts":{"iron ore":0}}`,
		`{"id":"s","trade":"woodcutter","site":"charcoal","status":"paused","started":3000,"counts":{"logs":2}}`,
		// The same trip again: replaced in place.
		`{"id":"a","trade":"woodcutter","status":"done","started":1000,"ended":9000,"seconds":3600.4,"counts":{"logs":40,"coal":1}}`,
	} {
		if rec := do(t, h, "POST", "/api/trips", body); rec.Code != 200 {
			t.Fatalf("%s: %d %s", body, rec.Code, rec.Body)
		}
	}
	for _, bad := range []string{
		`{"trade":"woodcutter","status":"paused","started":1}`,
		`{"id":"c","trade":"thief","status":"paused","started":1}`,
		`{"id":"c","trade":"miner","status":"running","started":1}`,
		`{"id":"c","trade":"miner","status":"done","started":1}`,
		`{"id":"c","trade":"miner","status":"paused","started":1,"runningSince":5}`,
		`{"id":"c","trade":"miner","status":"lost","started":1}`,
		`{"id":"c","trade":"miner","status":"paused","started":1,"seconds":-1}`,
		`{"id":"c","trade":"miner","status":"paused","started":1,"counts":{"logs":-2}}`,
		`{"id":"c","trade":"miner","status":"paused","started":1,"counts":{"unobtainium":2}}`,
		`{"id":"c","trade":"miner","site":"charcoal","status":"paused","started":1}`,
		`{"id":"c","trade":"woodcutter","site":"quarry","status":"paused","started":1}`,
	} {
		if rec := do(t, h, "POST", "/api/trips", bad); rec.Code != 400 {
			t.Errorf("%s: %d", bad, rec.Code)
		}
	}
	for _, id := range []string{"b", "s"} {
		if rec := do(t, h, "POST", "/api/trips", `{"id":"`+id+`","remove":true}`); rec.Code != 200 {
			t.Errorf("remove %s: %d %s", id, rec.Code, rec.Body)
		}
	}
	b, _ := os.ReadFile(filepath.Join(dir, TripsFile))
	var l TripLog
	if err := json.Unmarshal(b, &l); err != nil {
		t.Fatal(err)
	}
	if len(l.Trips) != 1 {
		t.Fatalf("trips: %s", b)
	}
	x := l.Trips[0]
	if x.ID != "a" || x.Status != "done" || x.Seconds != 3600 || x.Counts["logs"] != 40 || x.Counts["coal"] != 1 || x.Remove {
		t.Errorf("trip: %+v", x)
	}
}
