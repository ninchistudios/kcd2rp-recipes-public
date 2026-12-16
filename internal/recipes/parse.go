package recipes

import (
	"fmt"
	"html"
	"regexp"
	"strconv"
	"strings"
)

// The wiki's /recipes/ page is generated from the server's code, so its
// markup is regular. The parser is strict: anything it doesn't recognise is an
// error, so a change to the page shows up at the next update instead of as
// quietly wrong data.
var (
	reSection = regexp.MustCompile(`<h3 id='([a-z]+)'>([^<]+?)\s*<small>at (.+?) - (\d+) pieces</small></h3>`)
	// Any heading with an id: each must be a craft heading reSection reads,
	// or a craft whose heading changed would be merged into the one before.
	// Scripts are left out: the page's own JavaScript writes headings too.
	reAnyH3ID = regexp.MustCompile(`<h3\s[^>]*\bid\s*=`)
	reScript  = regexp.MustCompile(`(?is)<script\b.*?</script>`)
	reParts   = regexp.MustCompile(`(?s)<p>Its parts: (.*?)</p>`)
	rePart    = regexp.MustCompile(`<b>([^<]+)</b>\s*(?:×(\d+))?\s*from level (\d+) \(([^()]*)\)`)
	reTable   = regexp.MustCompile(`(?s)<table>(.*?)</table>`)
	reSummary = regexp.MustCompile(`<summary>Level (\d+) - \d+ pieces</summary>`)
	reTh      = regexp.MustCompile(`(?s)<th>(.*?)</th>`)
	reTbody   = regexp.MustCompile(`(?s)<tbody>(.*?)</tbody>`)
	reRow     = regexp.MustCompile(`(?s)<tr>(.*?)</tr>`)
	reTd      = regexp.MustCompile(`(?s)<td>(.*?)</td>`)
	reMakes   = regexp.MustCompile(`(?s)^<b>(.*?)</b>\s*(?:×(\d+))?\s*(?:<small>(\d+) variants</small>)?$`)
	reTag     = regexp.MustCompile(`<[^>]+>`)
	reQtyItem = regexp.MustCompile(`^(\d+) (.+)$`)
	reFee     = regexp.MustCompile(`^(\d+) gr\.$`)
	reSecs    = regexp.MustCompile(`^(\d+) s$`)
	reWorth   = regexp.MustCompile(`^~(\d+) gr\.$`)
)

// Parse reads the HTML of the wiki's /recipes/ page.
func Parse(page string) (*Data, error) {
	d := &Data{}
	secs := reSection.FindAllStringSubmatchIndex(page, -1)
	if len(secs) == 0 {
		return nil, fmt.Errorf("no craft sections found")
	}
	if n := len(reAnyH3ID.FindAllStringIndex(reScript.ReplaceAllString(page, ""), -1)); n != len(secs) {
		return nil, fmt.Errorf("found %d headings with an id but could read only %d as crafts: a craft heading has changed", n, len(secs))
	}
	ids := map[string]int{}
	for i, s := range secs {
		end := len(page)
		if i+1 < len(secs) {
			end = secs[i+1][0]
		}
		c := Craft{
			Anchor:  page[s[2]:s[3]],
			Name:    text(page[s[4]:s[5]]),
			Station: text(page[s[6]:s[7]]),
		}
		c.ID = Slug(c.Name)
		c.Pieces, _ = strconv.Atoi(page[s[8]:s[9]])
		d.Crafts = append(d.Crafts, c)

		body := page[s[1]:end]
		rs, err := parseSection(c.ID, body)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", c.Name, err)
		}
		// Every piece the heading counts must have been read: a table or row
		// the parser skipped would otherwise be lost without a word.
		pieces := 0
		for _, r := range rs {
			if !r.Part {
				pieces++
			}
		}
		if pieces != c.Pieces {
			return nil, fmt.Errorf("%s: read %d pieces but the heading says %d: the page's markup has changed", c.Name, pieces, c.Pieces)
		}
		for _, r := range rs {
			// Two rows with one name in one craft would collide; keep both.
			ids[r.ID]++
			if n := ids[r.ID]; n > 1 {
				r.ID = fmt.Sprintf("%s-%d", r.ID, n)
			}
			d.Recipes = append(d.Recipes, r)
		}
	}
	return d, nil
}

func parseSection(craft, body string) ([]Recipe, error) {
	var out []Recipe

	if m := reParts.FindStringSubmatch(body); m != nil {
		entries := rePart.FindAllStringSubmatch(m[1], -1)
		// Every "; "-separated entry must have parsed.
		if want := strings.Count(m[1], "; ") + 1; len(entries) != want {
			return nil, fmt.Errorf("parts line: parsed %d of %d entries: %q", len(entries), want, text(m[1]))
		}
		for _, e := range entries {
			item := text(e[1])
			r := Recipe{Craft: craft, Name: item, Item: item, Yield: 1, Part: true}
			if e[2] != "" {
				r.Yield, _ = strconv.Atoi(e[2])
			}
			r.Level, _ = strconv.Atoi(e[3])
			var err error
			if r.Inputs, r.Fee, err = parseNeeds(text(e[4])); err != nil {
				return nil, fmt.Errorf("part %s: %w", item, err)
			}
			slug := Slug(item) + "-from"
			for _, in := range r.Inputs {
				slug += "-" + Slug(in.Item)
			}
			r.ID = craft + "/" + slug
			out = append(out, r)
		}
	} else if strings.Contains(body, "Its parts:") {
		return nil, fmt.Errorf("a parts line the parser can't read")
	}

	for _, t := range reTable.FindAllStringSubmatchIndex(body, -1) {
		// The level is the last <summary> before the table, unless the table
		// has its own Level column (brewing).
		level := 0
		if sm := reSummary.FindAllStringSubmatch(body[:t[0]], -1); sm != nil {
			level, _ = strconv.Atoi(sm[len(sm)-1][1])
		}
		rs, err := parseTable(craft, level, body[t[2]:t[3]])
		if err != nil {
			return nil, err
		}
		out = append(out, rs...)
	}
	return out, nil
}

