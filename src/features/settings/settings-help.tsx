/**
 * Help popovers and the sample gallery card they open.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { describe, findCanonical } from "@/core/fields/languages";
import { requirePluginApi } from "@/core/plugin-api";
import { languageChip } from "@/features/fields/language";
import { MangaIcon } from "@/features/icons/icons";
import { Icon, solidGlyph, useIntl } from "@/native/stash";

/** Which part of the example card a setting's help panel is about */
export type HelpExample = "badge" | "mark";

/**
 * The language-table code for a Stash UI locale, for the sample card only. Stash
 * reports regions (`zh-CN`, `ja-JP`) while the table holds canonical languages
 * (`zh-Hans`, `ja`), so try prefixes and map `zh` by region.
 *
 * @param uiLocale - Stash's UI locale
 * @returns The matching canonical language code, or "" when none is found.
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
  const galleries = api.loadableComponents.Galleries;
  if (!galleries) return Promise.resolve();
  if (!gridCardLoad) {
    gridCardLoad = api.utils.loadComponents([galleries]).catch((e: unknown) => {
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
 * Stash's native GridCard with the plugin's badge and mark, falling back to a
 * lightweight card until the lazy Galleries chunk loads.
 *
 * @param props - The component props
 * @returns The sample gallery card element.
 */
export function HelpExampleCard(props: { highlight: HelpExample }) {
  const intl = useIntl();
  const api = requirePluginApi();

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

  // Prefer the reader's own language for the sample, falling back to English.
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
        <Icon icon={icon} />
        <span>{n}</span>
      </button>
    </span>
  );

  const title = t("mangaTools.settings.common.help.card.title");
  const cover = (
    <img
      loading="lazy"
      className="gallery-card-image"
      alt=""
      src={placeholderCover(t("mangaTools.settings.common.help.card.cover"))}
    />
  );
  const badge = sample ? languageChip(sample, lit("badge").trim()) : null;
  const details = (
    <div className="gallery-card__details">
      <span className="gallery-card__date">
        {t("mangaTools.settings.common.help.card.date")}
      </span>
    </div>
  );
  const popovers = (
    <>
      <hr />
      <div role="group" className="btn-group card-popovers">
        {count("image-count", solidGlyph("faImage"), 32)}
        {count("tag-count", solidGlyph("faTag"), 11)}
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
 * A "?" help button that opens an example popover in an Overlay portalled to
 * `document.body`. Hover uses a short delay so the pointer can move into the
 * panel; the example itself is `aria-hidden`.
 *
 * @param props - The component props
 * @returns The help button element.
 */
export function HelpIcon(props: { text: string; example: HelpExample }) {
  const api = requirePluginApi();
  const icon = solidGlyph("faQuestionCircle");
  const { Overlay, Popover } = api.libraries.Bootstrap ?? {};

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
