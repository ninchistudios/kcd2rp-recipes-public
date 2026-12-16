// Command kcd2rp-recipes is a local recipe browser, shopping-list and
// commission planner for the crafts of the KCD Roleplay server. Run it with
// no command (or double-click it) to fetch the recipes if needed, start the
// planner and open it in the browser. See README.md.
package main

import (
	"fmt"
	"os"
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
	switch os.Args[1] {
	case "start":
		err = start(os.Args[2:])
	case "update":
		err = update(os.Args[2:])
	case "check":
		err = check(os.Args[2:])
	case "serve":
		err = serve(os.Args[2:])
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
  (none)   the same as start: what a double-click runs
  start    fetch the recipes if there are none yet, serve the planner and
           open it in the browser (-addr, -data, -open=false)
  update   fetch the latest recipes from the wiki, write data/recipes.json and
           report what changed
  check    report on data/recipes.json and data/overrides.json without fetching
  serve    serve the planner on http://127.0.0.1:8765/ (-addr to change)`)
	os.Exit(2)
}
