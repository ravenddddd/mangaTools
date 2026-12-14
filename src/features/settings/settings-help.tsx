/** Help popovers and the sample gallery card they open. */
import { t } from "@/i18n";
import { describe, findCanonical } from "@/core/languages";
import { requirePluginApi } from "@/core/plugin-api";
import { languageChip } from "@/features/fields/fields-ui";
import { MangaIcon } from "@/features/icons/icons";
import { useIntl } from "@/native/stash";

const PluginApi = requirePluginApi();

// biome-ignore lint/correctness/noUnusedVariables: used by the JSX below, via the classic transform
const React = PluginApi.React;

/** Which part of the example card a setting's help panel is about */
export type HelpExample = "badge" | "mark";

/**
 * The example a help panel holds: a gallery card, drawn with Stash's own markup
 * and class names so that Stash's stylesheet draws it.
 *
 * That is the whole point of it. A claim about where the badge goes has to be believed;
 * be believed; a card drawn with the plugin's own classes would be *the plugin's
 * idea of* where the badge goes, and would keep saying so after Stash moved it.
 * With `.gallery-card`, `.gallery-card-cover`, `.gallery-card-image`,
 * `.card-popovers` and the rest — every one of them a class Stash defines, and
 * `.gallery-card-image`'s height coming from the `zoom-N` class rather than from
 * anything here — the example is a card with the cover taken out.
 *
 * Three things are deliberately not Stash's:
 *
 *   the links  the cover and the title are links to a gallery on the list; here
 *              they are spans, because there is nowhere to go. Stash's rules for
 *              them are colour and text-decoration, and the title keeps both
 *              (`.card-section-title` sets its own colour).
 *   the image  there is no gallery behind this, so the cover is a div wearing
 *              `.gallery-card-image` and a caption instead of an img with a src.
 *   the badge and the mark  these are the plugin's own, and they are drawn by the
 *              code that draws them on a real card.
 *
 * The words — the caption, the title, the description — come from the message
 * catalogues, and the language on the badge is described by describe in the
 * reader's locale. Nothing here is a Chinese string in an English UI.
 *
 * `aria-hidden` because it is a picture: the setting's own description says in
 * words what this says by showing it, and the "?" that opens it is named from
 * the same catalogue entry.
 */
/**
 * The language-table code for a Stash UI locale, or "" when the table has none.
 *
 * The two are not the same vocabulary. Stash's locales name a region — `zh-CN`,
 * `en-US`, `ja-JP` — and the language table holds canonical *language* codes:
 * `zh-Hans`, `en`, `ja`. So asking the table about `zh-CN` on its own gets
 * nothing, which drew an English flag in a Simplified Chinese UI.
 *
 * Dropping subtags is the right tolerance *here* and the wrong one for a stored
 * value: languages.ts maps no aliases on purpose, so that a value this plugin did
 * not write shows up as unrecognised rather than being quietly rewritten. Nothing
 * is stored in this direction — this is the example looking for a language the
 * reader will recognise, and a reader on `zh-CN` is a reader of Simplified
 * Chinese.
 *
 * Which is what the last step is for: `zh` is neither a table code nor a script
 * in the standard, so the script comes from the region. Traditional for the three
 * places that write it, Simplified everywhere else — and `zh-Hant-HK` never
 * reaches it, having already matched `zh-Hant` on the way down.
 */
export function sampleLanguageCode(uiLocale: string): string {
  const parts = String(uiLocale || "").split(/[-_]/);

  for (let n = parts.length; n > 0; n--) {
    const canonical = findCanonical(parts.slice(0, n).join("-"));
    if (canonical) return canonical;
  }

  if ((parts[0] || "").toLowerCase() === "zh") {
    const region = (parts[1] || "").toUpperCase();
    return region === "TW" || region === "HK" || region === "MO"
      ? "zh-Hant"
      : "zh-Hans";
  }

  return "";
}

