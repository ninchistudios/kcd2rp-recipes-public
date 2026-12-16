package main

import (
	"bufio"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/ninchistudios/kcd2rp-recipes-public/internal/recipes"
)

// start is what a double-click runs: fetch the recipes if there are none
// yet, serve the UI and open it in the browser.
func start(args []string) error {
	fl := flag.NewFlagSet("start", flag.ExitOnError)
	addr := fl.String("addr", defaultAddr, "listen address; keep it on localhost")
	dataDir := fl.String("data", defaultDataDir(), "data directory")
	open := fl.Bool("open", true, "open the browser")
	_ = fl.Parse(args)

	if err := checkLocal(*addr); err != nil {
		return err
	}
	url := "http://" + *addr + "/"
	fmt.Printf("Data folder: %s\n", *dataDir)

	_, err := os.Stat(filepath.Join(*dataDir, recipes.RecipesFile))
	if errors.Is(err, fs.ErrNotExist) {
		fmt.Println("No recipes yet: fetching them from the wiki...")
		if err := update([]string{"-data", *dataDir}); err != nil {
			return fmt.Errorf("fetching the recipes: %w", err)
		}
		fmt.Println()
	} else if err != nil {
		return err
	}

	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		if *open {
			openBrowser(url)
		}
		return fmt.Errorf("can't use %s (%v). Is the planner already running? If so, use the window that's open, or open %s", *addr, err, url)
	}
	fmt.Printf("\nThe planner is running. Open %s in your browser.\nKeep this window open while you use it; close it to stop the planner.\n\n", url)
	if *open {
		openBrowser(url)
	}
	return serveOn(ln, *dataDir)
}

// defaultDataDir is the "data" folder beside the program, so a double-click
// finds it whatever folder it starts in. Under "go run" the program is built
// in a throwaway folder, so there it's "data" in the current folder.
func defaultDataDir() string {
	exe, err := os.Executable()
	if err != nil {
		return "data"
	}
	if exe, err = filepath.EvalSymlinks(exe); err != nil {
		return "data"
	}
	dir := filepath.Dir(exe)
	if isGoRunDir(dir) {
		return "data"
	}
	return filepath.Join(dir, "data")
}

// isGoRunDir reports whether dir is where "go run" puts the program it
// builds: <temp>/go-build<digits>/b001/exe.
func isGoRunDir(dir string) bool {
	return filepath.Base(dir) == "exe" &&
		strings.HasPrefix(filepath.Base(filepath.Dir(filepath.Dir(dir))), "go-build")
}

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		fmt.Printf("Couldn't open the browser (%v): open %s yourself.\n", err, url)
	}
}

// waitForEnter keeps a double-clicked window open so its last message can
// be read.
func waitForEnter() {
	fmt.Print("\nPress Enter to close this window.")
	_, _ = bufio.NewReader(os.Stdin).ReadString('\n')
}
