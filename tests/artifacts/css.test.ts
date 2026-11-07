/**
 * What the two stylesheets have to say.
 *
 * Ported from the CSS blocks of `tests/sections/04-artifacts.js`. A stylesheet is
 * where several features live entirely — the performers field is hidden by a
 * sibling rule, the help panels open on hover, the reader owns its gestures — and
 * none of that is visible to a DOM test: jsdom builds the boxes and lays nothing
 * out. So these read the shipped CSS, and each assertion names the failure it
 * stands for.
 *
 * `pnpm test` builds before this runs, which is why the files are read from
 * `dist/`.
 */
import { describe, expect, it } from "vitest";
import { allCss } from "../support/stylesheets";

// One stylesheet per surface now, and the manifest's list is the order. The
// checks below are about the package as loaded, so they read it whole: a rule
// is somewhere in it, and where is the split's business, not theirs.
const styles = () => allCss();

/** Comments stripped, for the checks that must not read prose */
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * The body of the rule whose selector starts a line with `selector`.
 *
 * Searching the whole file for a class name is not the same thing: the comments
 * name these classes too, and the first match then belongs to whichever rule
 * happened to follow the prose.
 */
function ruleBodyOf(text: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const at = text.search(new RegExp("^" + escaped + "(,|[ \\t]+[{]|$)", "m"));
  if (at < 0) return "";
  return /\{([^}]*)\}/.exec(text.slice(at))?.[1] ?? "";
}

