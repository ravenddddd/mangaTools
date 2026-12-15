/** Help popovers and the sample gallery card they open. */
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { describe, findCanonical } from "@/core/languages";
import { requirePluginApi } from "@/core/plugin-api";
import { languageChip } from "@/features/fields/fields-ui";
import { MangaIcon } from "@/features/icons/icons";
import { useIntl } from "@/native/stash";

const PluginApi = requirePluginApi();

/** Which part of the example card a setting's help panel is about */
export type HelpExample = "badge" | "mark";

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

/**
 * The example a help panel holds: a gallery card drawn with Stash's own markup
 * and class names (`.gallery-card`, `.gallery-card-cover`, `.gallery-card-image`,
 * `.card-popovers`, …) so Stash's stylesheet draws it. That is the point: a claim
 * about where the badge goes has to be believed, and a card drawn with the
 * plugin's own classes would be the plugin's idea of where it goes.
 *
 * The links are spans (there is nowhere to go), the cover is a div with a caption
 * rather than an img, and the badge and mark are drawn by the same code as on a
 * real card. The words come from the message catalogues; `aria-hidden` because
 * the setting's own description says the same in words.
 */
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

/** How long the pointer rests before the panel opens or closes. */
const HOVER_DELAY = 200;

/**
 * A "?" beside a setting's heading, holding an example of what the setting is
 * about.
 *
 * The panel is a Bootstrap popover merged into an Overlay portalled to
 * `document.body`, so no card or row can clip it. Pointer enter and leave use a
 * short delay, as Stash's own HoverPopover does: the panel has to be reachable
 * from the button across the gap, and a quick pass over the icon should not
 * flash it. The wording is the button's own name; the example is `aria-hidden`.
 */
export function HelpIcon(props: { text: string; example: HelpExample }) {
  const Solid = PluginApi.libraries.FontAwesomeSolid || {};
  const Icon = PluginApi.components.Icon;
  const icon = Solid.faQuestionCircle || null;
  const Bootstrap = PluginApi.libraries.Bootstrap;
  const Overlay = Bootstrap ? Bootstrap.Overlay : null;
  const Popover = Bootstrap ? Bootstrap.Popover : null;

  const [show, setShow] = React.useState(false);
  const popoverId = React.useId();
  const trigger = React.useRef<HTMLSpanElement | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const hovering = React.useRef(false);

  const clearTimer = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };
  const showLater = (next: boolean) => {
    clearTimer();
    if (next === show) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      setShow(next);
    }, HOVER_DELAY);
  };
  const enter = () => {
    hovering.current = true;
    showLater(true);
  };
  const leave = () => {
    hovering.current = false;
    showLater(false);
  };
  const settle = (next: boolean) => {
    clearTimer();
    setShow(next);
  };

  React.useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    []
  );

  return (
    <span
      className="manga-tools-help"
      ref={trigger}
      onMouseEnter={enter}
      onMouseLeave={leave}
    >
      <button
        type="button"
        className="manga-tools-help-button"
        aria-label={props.text}
        onFocus={(event: React.FocusEvent<HTMLButtonElement>) => {
          try {
            if (event.currentTarget.matches(":focus-visible")) settle(true);
          } catch {
            settle(true);
          }
        }}
        onBlur={() => {
          if (!hovering.current) settle(false);
        }}
      >
        {icon ? <Icon icon={icon} /> : "?"}
      </button>
      {show && trigger.current && Overlay && Popover ? (
        <Overlay
          show
          placement="right"
          target={trigger.current}
          container={document.body}
          transition={false}
        >
          <Popover
            id={"manga-tools-help-" + popoverId}
            className="manga-tools-help-panel"
            onMouseEnter={enter}
            onMouseLeave={leave}
          >
            <HelpExampleCard highlight={props.example} />
          </Popover>
        </Overlay>
      ) : null}
    </span>
  );
}
