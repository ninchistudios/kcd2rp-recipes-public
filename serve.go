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

	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		return err
	}
	return serveOn(ln, *dataDir)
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