func parseTable(craft string, level int, table string) ([]Recipe, error) {
	var cols []string
	for _, th := range reTh.FindAllStringSubmatch(table, -1) {
		cols = append(cols, text(th[1]))
	}
	idx := map[string]int{}
	for i, c := range cols {
		idx[c] = i
	}
	nameCol, ok := idx["Makes"]
	if !ok {
		if nameCol, ok = idx["Piece"]; !ok {
			return nil, fmt.Errorf("table has no Makes or Piece column: %v", cols)
		}
	}
	for _, need := range []string{"Needs", "Time"} {
		if _, ok := idx[need]; !ok {
			return nil, fmt.Errorf("table has no %s column: %v", need, cols)
		}
	}
	if _, ok := idx["Level"]; !ok && level == 0 {
		return nil, fmt.Errorf("table with columns %v has no level", cols)
	}

	tb := reTbody.FindStringSubmatch(table)
	if tb == nil {
		return nil, fmt.Errorf("table has no body")
	}
	var out []Recipe
	for _, row := range reRow.FindAllStringSubmatch(tb[1], -1) {
		var cells []string
		for _, td := range reTd.FindAllStringSubmatch(row[1], -1) {
			cells = append(cells, strings.TrimSpace(td[1]))
		}
		if len(cells) != len(cols) {
			return nil, fmt.Errorf("row has %d cells, header %d: %q", len(cells), len(cols), text(row[1]))
		}
		r, err := parseRow(craft, level, idx, nameCol, cells)
		if err != nil {
			return nil, fmt.Errorf("row %q: %w", text(row[1]), err)
		}
		out = append(out, r)
	}
	return out, nil
}

func parseRow(craft string, level int, idx map[string]int, nameCol int, cells []string) (Recipe, error) {
	r := Recipe{Craft: craft, Level: level, Yield: 1}

	m := reMakes.FindStringSubmatch(cells[nameCol])
	if m == nil {
		return r, fmt.Errorf("unrecognised name cell %q", cells[nameCol])
	}
	r.Name = text(m[1])
	r.Item = ItemOf(r.Name)
	r.ID = craft + "/" + Slug(r.Name)
	if m[2] != "" {
		r.Yield, _ = strconv.Atoi(m[2])
	}
	if m[3] != "" {
		r.Variants, _ = strconv.Atoi(m[3])
	}

	if i, ok := idx["Level"]; ok {
		n, err := strconv.Atoi(text(cells[i]))
		if err != nil {
			return r, fmt.Errorf("level %q", cells[i])
		}
		r.Level = n
	}

	var err error
	if r.Inputs, r.Fee, err = parseNeeds(text(cells[idx["Needs"]])); err != nil {
		return r, err
	}

	tm := reSecs.FindStringSubmatch(text(cells[idx["Time"]]))
	if tm == nil {
		return r, fmt.Errorf("time %q", cells[idx["Time"]])
	}
	r.Time, _ = strconv.Atoi(tm[1])

	if i, ok := idx["Worth"]; ok {
		wm := reWorth.FindStringSubmatch(text(cells[i]))
		if wm == nil {
			return r, fmt.Errorf("worth %q", cells[i])
		}
		w, _ := strconv.Atoi(wm[1])
		r.Worth = &w
	}
	if i, ok := idx["Kind"]; ok {
		r.Kind = text(cells[i])
	}
	if i, ok := idx["Size"]; ok {
		r.Size = text(cells[i])
	}
	return r, nil
}

// parseNeeds reads "2 steel, 1 Scrap metal + 2 gr.", "1 coal" or "2 gr.".
func parseNeeds(s string) ([]Input, int, error) {
	inputs := []Input{}
	fee := 0
	goods := s
	if i := strings.LastIndex(s, " + "); i >= 0 {
		goods = s[:i]
		m := reFee.FindStringSubmatch(s[i+3:])
		if m == nil {
			return nil, 0, fmt.Errorf("fee %q", s[i+3:])
		}
		fee, _ = strconv.Atoi(m[1])
	} else if m := reFee.FindStringSubmatch(s); m != nil {
		fee, _ = strconv.Atoi(m[1])
		goods = ""
	}
	if goods == "" {
		return inputs, fee, nil
	}
	for _, part := range strings.Split(goods, ", ") {
		m := reQtyItem.FindStringSubmatch(strings.TrimSpace(part))
		if m == nil {
			return nil, 0, fmt.Errorf("input %q in %q", part, s)
		}
		q, _ := strconv.Atoi(m[1])
		inputs = append(inputs, Input{Item: m[2], Qty: q})
	}
	return inputs, fee, nil
}

// text strips tags, decodes entities and collapses whitespace.
func text(s string) string {
	s = html.UnescapeString(reTag.ReplaceAllString(s, " "))
	s = strings.ReplaceAll(s, " ", " ")
	return strings.Join(strings.Fields(s), " ")
}
