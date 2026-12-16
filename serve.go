package main

import (
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"time"

	"github.com/ninchistudios/kcd2rp-recipes-public/internal/recipes"
	"github.com/ninchistudios/kcd2rp-recipes-public/internal/web"
)

const defaultAddr = "127.0.0.1:8765"

func serve(args []string) error {
	fl := flag.NewFlagSet("serve", flag.ExitOnError)
	addr := fl.String("addr", defaultAddr, "listen address; keep it on localhost")
	dataDir := fl.String("data", defaultDataDir(), "data directory")
	_ = fl.Parse(args)

	ln, err := listenLocal(*addr)
	if err != nil {
		return err
	}
	return serveOn(ln, *dataDir)
}

// listenLocal listens on addr, which must be on this computer only: the
// planner has no login, so it must never be reachable from the network.
func listenLocal(addr string) (net.Listener, error) {
	if err := checkLocal(addr); err != nil {
		return nil, err
	}
	return net.Listen("tcp", addr)
}

// checkLocal accepts only loopback addresses, such as 127.0.0.1:8765.
func checkLocal(addr string) error {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return fmt.Errorf("address %q: %w", addr, err)
	}
	if ip := net.ParseIP(host); host != "localhost" && (ip == nil || !ip.IsLoopback()) {
		return fmt.Errorf("address %q isn't on this computer only: use 127.0.0.1:<port>", addr)
	}
	return nil
}

// serveOn serves the UI on ln until the program is stopped.
func serveOn(ln net.Listener, dataDir string) error {
	// Fail now, not on the first page load, if the data or overrides are broken.
	v, err := recipes.LoadView(dataDir)
	if err != nil {
		return err
	}
	for _, p := range v.Problems {
		log.Printf("override problem: %s", p)
	}

	srv := &http.Server{
		Handler:           web.New(dataDir),
		ReadHeaderTimeout: 10 * time.Second,
	}
	fmt.Printf("kcd2rp-recipes: %d recipes (updated %s) at http://%s/\n", len(v.Recipes), v.Fetched, ln.Addr())
	return srv.Serve(ln)
}
