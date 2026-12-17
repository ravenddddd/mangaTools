/** Help popovers and the sample gallery card they open. */
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { describe, findCanonical } from "@/core/languages";
import { requirePluginApi } from "@/core/plugin-api";
import { languageChip } from "@/features/fields/language";
import { MangaIcon } from "@/features/icons/icons";
import { useIntl } from "@/native/stash";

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

/** A gradient placeholder cover, as an image so the card's own styles apply. */
function placeholderCover(label: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#66757f"/><stop offset=".55" stop-color="#45535e"/><stop offset="1" stop-color="#38434c"/></linearGradient></defs><rect width="240" height="240" fill="url(#g)"/><text x="120" y="124" text-anchor="middle" dominant-baseline="middle" fill="rgba(255,255,255,0.35)" font-family="sans-serif" font-size="26" letter-spacing="5">${label}</text></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

/** Keeps the example out of the tab order and from navigating like a real card. */
function inertCard(node: HTMLDivElement | null): void {
  if (node) node.setAttribute("inert", "");
}

let gridCardLoad: Promise<void> | null = null;

/**
 * Loads the Galleries route chunk, which registers Stash's native GridCard.
 * One shared promise, since several help icons can ask for it.
 */
function loadGridCard(): Promise<void> {
  const api = requirePluginApi();
  if (api.components.GridCard) return Promise.resolve();
  const galleries = api.loadableComponents?.Galleries;
  const loadComponents = api.utils?.loadComponents;
  if (!galleries || !loadComponents) return Promise.resolve();
  if (!gridCardLoad) {
    gridCardLoad = loadComponents([galleries]).catch((e: unknown) => {
      gridCardLoad = null;
      console.error(
        "[mangaTools] could not load Stash's card component for the help example:",
        e
      );
    });
  }
  return gridCardLoad;
}

/**
 * The example a help panel holds: Stash's native GridCard, with our badge and
 * mark in the places a real card puts them. The component lives in a lazy
 * Galleries chunk, so the lightweight card below stands in until it loads.
 */
export function HelpExampleCard(props: { highlight: HelpExample }) {
  const intl = useIntl();
  const api = requirePluginApi();
  const Solid = api.libraries.FontAwesomeSolid || {};
  const Icon = api.components.Icon;

  const [ready, setReady] = React.useState(
    () => typeof api.components.GridCard === "function"
  );

  React.useEffect(() => {
    if (ready) return;
    let live = true;
    void loadGridCard().then(() => {
      if (live && requirePluginApi().components.GridCard) setReady(true);
    });
    return () => {
      live = false;
    };
  }, [ready]);

  // The sample gallery is the reader's own language when the language table has
  // it — a flag and a name they recognise rather than a stranger's — and English
  // when it does not.
  const locale = intl.locale;
  const code = sampleLanguageCode(locale);
  const sample =
    (code ? describe(code, locale) : null) ||
    describe("en", locale) ||
    undefined;

  const lit = (which: HelpExample) =>
    props.highlight === which ? " manga-tools-help-lit" : "";

  const count = (cls: string, icon: unknown, n: number) => (
    <span className={cls}>
      <button type="button" tabIndex={-1} className="minimal btn btn-primary">
        {icon ? <Icon icon={icon} /> : null}
        <span>{n}</span>
      </button>
    </span>
  );

  const title = t("mangaTools.settings.help.card.title");
  const cover = (
    <img
      loading="lazy"
      className="gallery-card-image"
      alt=""
      src={placeholderCover(t("mangaTools.settings.help.cover"))}
    />
  );
  const badge = sample ? languageChip(sample, lit("badge").trim()) : null;
  const details = (
    <div className="gallery-card__details">
      <span className="gallery-card__date">
        {t("mangaTools.settings.help.card.date")}
      </span>
    </div>
  );
  const popovers = (
    <>
      <hr />
      <div role="group" className="btn-group card-popovers">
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
    </>
  );

  const GridCard = ready ? api.components.GridCard : undefined;
  const card = GridCard ? (
    <GridCard
      className="gallery-card zoom-1"
      url="#"
      width={240}
      title={title}
      linkClassName="gallery-card-header"
      image={<div className="gallery-card-cover">{cover}</div>}
      overlays={badge}
      details={details}
      popovers={popovers}
    />
  ) : (
    <div className="gallery-card card grid-card zoom-1" style={{ width: 240 }}>
      <div className="thumbnail-section">
        <span className="gallery-card-header">
          <div className="gallery-card-cover">{cover}</div>
        </span>
        {badge}
      </div>
      <div className="card-section">
        <h5 className="card-section-title flex-aligned">
          <div className="TruncatedText" style={{ WebkitLineClamp: 2 }}>
            {title}
          </div>
        </h5>
        {details}
      </div>
      {popovers}
    </div>
  );

  return (
    <div className="manga-tools-help-card" aria-hidden="true" ref={inertCard}>
      {card}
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
  const api = requirePluginApi();
  const Solid = api.libraries.FontAwesomeSolid || {};
  const Icon = api.components.Icon;
  const icon = Solid.faQuestionCircle || null;
  const Bootstrap = api.libraries.Bootstrap;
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
    void loadGridCard();
    showLater(true);
  };
  const leave = () => {
    hovering.current = false;
    showLater(false);
  };
  const settle = (next: boolean) => {
    clearTimer();
    if (next) void loadGridCard();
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
