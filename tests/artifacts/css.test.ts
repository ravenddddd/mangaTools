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

/** Every `[pattern, message]` the tools stylesheet has to satisfy */
const TOOLS_RULES: [RegExp, string][] = [
  [
    /\.setting-section\s+\.setting\.manga-tools-settings\s*>\s*div:last-child[^{]*\{[^}]*text-align:\s*left/,
    "the settings block must reset Stash's text-align: right",
  ],
  [
    /\.setting-section\s+\.setting\s*\{[^}]*border-bottom:\s*1px solid #000/,
    "every row is its own row: Stash's line under it and no indent in front of it",
  ],
  [
    /\.popover\.manga-tools-help-panel\s*\{[^}]*background:\s*transparent/,
    "the portalled help panel hides Bootstrap's popover shell behind the example card",
  ],
  [
    /\.popover\.manga-tools-help-panel\s*\{[^}]*font-family:\s*inherit/,
    "the card inside should inherit the page's theme font, not Bootstrap's popover font",
  ],
  [
    /\.popover\.manga-tools-help-panel\s*\{[^}]*max-width:\s*none/,
    "Bootstrap's 276px popover cap would clip the example card",
  ],
  [
    /\.manga-tools-help-panel\s*>\s*\.arrow\s*\{[^}]*display:\s*none/,
    "the example card carries its own frame, so the popover arrow is hidden",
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
    /\.manga-tools-help-card\s+\.grid-card\s*\{[^}]*pointer-events:\s*none/,
    "the example card is a picture: its links must not react to the pointer",
  ],
  [
    /\.mk-settings-page\s+\.setting\.manga-tools-setting\s*>\s*div:first-child\s*\{[^}]*min-width:\s*50%/,
    "a setting label keeps at least half the row, like discoverLite's rows",
  ],
  [
    /\.manga-tools-setting-controls\s*\{[^}]*display:\s*inline-flex/,
    "a switch and its fold slot share one control cell",
  ],
  [
    /\.mk-settings-page\s+\.setting\.manga-tools-setting\s*\{[^}]*--manga-tools-fold-slot:\s*2rem[^}]*--manga-tools-control-gap:\s*6px/,
    "the fold slot and control gap are defined once for switches and other rows",
  ],
  [
    /\.manga-tools-setting-fold-slot\s*\{[^}]*width:\s*var\(--manga-tools-fold-slot\)/,
    "every switch reserves the fold slot so the switches line up",
  ],
  [
    /@media \(min-width: 721px\)\s*\{[\s\S]*\.mk-settings-page\s+\.setting\.manga-tools-setting\s*>\s*div:last-child:not\(\.manga-tools-setting-controls\)\s*\{[^}]*padding-right:\s*calc\(\s*var\(--manga-tools-fold-slot\)\s*\+\s*var\(--manga-tools-control-gap\)\s*\)/,
    "wide rows without a switch reserve the same fold slot as the switches",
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
  [
    /@media \(hover: none\), \(pointer: coarse\)\s*\{[\s\S]*?\.manga-tools-badge\s*\{[^}]*right:\s*5rem/,
    "the language badge steps left of Stash's always-visible preview button on touch screens",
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
    /:where\(\.manga-tools-slot-icon\)\s*\{[^}]*height:\s*1em[^}]*width:\s*1em/,
    "the five icons share a 1em svg, so a glyph and an uploaded SVG come out the same size without blocking host sizing",
  ],
  [
    /svg\.manga-tools-slot-icon\s*\{[^}]*margin:\s*0/,
    "the slot svg zeroes Stash's unscoped .fa-icon margin of its own",
  ],
  [
    /\.manga-tools-slot-icon\.is-mask\s*\{[^}]*background-color:\s*currentColor[^}]*mask:\s*var\(--manga-tools-icon\)/,
    "an uploaded SVG masks the file's shape onto its own svg and takes the colour from the text around it",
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
    /@media \(pointer: coarse\)\s*\{[\s\S]*\.Lightbox\.manga-reader-takeover\s+\.Lightbox-footer\s*\{[^}]*height:\s*auto/,
    "a phone's footer grows with its lines instead of clipping a long title",
  ],
  [
    /@media \(pointer: coarse\)\s*\{[\s\S]*\.Lightbox\.manga-reader-takeover\s+\.Lightbox-footer-center\s+\.image-gallery-link\s*\{[^}]*text-overflow:\s*ellipsis/,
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
    /@media \(pointer: coarse\)\s*\{[\s\S]*\.Lightbox-header-left-spacer,\s*\.manga-reader-chrome\s+\.Lightbox-header-right\s*\{[^}]*flex:\s*0 0 auto/,
    "both header side groups shrink to their controls so the title centres in the gap between them",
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
    /\.manga-reader-chrome\s+\.manga-reader-settings\s+\.popover-body,\s*\.manga-reader-chrome\s+\.manga-reader-settings\s+\.manga-reader-group\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column[^}]*gap:\s*0\.75rem/,
    "the settings body and groups share one flex gap stack",
  ],
  [
    /\.manga-reader-field\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column[^}]*gap:\s*0\.25rem/,
    "a slider sits in its field with a tighter gap under the label row",
  ],
  [
    /\.manga-reader-spread\.is-ltr \.manga-reader-screen\s*\{[^}]*flex-direction:\s*row\b/,
    "left-to-right reading keeps the screen layer's DOM order",
  ],
  [
    /\.manga-reader-progress\.is-rtl\s+\.manga-reader-progress-read\s*\{[^}]*right:\s*0/,
    "the right-to-left fill grows from the right edge",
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
    /\.Lightbox\.manga-reader-takeover \.Lightbox-footer-left\s*\{[^}]*padding-left:\s*0/,
    "the hidden left column drops its padding so the footer's thirds stay equal",
  ],
  [
    /\.Lightbox\.manga-reader-takeover \.Lightbox-footer-center\s*\{[^}]*padding-left:\s*0[^}]*padding-right:\s*0/,
    "the centre column's own padding does not shift its name off centre",
  ],
  [
    /\.Lightbox\.manga-reader-takeover\.manga-reader-arrows-hidden\s+\.Lightbox-navbutton\s*\{[^}]*display:\s*none/,
    "the page arrows are hidden when the reader turns them off",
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
    /\.manga-reader-chrome\s+\.manga-reader-help-button\s+\.fa-icon\s*\{[^}]*width:\s*1em/,
    "the note's glyph needs a size of its own, or a lightbox's header-icon rule sizes it",
  ],
  [
    /\.manga-reader-chrome\s+\.manga-reader-help-button\s+\.fa-icon\s*\{[^}]*height:\s*1em/,
    "…in both dimensions",
  ],
  [
    /\.manga-reader-settings\s+\.custom-range\s*\{[^}]*margin:\s*0/,
    "the slider input carries no margin of its own: the field gap spaces it",
  ],
  [
    /\.manga-reader-settings\s+\.custom-range::-webkit-slider-thumb\s*\{[^}]*background:\s*#2f3b47/,
    "the slider's thumb takes the dark fill of the segmented control, or Stash's " +
      "own popover colour makes it disappear",
  ],
  [
    /\.manga-reader-settings\s+\.custom-range::-moz-range-thumb\s*\{[^}]*background:\s*#2f3b47/,
    "…and Firefox's thumb gets the same fill",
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
    /\.manga-reader-progress-thumb\s*\{[^}]*pointer-events:\s*none/,
    "the handle takes no pointers: it lies over the chapter ticks, and a tick " +
      "beneath it must stay clickable",
  ],
  [
    /\.manga-reader-takeover \.Lightbox-display[^{]*\{[^}]*overflow:\s*hidden/,
    "the pages are clipped to the display: zoomed, they paint over the header whose " +
      "buttons are the only way back out",
  ],
  [
    /\.Lightbox\.manga-reader-takeover:not\(:has\(\.manga-reader-spread\)\)[\s\S]*?\.LoadingIndicator[\s\S]*?visibility:\s*hidden/,
    "native chrome stays hidden until the reader has inserted its container",
  ],
  [
    /\.Lightbox\.manga-reader-takeover:not\(:has\(\.manga-reader-spread\)\)\s*>\s*\.LoadingIndicator/,
    "only Stash's direct-child LoadingIndicator is hidden; the reader's own indicator inside .manga-reader-loading must stay visible",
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

  it("draws no fold chevron", () => {
    // The settings page is flat now: the sections separate subjects, and a
    // second layer of hide-and-seek was in the way.
    expect(/\.manga-tools-fold\b/.test(styles())).toBe(false);
  });

  it("rules every row below it, including the card's last", () => {
    const css = withoutComments(styles());
    expect(
      /\.setting-section\s+\.setting\s*\{[^}]*border-bottom:\s*1px solid #000/.test(
        css
      )
    ).toBe(true);
    expect(
      /manga-tools-setting-head/.test(css),
      "the old top-line block scheme is gone"
    ).toBe(false);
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

  it("leaves the settings notes to Stash's sub-heading and Bootstrap text", () => {
    expect(
      /\.manga-tools-settings-note\b/.test(styles()),
      "the note is a muted native description line, not a custom callout"
    ).toBe(false);
  });

  it("lays out the chip row as a flex box", () => {
    const row =
      /\.manga-tools-chip-row\s*\{([^}]*)\}/.exec(styles())?.[1] ?? "";
    expect(/display:\s*flex/.test(row)).toBe(true);
    expect(
      /align-self:\s*center/.test(row),
      "a wrapped label centers the chip row without stretching it"
    ).toBe(true);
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

  it("scales the native example card without overriding its theme styles", () => {
    const example = withoutComments(
      /\.manga-tools-help-card\s*\{([^}]*)\}/.exec(styles())?.[1] ?? ""
    );
    expect(example, "the example needs a clipping wrapper").toBeTruthy();
    expect(
      /overflow:\s*hidden/.test(example),
      "the wrapper clips the spotlight"
    ).toBe(true);
    expect(/zoom:\s*0\.8/.test(example)).toBe(true);
    expect(
      /transform:\s*scale\(/.test(example),
      "a transform leaves the box it is drawn in at full size"
    ).toBe(false);
    expect(
      /background|border|font-size|font-weight|line-height/.test(example),
      "the wrapper must let the themed native card carry its own colours and type"
    ).toBe(false);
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

  it("sizes the column layer from its widest row so centring keeps both sides scrollable", () => {
    const scroll = withoutComments(
      /\.manga-reader-spread\.is-scroll\s*\{([^}]*)\}/.exec(styles())?.[1] ?? ""
    );
    const column = withoutComments(
      /\.manga-reader-column\s*\{([^}]*)\}/.exec(styles())?.[1] ?? ""
    );
    expect(scroll).toMatch(/align-items:\s*flex-start/);
    expect(column).toMatch(/align-items:\s*center/);
    expect(column).toMatch(/width:\s*100%/);
    expect(column).toMatch(/min-width:\s*100%/);
  });

  it("lays the bar out as a row rather than over the pages", () => {
    expect(
      /\.manga-reader-progress\s*\{[^}]*position:\s*absolute/.test(styles())
    ).toBe(false);
  });

  it("lets the column bar reach both edges while its track stays inset", () => {
    const rule =
      /\.manga-reader-progress\.is-vertical\s*\{([^}]*)\}/.exec(
        withoutComments(styles())
      )?.[1] ?? "";
    expect(rule).toMatch(/top:\s*0/);
    expect(rule).toMatch(/bottom:\s*0/);
    expect(
      rule,
      "the padding keeps the visible track 18px from each edge"
    ).toMatch(/padding:\s*18px 0/);
  });

  it("leaves the progress bar in its own row behind an overlapping footer", () => {
    const sheet = withoutComments(styles());
    const rules = [...sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(
      ([, selector]) =>
        /manga-reader-footer-(?:overlay|hidden)/.test(selector) &&
        /\.manga-reader-progress/.test(selector)
    );
    expect(rules.length).toBe(1);
    expect(rules[0][2], "only the bottom safe area moves the row").toMatch(
      /margin-bottom:\s*env\(safe-area-inset-bottom/
    );
    expect(
      rules[0][2],
      "footer modes neither move nor disable the bar: its row stays reserved, " +
        "and the overlapping footer paints over it"
    ).not.toMatch(/position|transform|pointer-events|z-index/);
  });

  it("keeps an overlapping footer's content above the reserved progress row", () => {
    const sheet = withoutComments(styles());
    const rules = [...sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(
      ([, selector]) =>
        /manga-reader-footer-overlay\s+\.Lightbox-footer/.test(selector)
    );
    const pageModes = rules.filter(
      ([, selector]) => !selector.includes("manga-reader-position-scrolling")
    );
    expect(pageModes.length).toBe(2);
    for (const [, , body] of pageModes) {
      expect(body).toMatch(
        /padding-bottom:\s*calc\(\s*var\(--manga-reader-progress-height/
      );
      expect(body).toMatch(/env\(safe-area-inset-bottom/);
    }
    const column = rules.filter(([, selector]) =>
      selector.includes("manga-reader-position-scrolling")
    );
    expect(column.length, "the column's bar is on the side, not a row").toBe(2);
    for (const [, , body] of column) {
      expect(body).toMatch(/padding-bottom:\s*env\(safe-area-inset-bottom/);
      expect(body).not.toMatch(/--manga-reader-progress-height/);
    }
  });

  it("hides Stash's footer only when the reader asks for it", () => {
    // The image's own name and the way back to its gallery are down there, so
    // nothing hides the footer except the explicit completely-hidden mode.
    const sheet = withoutComments(styles());
    const hiders = [...sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .filter(
        ([, selector, body]) =>
          /display:\s*none/.test(body) &&
          selector
            .split(",")
            .some((part) => /\.Lightbox-footer\s*$/.test(part.trim()))
      )
      .map(([, selector]) => selector);
    expect(hiders.length).toBe(1);
    expect(hiders[0]).toMatch(/manga-reader-footer-hidden/);
  });

  it("keeps the reader's header above Stash's chevrons", () => {
    const header =
      /\.Lightbox\.manga-reader-takeover \.Lightbox-header\s*\{([^}]*)\}/.exec(
        withoutComments(styles())
      )?.[1] ?? "";
    const z = Number(/z-index:\s*(\d+)/.exec(header)?.[1] ?? 0);
    expect(
      z,
      "the chevrons are 1045: below them, the settings panel loses the click " +
        "where it overlaps the right arrow"
    ).toBeGreaterThan(1045);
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
