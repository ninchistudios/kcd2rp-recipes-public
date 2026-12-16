package recipes

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
)

// File names inside the data directory.
const (
	RecipesFile   = "recipes.json"
	OverridesFile = "overrides.json"
	FlagsFile     = "flags.json"
)

// LoadData reads data/recipes.json.
func LoadData(path string) (*Data, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var d Data
	if err := json.Unmarshal(b, &d); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	return &d, nil
}

// LoadOverrides reads data/overrides.json. A missing file means no overrides;
// an unknown field is an error.
func LoadOverrides(path string) (*Overrides, error) {
	ov := &Overrides{}
	b, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return ov, nil
	}
	if err != nil {
		return nil, err
	}
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(ov); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	return ov, nil
}

// LoadView reads the recipes and overrides in dir and builds the view.
func LoadView(dir string) (*View, error) {
	d, err := LoadData(filepath.Join(dir, RecipesFile))
	if err != nil {
		return nil, err
	}
	ov, err := LoadOverrides(filepath.Join(dir, OverridesFile))
	if err != nil {
		return nil, err
	}
	return Build(d, ov)
}

// WriteJSON writes v as indented JSON, replacing path in one step.
func WriteJSON(path string, v any) error {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
