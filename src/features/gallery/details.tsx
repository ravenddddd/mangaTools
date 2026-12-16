/**
 * The manga block in the details tab, a self-contained disclosure portalled at
 * the end of `.gallery-details`. Rows draw only for set values whose field is
 * on; with nothing to show the whole block is dropped.
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { createPortal } from "@/ui/react-dom";
import { t } from "@/i18n";
import { useHost } from "@/ui/use-host";
import { useDefaultOpen } from "@/ui/use-default-open";
import { CensorshipIcon, censorshipLabel } from "@/features/fields/censorship";
import { Flag, noLanguageMark } from "@/features/fields/language";
import { fieldLabel } from "@/features/filters/filter-labels";
import { ensureDetailHost } from "./hosts";
import {
  censorshipOf,
  pickLanguage,
  storedUrls,
  useGlobalVersion,
} from "@/core/store";
import type { CustomFieldsMap } from "@/core/store";
import { ShopBadges, shopsIn } from "@/features/shops/shops";
import { Collapse, useIntl } from "@/native/stash";
import { MangaPanelHeader } from "./panel-header";
import { settings } from "@/core/settings";
import { fieldShowing, isRaw, translationGroupOf } from "@/core/fields";
import { describe, isNoLanguage } from "@/core/languages";

/**
 * The gallery's manga attributes, as labelled rows.
 *
 * A row is drawn only when its value is set — an unset one is simply absent,
 * the same way the rest of the plugin keeps an unset value quiet. With no value
 * at all the whole panel is dropped, since a fold whose only content is its own
 * heading is not worth a line.
 */
export function MangaDetailsPanel(props: {
  values: CustomFieldsMap;
  galleryId: string;
}) {
  useGlobalVersion();

  const intl = useIntl();
  const [open, toggleOpen] = useDefaultOpen(settings.openDetailsBlock);

  // A hidden field's value remains stored on the gallery but is not drawn.
  const language = fieldShowing("language")
    ? describe(pickLanguage(props.values), intl.locale)
    : null;
  const censorship = fieldShowing("censorship")
    ? censorshipOf(props.values)
    : "";
  const group = fieldShowing("translationGroup")
    ? translationGroupOf(props.values)
    : "";
  const original = fieldShowing("original") && isRaw(props.values);
  // Read from Stash's own links through the store — nothing of the plugin's is
  // stored for this, so a link added or removed on the edit form shows up at the
  // store's next refresh (the same poll the mark and the fields ride on).
  const shops = settings.shopLinks ? shopsIn(storedUrls(props.galleryId)) : [];

  // Nothing set means nothing to say: with none of the four set the whole panel
  // is dropped, rather than left as an empty fold with only its heading. The same
  // test answers "are there any fields at all": with every one of them turned off
  // none of the four can be set, so the panel drops without a second question.
  const hasDetails =
    !!language || !!censorship || !!group || !!original || shops.length > 0;
  const host = useHost(ensureDetailHost, hasDetails);
  if (!hasDetails) return null;
  if (!host) return null;

  // Only draw the leading mark and its space when one actually exists, so an
  // unknown or markless value does not leave a double space.
  const showFlag =
    settings.showFlags &&
    !!language &&
    (!!language.flag || isNoLanguage(language.code));

  // Two <h6>s, exactly as the rows above and below are drawn — the pieces are
  // separate children rather than a label and a value in a wrapper, so the text
  // nodes come out the way Stash's own rows produce them. Each is drawn only
  // when its value is set.
  //
  // The censorship row comes first, then the language, then the group: the
  // censorship is about the copy in hand — what was or was not done to the scans —
  // and the other two are about where the text came from. The raw mark is not a
  // row at all: it rides on the language, when there is one.
  const body = (
    <div className="manga-tools-panel-body">
      {censorship ? (
        <h6 className="manga-tools-detail">
          {t("mangaTools.censorship.heading") + ": "}
          <CensorshipIcon value={censorship} /> {censorshipLabel(censorship)}
        </h6>
      ) : null}
      {language ? (
        <h6 className="manga-tools-detail">
          {fieldLabel() + ": "}
          {showFlag && language.flag ? (
            <Flag flag={language.flag} className="manga-tools-flag" />
          ) : showFlag ? (
            noLanguageMark(language.code, "manga-tools-flag")
          ) : null}
          {showFlag ? " " : null}
          {language.name}
          {/*
            The raw mark rides on this row rather than having one of its own. It
            answers a question about the language — the text is in it, untranslated
            — and as a row of its own under the *group's* label it read like a group
            called "raw", which is the reading this field exists to avoid.

            The space in front of it is part of the string, not a text node of its
            own like the flag's: English wants one before a bracket and Chinese
            takes none, so the catalog is where that difference belongs.

            **Not on the no-language row.** That row already says the text is in
            no known language, which is all the mark would add — and the two are
            one value by definition (see isRaw), so the bracket only ever repeated
            what the name had just said.
          */}
          {original && !isNoLanguage(language.code)
            ? t("mangaTools.translationGroup.originalInline")
            : null}
        </h6>
      ) : null}
      {group ? (
        // No icon and no flag: a group's name is its own, and there is nothing
        // here to draw beside it. Drawn last, because it is the one row that is
        // the same shape on every gallery rather than picked from a list.
        <h6 className="manga-tools-detail">
          {t("mangaTools.translationGroup.heading") + ": "}
          {group}
        </h6>
      ) : null}
      {shops.length > 0 ? (
        // Last, because it is about where the work can be found rather than about
        // the text itself. A badge is a link and its code; the shop's name is the
        // title, and there is no separate "no link" state — a shop with no link is
        // simply not drawn.
        <h6 className="manga-tools-detail manga-tools-shops">
          {/*
            The label is its own element so the row can be a flex line: the label
            hangs at the start and the badges are one item after it, which is what
            makes the lines they wrap onto line up under the first badge rather
            than under the label. As one inline run, a badge that did not fit the
            first line took the whole run down with it.
          */}
          <span className="manga-tools-shops-label">
            {t("mangaTools.shops.heading") + ":"}
          </span>
          <ShopBadges links={shops} />
        </h6>
      ) : null}
      {original && !language ? (
        // Raw with no language row to carry the mark, so it stands on its own —
        // and without the group's label, for the reason above. The wording carries
        // the rest: a bare "original" under that label would read like a group called
        // that, which is why the string says what it does.
        //
        // "No language row" rather than "no language set": with the language field
        // turned off there is no row to ride on whatever the gallery holds, and a
        // raw mark with no way of being shown is worse than one shown plainly.
        <h6 className="manga-tools-detail">
          {t("mangaTools.translationGroup.originalDetail")}
        </h6>
      ) : null}
    </div>
  );

  return createPortal(
    <div className="manga-tools-panel">
      {/*
        Stash's own collapsible section, reproduced rather than invented: the
        classes are `components/Shared/CollapseButton.tsx`'s, and its stylesheet is
        what makes this look like the rest of the page. `minimal` is the class
        that gives a button the page's text colour — without it a bare <button>
        keeps the browser's own, which is black whatever the theme.
      */}
      <MangaPanelHeader open={open} onToggle={toggleOpen} />

      {/* With no Bootstrap at all the body simply shows — degraded, not hidden. */}
      <Collapse in={open}>{body}</Collapse>
    </div>,
    host
  );
}