export function HelpExampleCard(props: { highlight: HelpExample }) {
  const intl = useIntl();
  const Solid = PluginApi.libraries.FontAwesomeSolid || {};
  const Icon = PluginApi.components.Icon;

  // The sample gallery is the reader's own language when the language table has
  // it — a flag and a name they recognise rather than a stranger's — and English
  // when it does not. `known` is the whole point of the check: an unknown value
  // describes itself as the raw code, so a UI in a language this plugin has no
  // entry for would draw its badge as `de-DE`, which is the chip for *bad data*.
  const locale = intl.locale;
  const code = sampleLanguageCode(locale);
  const sample =
    (code ? describe(code, locale) : null) ||
    describe("en", locale) ||
    undefined;

  // The badge and the mark are ringed, not spotlit: the card around them stays
  // readable, and "which of these two is it" is the question the panel answers.
  // No `position` in this: the badge is absolutely positioned in the cover's
  // corner, and saying otherwise would drop it into the flow.
  const lit = (which: HelpExample) =>
    props.highlight === which ? " manga-tools-help-lit" : "";

  // The counting buttons, with the box Stash wraps them in. `tabIndex={-1}`
  // because these are a picture of a row of buttons: they are inside an
  // `aria-hidden` box, and something focusable in there is a tab stop that leads
  // nowhere.
  const count = (cls: string, icon: unknown, n: number) => (
    <span className={cls}>
      <button type="button" tabIndex={-1} className="minimal btn btn-primary">
        {icon ? <Icon icon={icon} /> : null}
        <span>{n}</span>
      </button>
    </span>
  );

  return (
    <div className="manga-tools-help-card" aria-hidden="true">
      {/* The zoom class still gives the cover its height — that is Stash's own
          `zoom-1`, 240px — and the width is that same number, so the cover is
          square and the card is not stretched by a portrait one. The list's own
          zoom-1 card is wider than this (340) and therefore wider than it is
          tall; the example is deliberately the compact version of the same card,
          at the same cover height. */}
      <div
        className="gallery-card card grid-card zoom-1"
        style={{ width: 240 }}
      >
        <div className="thumbnail-section">
          <span className="gallery-card-header">
            <div className="gallery-card-cover">
              <div className="gallery-card-image manga-tools-help-cover">
                {t("mangaTools.settings.help.cover")}
              </div>
            </div>
          </span>
          {sample ? languageChip(sample, lit("badge").trim()) : null}
        </div>
        <div className="card-section">
          <h5 className="card-section-title flex-aligned">
            <div className="TruncatedText" style={{ WebkitLineClamp: 2 }}>
              {t("mangaTools.settings.help.card.title")}
            </div>
          </h5>
          {/* The date alone: a card whose gallery has no description draws
              exactly this, so leaving it out is not leaving anything out. */}
          <div className="gallery-card__details">
            <span className="gallery-card__date">
              {t("mangaTools.settings.help.card.date")}
            </span>
          </div>
        </div>
        <hr />
        <div role="group" className="card-popovers btn-group">
          {count("image-count", Solid.faImage || null, 32)}
          {count("tag-count", Solid.faTag || null, 11)}
          <span className={"manga-tools-popover-slot" + lit("mark")}>
            <button
              type="button"
              tabIndex={-1}
              className="minimal btn btn-primary manga-tools-mark"
            >
              <MangaIcon />
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * A "?" beside a setting's heading, holding an example of what the setting is
 * about.
 *
 * The panel is opened by CSS — hover, or focus for a keyboard and a finger — so
 * nothing here is stateful: the question mark is a real <button> so that it can
 * be tabbed to and tapped, and everything else is in the stylesheet. That is
 * also what makes it testable, since the unit tests' React stub has state
 * setters that do nothing.
 *
 * The wording is not gone, it is off the screen: it is the button's own name,
 * read out to anyone who cannot see the picture. The icon gets a wrapping
 * <button aria-label> rather than a title on the glyph, because Icon spreads what
 * it is given onto an <svg> and a title on an SVG is shown by some browsers and
 * not others. With no glyph to draw the "?" is written as text, so the panel is
 * never unreachable — the same reasoning as the wand button in MangaFieldBlock.
 */
export function HelpIcon(props: { text: string; example: HelpExample }) {
  const Solid = PluginApi.libraries.FontAwesomeSolid || {};
  const Icon = PluginApi.components.Icon;
  const icon = Solid.faQuestionCircle || null;

  return (
    <span className="manga-tools-help">
      <button
        type="button"
        className="manga-tools-help-button"
        aria-label={props.text}
      >
        {icon ? <Icon icon={icon} /> : "?"}
      </button>
      <span className="manga-tools-help-panel">
        <HelpExampleCard highlight={props.example} />
      </span>
    </span>
  );
}
