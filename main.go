// Command kcd2rp-recipes is a local recipe browser, shopping-list and
// commission planner for the crafts of the KCD Roleplay server. Run it with
// no command (or double-click it) to fetch the recipes if needed, start the
// planner and open it in the browser. See README.md.
package main

import (
	"fmt"
	"os"
	"strings"
)

func main() {
	if len(os.Args) < 2 {
		// A double-click: keep the window open on an error so it can be read.
		if err := start(nil); err != nil {
			fmt.Fprintln(os.Stderr, "error:", err)
			waitForEnter()
			os.Exit(1)
		}
		return
	}
	var err error
	switch cmd, args := os.Args[1], os.Args[2:]; {
	case cmd == "-h" || cmd == "-help" || cmd == "--help" || cmd == "help":
		usage()
	case strings.HasPrefix(cmd, "-"):
		// Flags with no command, e.g. -addr 127.0.0.1:8770, are start's.
		err = start(os.Args[1:])
	case cmd == "start":
		err = start(args)
	case cmd == "update":
		err = update(args)
	case cmd == "check":
		err = check(args)
	case cmd == "serve":
		err = serve(args)
	default:
		usage()
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, `usage: kcd2rp-recipes [command] [flags]

commands:
  (none)   the same as start: what a double-click runs; flags given with no
           command are start's
  start    fetch the recipes if there are none yet, serve the planner and
           open it in the browser (-addr, -data, -open=false)
  update   fetch the latest recipes from the wiki, write data/recipes.json and
           report what changed
  check    report on data/recipes.json and data/overrides.json without fetching
  serve    serve the planner on http://127.0.0.1:8765/ (-addr to change)

-addr must be on this computer only, e.g. 127.0.0.1:8770.`)
	os.Exit(2)
}