/** Every `[pattern, message]` the tools stylesheet has to satisfy */
const TOOLS_RULES: [RegExp, string][] = [
  [
    /\.setting-section\s+\.setting\.manga-tools-settings\s*>\s*div:last-child[^{]*\{[^}]*text-align:\s*left/,
    "the settings block must reset Stash's text-align: right",
  ],
  [
    /\.setting-section\s+\.setting-group\s+\.setting\.manga-tools-setting\s*\{[^}]*flex-wrap:\s*nowrap/,
    "a settings row must keep its switch beside its text: Stash's flex-wrap: wrap " +
      "puts it on a line of its own, and the DOM stub cannot see it",
  ],
  [
    /\.manga-tools-settings-heading h3\s*\{[^}]*font-size:\s*1rem/,
    "a heading that is not a switch should be the size of one that is",
  ],
  [
    /\.manga-tools-settings-heading\s*\{[^}]*padding:\s*10px 0;/,
    "a heading that is not a switch should have a row's padding above and below it",
  ],
  [
    /\.manga-tools-settings-heading h3\s*\{[^}]*margin-bottom:\s*0/,
    "…and no margin of its own, which would add to that space",
  ],
  [
    /\.manga-tools-settings-heading\s*\{[^}]*margin-left:\s*2\.5rem/,
    "a group heading has to stand where the rows under it stand",
  ],
  [
    /\.manga-tools-help:hover\s+\.manga-tools-help-panel[^{]*\{[^}]*display:\s*block/,
    "the help panel should open on hover",
  ],
  [
    /\.manga-tools-help-button:focus-visible\s*\+\s*\.manga-tools-help-panel/,
    "a keyboard should reach the panel too, through :focus-visible rather than " +
      ":focus-within — a click focuses the button and the panel is not meant to stay",
  ],
  [
    /\.manga-tools-help-panel\s*\{[^}]*display:\s*none/,
    "the help panel should start hidden, or every ? on the page shows its card at once",
  ],
  [
    /\.manga-tools-help-lit\s*\{[^}]*outline:\s*2px/,
    "the ring should be drawn with an outline, outside the box and away from the element",
  ],
  [
    /\.manga-tools-help-card\s+\.manga-tools-help-lit[^{}]*\{[^}]*box-shadow:\s*0 0 0 \d+px rgba\(/,
    "the part a help panel is about should be spotlit, not just ringed",
  ],
  [
    /\.manga-tools-help-card\s+\.manga-tools-badge\.manga-tools-help-lit[^{}]*\{[^}]*box-shadow:\s*0 0 0 \d+px rgba\(/,
    "…and the badge needs one more class name than the chip's own shadow, or the dim " +
      "is missing whenever the badge is drawn as a name",
  ],
  [
    /\.manga-tools-help-card\s+\.gallery-card\.card\s*\{[^}]*overflow:\s*visible/,
    "the card inside the frame must stop clipping, or the ring around the mark — at " +
      "the card's bottom edge — is cut off",
  ],
  [
    /\.manga-tools-fold\.is-folded\s*>\s*\.fa-icon\s*\{[^}]*transform:\s*rotate\(-90deg\)/,
    "the triangle should point at what a click does: down while open, right while shut",
  ],
  [
    /\.setting-section\s+\.setting\.manga-tools-setting,\s*[\s\S]*?\.setting-section\s+\.setting\.manga-tools-settings\s*\{[^}]*border-bottom:\s*none/,
    "the no-line reset must carry `.setting-section`, or it loses to Stash's three-class rule",
  ],
  [
    /\.setting-section\s+\.setting-group\.manga-tools-settings-group\s*\{[^}]*border-bottom:\s*none/,
    "the plugin's own groups must not draw Stash's full-width group line",
  ],
  [
    /\.collapsible-section\s*>\s*\.setting\.manga-tools-setting-head:first-child\s*\{[^}]*border-top:\s*none/,
    "the page's first block follows the plugin's header row, so it has no line above it",
  ],
  [
    /\.manga-tools-settings-note\s+\.fa-icon\s*\{[^}]*margin:\s*0/,
    "the flex gap spaces the note's icon, so Stash's unscoped `.fa-icon` margin has to go",
  ],
  [
    /\.manga-tools-field-host\.hide-performers\s*~\s*\.form-group\[data-field="performer_ids"\]\s*\{[^}]*display:\s*none/,
    "a manga gallery's edit page should hide the performers field by taking it off the page",
  ],
  [
    /\.manga-tools-chip-row\s+\.manga-tools-select\s*\{[^}]*min-width:\s*0/,
    "the select in the chip row must be allowed below its 14rem floor, or the button " +
      "is pushed out of the column",
  ],
  [
    /\.manga-tools-chip-row\s+\.manga-tools-chip\s*\{[^}]*align-self:\s*stretch/,
    "the suggestion button takes the field's height by stretching",
  ],
  [
    /\.manga-tools-chip-row\s+\.manga-tools-chip\s*\{[^}]*display:\s*inline-flex/,
    "…and lays its content out as a flex box, so the flag centres in a taller button",
  ],
  [
    /\.manga-tools-chip\s+\.fa-icon\s*\{[^}]*margin:\s*0/,
    "the wand zeroes Stash's unscoped .fa-icon margin",
  ],
  [
    /\.manga-tools-chip\s+\.fa-icon\s*\{[^}]*font-size:\s*0\.9rem/,
    "…and is sized to the flag's height, so flipping the setting does not resize the button",
  ],
  [
    /\.manga-tools-group-option\s*\{[^}]*justify-content:\s*space-between/,
    "the group menu's row puts the name and the hint at opposite ends",
  ],
  [/\.manga-tools-hint\s*\{[^}]*opacity/, "the hint flag is drawn faint"],
  [
    /\.manga-tools-hint-text\s*\{[^}]*font-size:\s*0\.75rem/,
    "the hint's name is drawn smaller than the group name beside it",
  ],
  [
    /\.manga-tools-hint-text\s*\{[^}]*overflow:\s*hidden[^}]*text-overflow:\s*ellipsis[^}]*white-space:\s*nowrap/,
    "the hint gives way when the row runs out of room, clipped rather than wrapped",
  ],
  [
    /\.manga-tools-slot-icon\s*\{[^}]*height:\s*1em[^}]*width:\s*1em/,
    "the five icons share a 1em box, so a glyph and an uploaded SVG come out the same size",
  ],
  [
    /\.manga-tools-slot-icon\.is-mask\s*\{[^}]*background-color:\s*currentColor[^}]*mask:\s*var\(--manga-tools-icon\)/,
    "an uploaded SVG masks the file's shape and takes the colour from the text around it",
  ],
  [
    /\.manga-tools-original\s+\.manga-tools-raw-icon[^{]*\{[^}]*width:\s*1\.15em/,
    "the steak is the button's whole content, so it is sized for one",
  ],
  [
    /\.manga-tools-group-select\s+\.react-select__control--is-disabled\s+\.react-select__placeholder\s*\{[^}]*color:\s*inherit/,
    "the statement that a gallery is raw reads in the form's own foreground colour",
  ],
  [
    /\.manga-tools-group-select\s+\.react-select__control--is-disabled\s+\.react-select__placeholder\s*\{[^}]*opacity:\s*1/,
    "…and is not dimmed with the rest of the disabled control",
  ],
];

/** Every `[pattern, message]` the reader stylesheet has to satisfy */
const READER_RULES: [RegExp, string][] = [
  [
    /\.manga-reader-spread\s*\{[^}]*touch-action:\s*none/,
    "the picture area must own its gestures in the screen modes",
  ],
  [
    /\.manga-reader-spread\.is-scroll\s*\{[^}]*touch-action:\s*pan-y/,
    "…and the column must keep the browser's own vertical scrolling",
  ],
  [
    /\.manga-reader-progress-track\s*\{[^}]*touch-action:\s*none/,
    "the bar is dragged with a finger, so a touch on it is the bar's",
  ],
  [
    /@media \(pointer: coarse\)\s*\{[\s\S]*min-height:\s*44px/,
    "coarse pointers get a thumb-sized box on every control",
  ],
  [
    /@media \(pointer: coarse\)\s*\{[\s\S]*max-width:\s*calc\(100vw - 24px\)/,
    "…and an options panel that fits a phone's width",
  ],
  [
    /@media \(pointer: coarse\)\s*\{[\s\S]*env\(safe-area-inset-bottom\)/,
    "…and the home indicator's inset under the footer",
  ],
  [
    /@media \(pointer: coarse\)\s*\{[\s\S]*\.Lightbox-footer\s*\{[^}]*height:\s*auto/,
    "a phone's footer grows with its lines instead of clipping a long title",
  ],
  [
    /@media \(pointer: coarse\)\s*\{[\s\S]*\.image-gallery-link\s*\{[^}]*text-overflow:\s*ellipsis/,
    "…with the gallery title on one line and an ellipsis",
  ],
  [
    /@media \(pointer: coarse\)\s*\{[\s\S]*\.Lightbox-nav\s*\{[^}]*display:\s*none/,
    "…and no thumbnail strip under the pages",
  ],
  [
    /@media \(pointer: coarse\)\s*\{[\s\S]*\.Lightbox-header-options\s*\{[^}]*margin-left:\s*0/,
    "the header's right group stops reserving a desktop's margin",
  ],
  [
    /@media \(pointer: coarse\)\s*\{[\s\S]*\.manga-reader-chapter\s*\{[^}]*text-overflow:\s*ellipsis/,
    "…and the chapter's name is one line with an ellipsis",
  ],
  [
    /@media \(pointer: coarse\)\s*\{[\s\S]*\.manga-reader-menu-item\s*\{[^}]*min-height:\s*44px/,
    "…and a chapter row is a finger's height",
  ],
  [
    /\.Lightbox\.manga-reader-takeover\s*\{[^}]*-webkit-user-select:\s*none/,
    "nothing in the reader may be selectable — a scrubbing finger crosses the pages",
  ],
  [
    /\.manga-reader-page img\s*\{[^}]*-webkit-user-drag:\s*none/,
    "…and no image may be dragged as a file",
  ],
  [
    /\.Lightbox\.manga-reader-takeover\s+\.Lightbox-footer-center\s+\.delete-button\s*\{[^}]*display:\s*none/,
    "the takeover hides Stash's lightbox delete button: it deletes the image its stale " +
      "carousel index names, not the page on screen",
  ],
  [
    /\.manga-reader-options-anchor\s*\{[^}]*position:\s*relative/,
    "the options box must be the popover's own box, or it opens below the bottom of the page",
  ],
  [
    /\.manga-reader-chrome \.popover\.show\s*\{[^}]*top:\s*100%/,
    "and should place that popover under the gear that opened it",
  ],
  [
    /\.manga-reader-bulk-acts\s*\{[^}]*position:\s*relative/,
    "the page preview is anchored to the cell its button is in",
  ],
  [
    /\.manga-reader-chapter-page\s*\{[^}]*position:\s*relative/,
    "the single-chapter form anchors its own preview",
  ],
  [
    /\.manga-reader-chapter-page\s+\.form-control\s*\{[^}]*display:\s*inline-block/,
    "…and lays the number and its button on one line",
  ],
  [
    /\.manga-reader-bulk-valid\s+\.fa-icon\s*\{[^}]*margin:\s*0/,
    "the validity mark zeroes Stash's icon margin, or the tick sits off centre",
  ],
  [
    /\.manga-reader-bulk-page\s+\.form-control::-webkit-inner-spin-button\s*\{[^}]*appearance:\s*none/,
    "…and takes the spin buttons off the page number",
  ],
  [
    /\.manga-reader-chrome \.popover\.show\s*\{[^}]*left:\s*auto\s*;[^}]*right:\s*0\s*;[^}]*\}/,
    "the popover hangs from the gear's right edge, with the left edge released: " +
      "Bootstrap's own `left: 0` wins over a `right` set beside it",
  ],
  [
    /\.manga-reader-chrome \.popover\.show,\s*\.manga-reader-chrome \.dropdown-menu\.show\s*\{[^}]*z-index:\s*1050/,
    "both menus sit above the chevrons that overlap them: at 1045 they take the clicks",
  ],
  [
    /\.manga-reader-group:last-child\s*\{[^}]*margin-bottom:\s*0/,
    "the last group should not carry the gap that separates groups",
  ],
  [
    /\.manga-reader-group-label\s*\{[^}]*display:\s*block/,
    "a group's heading is a block: a span is inline, and an inline box has no vertical margin",
  ],
  [
    /\.manga-reader-row:not\(:last-child\)\s*\{[^}]*margin-bottom:\s*(?!0)/,
    "one row is separated from the next, which is a rule of its own",
  ],
  [
    /\.manga-reader-chrome\s+\.manga-reader-segment:focus:not\(:focus-visible\)[^{]*\{[^}]*box-shadow:\s*none/,
    "a click leaves no focus ring on the segments, and a Tab still draws one",
  ],
  [
    /\.manga-reader-chrome\s+\.manga-reader-menu-item:focus:not\(:focus-visible\)[^{]*\{[^}]*box-shadow:\s*none/,
    "…nor on a menu item",
  ],
  [
    /custom-control-input:focus:not\(:focus-visible\)[\s\S]{0,120}box-shadow:\s*none/,
    "…including the switches, whose ring is a shadow on the label's own track",
  ],
  [
    /\.manga-reader-spread\s*\{[^}]*position:\s*absolute/,
    "the spread is laid over the display: in the flow it squeezes Stash's own arrows",
  ],
  [
    /\.manga-reader-takeover \.Lightbox-footer-left\s*>\s*\*[^{]*\{[^}]*display:\s*none/,
    "the footer's rating and O counter are hidden, and not the column holding them",
  ],
  [
    /\.manga-reader-progress\s*\{[^}]*flex-shrink:\s*0/,
    "the bar is a row of the lightbox rather than an overlay on the pages",
  ],
  [
    /\.manga-reader-progress-track\s*\{[^}]*max-width:\s*100%/,
    "and the track is capped by the row it is in",
  ],
  [
    /\.manga-reader-row\.manga-reader-row-slider\s*\{[^}]*margin-bottom:\s*0\.25rem/,
    "the slider's row is spaced as a label rather than as a row",
  ],
  [
    /\.manga-reader-settings\s+\.manga-reader-select\s*\{[^}]*width:\s*7\.25rem/,
    "a dropdown in the panel needs a width of its own, or it takes the whole row",
  ],
  [
    /\.manga-reader-chrome\s+\.manga-reader-menu-settings\s*\{[^}]*width:\s*20rem/,
    "the settings panel has a width of its own: Stash lifts the popover's cap",
  ],
  [
    /\.manga-reader-chrome\s+\.manga-reader-menu-settings\s*\{[^}]*overflow-y:\s*auto/,
    "the settings panel scrolls: it is the one that grows with what it holds",
  ],
  [
    /\.manga-reader-help\s+\.manga-reader-help-button\s+\.fa-icon\s*\{[^}]*width:\s*1em/,
    "the note's glyph needs a size of its own, or a lightbox's header-icon rule sizes it",
  ],
  [
    /\.manga-reader-help\s+\.manga-reader-help-button\s+\.fa-icon\s*\{[^}]*height:\s*1em/,
    "…in both dimensions",
  ],
  [
    /\.manga-reader-help:hover\s+\.manga-reader-help-panel[^{]*\{[^}]*display:\s*block/,
    "the note opens when the pointer reaches it",
  ],
  [
    /\.manga-reader-help-button:focus-visible\s*\+\s*\.manga-reader-help-panel/,
    "…and for a keyboard, where the ring is the only thing saying where they are",
  ],
  [
    /\.manga-reader-heading-line\s*\{[^}]*margin-bottom/,
    "the heading row holds the space under it",
  ],
  [
    /\.manga-reader-heading-line\s*>\s*\.manga-reader-group-label\s*\{[^}]*margin-bottom:\s*0/,
    "…and the label gives up the one it had",
  ],
  [
    /\.manga-reader-settings\s+\.manga-reader-row-slider\s*\+\s*\.custom-range\s*\{[^}]*margin-top:\s*0/,
    "the slider's own margin does not come on top of that: the seam must not be the sum of two",
  ],
  [
    /\.manga-reader-progress-node::before\s*\{[^}]*height:\s*4px/,
    "a chapter's tick is drawn within the height of the line",
  ],
  [
    /\.manga-reader-progress-node\s*\{[^}]*bottom:\s*0/,
    "…and given the whole height of the track to be aimed at",
  ],
  [
    /\.manga-reader-takeover \.Lightbox-display[^{]*\{[^}]*overflow:\s*hidden/,
    "the pages are clipped to the display: zoomed, they paint over the header whose " +
      "buttons are the only way back out",
  ],
];

describe("the managing half's stylesheet", () => {
  for (const [pattern, message] of TOOLS_RULES) {
    it(message, () => {
      expect(pattern.test(styles()), String(pattern)).toBe(true);
    });
  }
});

describe("the reader's stylesheet", () => {
  for (const [pattern, message] of READER_RULES) {
    it(message, () => {
      expect(pattern.test(styles()), String(pattern)).toBe(true);
    });
  }
});

describe("rules that must not be written", () => {
  it("draws no line down a settings group's left edge", () => {
    // The indent says the same thing without making the page read as a table.
    expect(
      /border/.test(ruleBodyOf(styles(), ".manga-tools-settings-group"))
    ).toBe(false);
  });

  it("stops a help panel from staying open", () => {
    expect(
      /:focus-within/.test(styles()),
      "a click focuses the button, and the panel is not meant to stay"
    ).toBe(false);
  });

  it("never sets `position` on the spotlight's ring", () => {
    // The badge it goes around is absolutely positioned in the cover's corner;
    // a `position` here would pull it into the flow.
    const ring =
      /\.manga-tools-help-lit\s*\{([^}]*)\}/.exec(styles())?.[1] ?? "";
    expect(/position/.test(ring)).toBe(false);
  });

  it("indents a settings group with padding, never a margin", () => {
    const group = ruleBodyOf(styles(), ".manga-tools-settings-group");
    expect(/padding-left:\s*\d/.test(group), "the indent itself").toBe(true);
    expect(
      /margin-left/.test(group),
      "a margin moves the box right without narrowing it, so every switch inside " +
        "steps outwards from the ones above"
    ).toBe(false);
  });

  it("puts the settings body one level in, like a group's rows", () => {
    expect(
      /padding-left:\s*1\.25rem/.test(
        ruleBodyOf(styles(), ".manga-tools-settings-body")
      )
    ).toBe(true);
  });

  it("centres the chevron on its heading's line", () => {
    const fold = /\.manga-tools-fold\s*\{([^}]*)\}/.exec(styles())?.[1] ?? "";
    expect(fold, "the chevron needs a rule of its own").toBeTruthy();
    expect(
      /position:\s*absolute/.test(fold) && /left:\s*-\d/.test(fold),
      "drawn in the gutter, outside its heading"
    ).toBe(true);
    expect(
      /top:\s*50%/.test(fold) && /transform:\s*translateY\(-50%\)/.test(fold),
      "measured from the line, so its size and the box's padding stop mattering"
    ).toBe(true);
    expect(
      /\.manga-tools-heading-line\s*\{[^}]*position:\s*relative/.test(styles()),
      "the line it is measured from has to be positioned"
    ).toBe(true);
  });

  it("does not position the heading's h3 for the chevron", () => {
    // The chevron is the h3's sibling, so an h3 can never be its reference.
    expect(
      /\.manga-tools-settings-heading\s*>\s*h3\s*\{[^}]*position:\s*relative/.test(
        styles()
      )
    ).toBe(false);
  });

  it("draws the line above each block, in both of its shapes", () => {
    const rule =
      /\.setting-section\s+\.setting\.manga-tools-setting-head,[\s\S]*?\}/.exec(
        styles()
      )?.[0] || "";
    expect(
      /\.setting\.manga-tools-setting-head/.test(rule),
      "a switch's row"
    ).toBe(true);
    expect(
      /\.manga-tools-settings-heading/.test(rule),
      "…and a heading that is not a switch"
    ).toBe(true);
    expect(
      /border-top:\s*1px solid #000/.test(rule),
      "the line is above the block, not under the one before it"
    ).toBe(true);
  });

  it("keeps none of the old bottom-line rules", () => {
    for (const gone of [
      /\.manga-tools-settings-group\s*>\s*\.setting:last-child/,
      /\.manga-tools-settings-body\s*>\s*\.setting:last-child/,
      /\.collapsible-section\s*>\s*\.setting\.manga-tools-setting:last-child/,
    ]) {
      expect(gone.test(styles()), String(gone)).toBe(false);
    }
  });

  it("makes the note a centred flex row that hugs its words", () => {
    const note =
      /\.manga-tools-settings-note\s*\{([^}]*)\}/.exec(styles())?.[1] ?? "";
    expect(
      /display:\s*flex/.test(note) &&
        /align-items:\s*center/.test(note) &&
        /gap:/.test(note),
      "an icon on a text baseline sits low and reads as 'something is off'"
    ).toBe(true);
    expect(
      /width:\s*fit-content/.test(note) && /max-width:\s*100%/.test(note),
      "hugging its words without being able to leave the column"
    ).toBe(true);
  });

  it("lays out the chip row as a flex box", () => {
    const row =
      /\.manga-tools-chip-row\s*\{([^}]*)\}/.exec(styles())?.[1] ?? "";
    expect(/display:\s*flex/.test(row)).toBe(true);
  });

  it("leaves the shared option row unspread", () => {
    // The language and censorship dropdowns draw this row; a `space-between` here
    // would push their icon and label to opposite ends.
    expect(
      /space-between/.test(
        /\.manga-tools-option\s*\{([^}]*)\}/.exec(styles())?.[1] ?? ""
      )
    ).toBe(false);
  });

  it("keeps the ordinary placeholder muted", () => {
    expect(
      /^\.react-select__placeholder/m.test(styles()) ||
        /\.manga-tools-select\s+\.react-select__placeholder/.test(styles()),
      "the rule must name the disabled state, not just the field"
    ).toBe(false);
  });

  it("draws the example at 80% by zooming rather than scaling", () => {
    const example = withoutComments(
      /\.manga-tools-help-card\s*\{([^}]*)\}/.exec(styles())?.[1] ?? ""
    );
    expect(example, "the example needs a frame of its own").toBeTruthy();
    expect(
      /overflow:\s*hidden/.test(example),
      "the frame clips the spotlight"
    ).toBe(true);
    expect(/zoom:\s*0\.8/.test(example)).toBe(true);
    expect(
      /transform:\s*scale\(/.test(example),
      "a transform leaves the box it is drawn in at full size"
    ).toBe(false);
    expect(
      /font-weight:\s*normal/.test(example) &&
        /line-height:\s*1\.5/.test(example) &&
        /font-size:\s*1rem/.test(example),
      "the example must not inherit the heading it sits in"
    ).toBe(true);
  });

  it("puts the mark's spotlight above the badge's z-index", () => {
    const slot =
      /\.manga-tools-popover-slot\.manga-tools-help-lit\s*\{([^}]*)\}/.exec(
        styles()
      )?.[1] ?? "";
    expect(
      slot,
      "the mark's slot needs its own rule for the spotlight"
    ).toBeTruthy();
    expect(/position:\s*relative/.test(slot)).toBe(true);
    expect(
      Number(/z-index:\s*(\d+)/.exec(slot)?.[1] ?? 0),
      "or the mark's spotlight leaves the badge standing out while everything else dims"
    ).toBeGreaterThan(9);
  });
});

describe("the reader's rules that must not be written", () => {
  it("does not centre the settings popover with a transform", () => {
    const popover =
      /\.manga-reader-chrome \.popover\.show\s*\{([^}]*)\}/.exec(
        styles()
      )?.[1] ?? "";
    expect(
      popover.indexOf("transform"),
      "anchoring it and shifting it back put it off the edge of the screen"
    ).toBe(-1);
  });

  it("centres a column row safely, with plain centring as the fallback", () => {
    const column = withoutComments(
      /\.manga-reader-spread\.is-scroll\s*\{([^}]*)\}/.exec(styles())?.[1] ?? ""
    );
    expect(
      /align-items:\s*center;\s*align-items:\s*safe center/.test(column),
      "plain centring alone puts the left edge of a zoomed page outside the box's " +
        "scroll range"
    ).toBe(true);
  });

  it("lays the bar out as a row rather than over the pages", () => {
    expect(
      /\.manga-reader-progress\s*\{[^}]*position:\s*absolute/.test(styles())
    ).toBe(false);
  });

  it("does not hide Stash's footer", () => {
    // The image's own name and the way back to its gallery are down there.
    expect(/\.Lightbox-footer\s*[,{][^}]*display:\s*none/.test(styles())).toBe(
      false
    );
  });

  it("leaves the sleeping bar able to be woken by the pointer", () => {
    const idle =
      /\.manga-reader-progress\.is-idle\s*\{([^}]*)\}/.exec(styles())?.[1] ??
      "";
    expect(idle, "the bar needs a rule for its most common state").toBeTruthy();
    expect(
      /opacity:\s*0/.test(idle) && !/pointer-events/.test(idle),
      "asleep is out of sight only: a bar that takes no pointers cannot be woken by " +
        "the pointer that has reached it"
    ).toBe(true);
  });

  it("draws both ?s the same way", () => {
    const glyph = (sheet: string, name: string) =>
      new RegExp("\\." + name + "\\s*\\{([^}]*)\\}").exec(sheet)?.[1] ?? "";
    const toolsGlyph = glyph(styles(), "manga-tools-help-button");
    const readerGlyph = glyph(styles(), "manga-reader-help-button");

    for (const property of ["color", "cursor", "font-size", "line-height"]) {
      const value = (body: string) =>
        new RegExp(property + ":\\s*([^;]+);").exec(body)?.[1];
      expect(
        value(readerGlyph),
        `the panel's "?" should be the settings page's in ${property}`
      ).toBe(value(toolsGlyph));
    }
  });
});
