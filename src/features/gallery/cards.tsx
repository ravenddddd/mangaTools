/**
 * What a gallery card shows of this plugin.
 *
 * Both of these are additions to Stash's own card rather than changes to it, and
 * both are drawn by a patch in manage.tsx that hands the original component
 * straight back — see the two `after` patches for GalleryCard.Overlays and
 * GalleryCard.Popovers.
 *
 * The badge sits on the bottom of the cover: the language as a flag, or as its
 * name when the flags are turned off, in the chip fields/language.tsx draws for
 * the settings page's example as well. It reads the store and nothing else, so it
 * costs no request on a list of a hundred cards.
 *
 * The mark sits at the end of the card's popover row, and says at a glance which
 * galleries this plugin manages. Stash renders that row as a React element, so
 * the mark is appended to the row's children in the element tree instead of
 * reaching into the document: the row is a flex container, and an element
 * rendered beside it would land on a line of its own.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import type { ReactElement, ReactNode } from "react";
import { t } from "@/i18n";
import { Tip } from "@/ui/tip";
import { useLocale as useI18nLocale } from "@/ui/use-locale";
import { pickLanguage, store, storedIsManga } from "@/core/store";
import { languageChip } from "@/features/fields/language";
import { MangaIcon } from "@/features/icons/icons";
import { settings } from "@/core/settings";
import { describe } from "@/core/fields/languages";

/** Reads the in-memory store only; issues no requests.
 *
 * @param props - The component props, carrying the gallery id.
 * @returns The language badge, or null when the gallery has no recognised language.
 */
export function LanguageBadge(props: { galleryId: string }) {
  const locale = useI18nLocale();

  const info = describe(
    pickLanguage(store?.get(String(props.galleryId))),
    locale
  );
  if (!info) return null;

  return languageChip(info);
}

/** Marks a row this plugin had to make, because Stash drew none */
const POPOVER_ROW_CLASS = "manga-tools-popovers";

/** The mark's key in the row's children, stable across re-renders */
const MARK_KEY = "manga-tools-mark";

/** The manga icon at the end of a card's popover row */
function MangaPopoverMark() {
  useI18nLocale();
  const label = t("mangaTools.fields.manga.marked");
  return (
    // Wrapped because the row is a Bootstrap `.btn-group`: a direct `.btn`
    // child gets `flex: 1 1 auto` and stretches across the rest of the card.
    // Stash's own buttons sit inside anchors or wrapper divs for the same reason.
    <span className="manga-tools-popover-slot">
      <Tip label={label} placement="bottom">
        <button
          type="button"
          className="minimal btn btn-primary manga-tools-mark"
          aria-label={label}
        >
          <MangaIcon />
        </button>
      </Tip>
    </span>
  );
}

/** The class names of a React element's className prop, if it has one */
function classNamesOf(element: ReactElement): string[] {
  const className = (element.props as { className?: unknown }).className;
  return typeof className === "string" ? className.split(/\s+/) : [];
}

/**
 * Appends the mark to the first `.card-popovers` element in the result tree,
 * cloning the path to it so the mark stays a React child of Stash's row.
 * Returns null when there is no row to add to.
 */
function injectMark(node: ReactNode, mark: ReactElement): ReactNode | null {
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const next = injectMark(node[i], mark);
      if (next !== null) {
        const copy = node.slice();
        copy[i] = next;
        return copy;
      }
    }
    return null;
  }

  if (!React.isValidElement(node)) return null;

  const props = node.props as { children?: ReactNode };
  if (classNamesOf(node).includes("card-popovers")) {
    return React.cloneElement(
      node,
      {},
      ...React.Children.toArray(props.children),
      mark
    );
  }

  if (props.children === undefined) return null;
  const next = injectMark(props.children, mark);
  if (next === null) return null;
  return React.cloneElement(node, {}, next);
}

/**
 * Adds the mark to Stash's popover row, or synthesizes one with Stash's own
 * classes and `role="group"` when the card has no popovers at all.
 *
 * @param result - The card's rendered result to append the mark to.
 * @param galleryId - The id of the gallery the card shows.
 * @returns The card result with the mark added.
 */
export function withMangaPopoverMark(
  result: ReactNode,
  galleryId: string
): ReactNode {
  if (!settings.coverIcon || !storedIsManga(galleryId)) return result;

  const mark = <MangaPopoverMark key={MARK_KEY} />;
  const next = injectMark(result, mark);
  if (next !== null) return next;

  return (
    <>
      {result}
      <div
        role="group"
        className={"btn-group card-popovers " + POPOVER_ROW_CLASS}
      >
        {mark}
      </div>
    </>
  );
}
