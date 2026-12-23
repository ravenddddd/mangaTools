/**
 * Manga Tools, a toolbox that adapts Stash galleries to manga/comic management.
 *
 * Everything goes through the UI plugin API. No Stash core code is modified, so
 * Stash upgrades never produce merge conflicts.
 *
 * The tools half owns the manga mark and the four Gallery custom fields that
 * matter only on a marked gallery: language, censorship, translation group and
 * original. Their names, read/write helpers and visibility rules live in
 * `core/fields.ts`. `core/store.ts` is the state surfaces read: the store, its
 * fetch, and re-exports for change signals and location; settings live in
 * `core/settings.ts` and `core/settings/`. `core/mark.ts` holds the mark and its
 * write path.
 *
 * **This file is what is left: the patches that mount the surfaces, and
 * `install()`**. A surface is drawn by the patch that has the right props in
 * hand, and by no other: cards (`features/gallery/cards.tsx`), the toolbar
 * switch (`features/gallery/toolbar.tsx`), details
 * (`features/gallery/details.tsx`), edit page
 * (`features/gallery/edit-page.tsx`), bulk dialog (`features/gallery/bulk.tsx`),
 * filters (`features/filters/`), shops (`features/shops/`) and physical pages
 * (`features/physical/`). The settings page (`features/settings/`) is a
 * registered route, with a link patched into the plugin card.
 *
 * New features keep the same shape: patches hand anything they do not own
 * straight back to the original component, shared data lives in a module
 * rather than on the window, and a surface reaches down to `store.ts` rather
 * than sideways into another surface.
 *
 * The plugin is one bundled file: the modules imported below are inlined into
 * it, so Stash loads exactly the file ui.javascript names in mangaTools.yml
 * and there is no load order left to get wrong.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import "./core/fields";
import { DialogFilterCards } from "./features/filters/dialog-cards";
import { registerDialogCriterionOptions } from "./features/filters/filter-registration";
import { FilterRepairs, ListTagRemoval } from "./features/filters/filter-tags";
import { useLocale } from "./ui/use-locale";
import {
  SidebarCensorshipFilter,
  SidebarLanguageFilter,
  SidebarMangaFilter,
  SidebarOriginalFilter,
  SidebarTranslationGroupFilter,
  currentSidebarFilter,
  publishSidebarFilter,
} from "./features/filters/sidebar-filter";
import type { ReactNode } from "react";
import type { MangaToolsFilterModel } from "./core/plugin-api";
import {
  currentGalleryId,
  pickLanguage,
  start,
  store,
  useGlobalVersion,
} from "./core/store";
import type { CustomFieldsMap } from "./core/store";
import { installSettingsCardLink } from "./features/settings/settings-card";
import { MangaFieldBlock } from "./features/gallery/edit-page";
import { MangaDetailsPanel } from "./features/gallery/details";
import { guardedBlock } from "./ui/guarded-block";
import { LanguageBadge, withMangaPopoverMark } from "./features/gallery/cards";
import { GalleryToolbar } from "./features/gallery/toolbar";
import { noteFired, registerPatch, resultFrom } from "./core/patches";
import { BulkFieldsRow, captureSelection } from "./features/gallery/bulk";
import { isMarkedNow, setEditForm } from "./core/mark";
import { applyPendingFields, settlePendingFields } from "./core/pending-fields";
import { registerPhysicalPagePatches } from "./features/physical/physical-grid";
import { registerFileGalleryTabPatches } from "./features/gallery/file-tabs";
import { ShopUrlHeads } from "./features/shops/shop-urls";
import { settings } from "./core/settings";
import { fieldShowing, filterShowing, isOwnField } from "./core/fields";

/**
 * Pulls the original component out of a patch.instead callback's arguments.
 *
 * The official example writes `(props, _, original)`, but the number of
 * arguments passed depends on whether React supplies the legacy context, so a
 * hard-coded index can come back undefined. The last argument is always the
 * original component — reading it that way is safe either way.
 */
// biome-ignore lint/suspicious/noExplicitAny: the component a patch is handed // has no nameable type — its props differ per target, and it is used as JSX.
function originalFrom(args: unknown[]): any {
  return args[args.length - 1];
}

/**
 * The filter model out of a rendered element tree, or null if it is not there.
 *
 * Whatever Stash hands the model to carries it as a `filter` prop, and a list
 * page has exactly one model, so the first one found is it. The shape is checked
 * rather than trusted: `filter` is a common enough prop name that a tree could
 * hold something else by it, and handing that to the sidebar's sections would
 * fail in a way that says nothing about the cause.
 */
function findFilter(node: ReactNode): MangaToolsFilterModel | null {
  if (node === null || typeof node !== "object") return null;

  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findFilter(child);
      if (found) return found;
    }
    return null;
  }

  const props = (node as { props?: { children?: ReactNode; filter?: unknown } })
    .props;
  if (!props) return null;
  if (Array.isArray(props.filter)) return null;
  const filter = props.filter as MangaToolsFilterModel | undefined;
  if (filter && Array.isArray(filter.criteria)) return filter;

  return findFilter(props.children);
}

// 1. The badge on the bottom of the gallery card cover.
//
//    `after`, not `instead`: nothing about Stash's own output is being changed,
//    only added to. That is what lets the original component be left alone —
//    GalleryCard.Overlays uses useMemo internally, so calling it directly (as the
//    official example does) is exactly the thing not to do, and `after` never
//    calls it at all.
registerPatch("after", "GalleryCard.Overlays", (...args: unknown[]) => {
  const props = args[0] as { gallery?: { id?: string } };
  const result = resultFrom(args);
  noteFired("GalleryCard.Overlays");

  // **The store can answer after this card's first render.** It is filled by the
  // plugin's own query, not by the cache Stash's cards are built from, so the
  // first pass sees `store === null` and draws nothing — and without a
  // subscription nothing would come back to draw the badge when the answer
  // lands. Stash's `after` patch runs inside the card component's render, so
  // this asks that card to be drawn again; the details panel subscribes for the
  // same reason.
  useGlobalVersion();

  const id = props.gallery?.id;
  const value = id ? pickLanguage(store?.get(String(id))) : "";

  // Nothing to add: the gallery has no language, or the badge is turned off, or
  // the language field itself is. Asked here rather than inside the badge for the
  // reason every guard on this half is asked as early as it can be: a component
  // that is not rendered cannot draw anything by accident.
  if (!value || !settings.showCoverBadge || !fieldShowing("language"))
    return result;

  return (
    <>
      {result}
      <LanguageBadge galleryId={id as string} />
    </>
  );
});

// 1b. The manga icon at the end of the same card's popover row.
//
//     Deliberately not another cover badge: the language badge is a flag, which
//     reads at a glance, while "this is one the plugin manages" is not a value you
//     scan for. The popover row is where Stash already puts this kind of thing
//     (organized, and the two counts), and it costs nothing on the many cards that
//     are not manga, which is most of them.
//
//     The gate is the store rather than a value: on a card there is nothing else to
//     ask, and the store holds exactly the galleries the query found — which, since
//     the query asks for the mark, is the same set as "is manga".
registerPatch("after", "GalleryCard.Popovers", (...args: unknown[]) => {
  const props = args[0] as { gallery?: { id?: string } };
  const result = resultFrom(args);
  noteFired("GalleryCard.Popovers");

  // Subscribed for the same reason as the badge above: the store can be empty on
  // the first pass, and the mark appears when its answer lands rather than on the
  // next navigation.
  useGlobalVersion();

  const id = props.gallery?.id;
  if (!id) return result;

  return withMangaPopoverMark(result, String(id));
});

// 2. Edit page: render the language field (it portals itself after the studio
//    row, so it contributes nothing at this position).
registerPatch("instead", "CustomFieldsInput", (...args: unknown[]) => {
  const props = args[0] as {
    values?: CustomFieldsMap;
    onChange?: (values: CustomFieldsMap) => void;
  };
  const Original = originalFrom(args);
  noteFired("CustomFieldsInput");

  // Subscribed for the same reason as the details panel above: whether the edit
  // block is drawn is asked from the store now, and a mark made from the toolbar
  // changes that without touching anything Stash would re-render this for.
  useGlobalVersion();

  // This component *is* the gallery's edit form's custom-fields section: it is
  // rendered for every gallery, whether or not this plugin has marked it, and it
  // is handed both the form's map and the setter for it. Published for the
  // toolbar switch, which marks through the form as well as through the server —
  // publishing it from the edit block instead would cover only galleries that are
  // already manga, and marking a gallery that is not is exactly the case this is
  // for. Cleared when the form goes, so nothing writes into one that is not there.
  //
  // **`CustomFieldsInput` is Stash's shared component**: every entity's edit form
  // renders it — a scene's, a performer's, a studio's. `galleryId` is what tells
  // this one apart, and it is read once here for everything below.
  const galleryId = currentGalleryId();
  // Each mounted form gets the pending values once. The record stays until a
  // GalleryUpdate saves it or Stash's cache already holds it, so a discarded form
  // does not lose a quiet write for the next one.
  const pendingOffered = React.useRef<string | null>(null);
  // Two questions with one answer, for the shop heads: the route says this is a
  // gallery's form, the store says the gallery is manga. The block below asks its
  // own route question inside (`MangaFieldBlock` returns null off a gallery page),
  // so it keeps the mark-only gate it has always had — that is what its tests
  // drive.
  const markedGallery =
    galleryId !== "" && isMarkedNow(galleryId, props.values);

  React.useEffect(() => {
    if (props.onChange && galleryId) {
      setEditForm({
        galleryId,
        values: props.values ?? {},
        onChange: props.onChange,
      });

      if (pendingOffered.current !== galleryId) {
        pendingOffered.current = galleryId;
        const current = props.values ?? {};
        // Values already in the cache need no replay; the rest go into the form
        // now, so its Save sends them in the whole-map update.
        settlePendingFields(galleryId, current);
        const applied = applyPendingFields(galleryId, current, undefined, true);
        if (applied.changed) props.onChange(applied.values);
      }
    }
    return () => {
      setEditForm(null);
    };
  });

  return (
    <>
      {/* Only on a gallery that is manga. An unmarked gallery's edit form is
          Stash's own, unchanged — the plugin is not there at all. */}
      {isMarkedNow(galleryId, props.values) ? (
        <MangaFieldBlock values={props.values} onChange={props.onChange} />
      ) : null}
      {/* **The shop icons are on a manga gallery's form and nowhere else.** The
          route has to be asked here, unlike the block above: `CustomFieldsInput`
          is rendered by every entity's edit form, so without it a scene whose link
          is a FANZA product got the shop's icon on its own link row. The setting
          still decides whether anything is drawn at all. */}
      {markedGallery ? <ShopUrlHeads /> : null}
      <Original {...props} />
    </>
  );
});

// 3. Edit page: stop rendering the input row of every field this plugin owns,
//    including switched-off fields (they are hidden rather than handed back as
//    Stash's raw rows). Every other field goes straight to the original
//    component.
//
//    `isNew` must pass through: the reader may be naming a new field that turns
//    out to be one of ours, and returning null would remove the row mid-keystroke.
registerPatch("instead", "CustomFieldInput", (...args: unknown[]) => {
  const props = args[0] as { field?: string; isNew?: boolean };
  const Original = originalFrom(args);
  noteFired("CustomFieldInput");

  // `isNew` passes through whatever this says: that is the "new field" row, and the reader may
  // be in the middle of typing a name that will turn out to be one of ours.
  if (!props.isNew && isOwnField(props.field)) {
    return null;
  }

  return <Original {...props} />;
});

// 4. Detail page: lift this plugin's fields out of `values` so Stash does not
//    also draw them as raw rows, and mount the details panel and the manga mark
//    switch beside the original component.
//
//    The target is CustomFields (plural, the container), not CustomField: the
//    latter is a plain React.FC with no PatchComponent wrapper, so patching it
//    reports no error and simply never runs. This is the one patchable component
//    on the page with the gallery's custom fields in hand, so the toolbar's mark
//    switch is rendered from here; it needs only a gallery, not any stored field.
registerPatch("instead", "CustomFields", (...args: unknown[]) => {
  const props = args[0] as { values?: CustomFieldsMap; fullWidth?: boolean };
  const Original = originalFrom(args);
  noteFired("CustomFields");

  // Subscribed, because what this renders depends on this plugin's own state:
  // whether the gallery is marked, which is now answered from the store rather
  // than from the values Stash passed in (see isMarkedNow). Without this, marking
  // a gallery on this very page would not draw the panel — nothing here would
  // re-render, since the write deliberately leaves Apollo's cache alone.
  useGlobalVersion();

  const values = props.values;
  if (!values || typeof values !== "object") return <Original {...props} />;

  const rest = Object.assign({}, values) as CustomFieldsMap;
  let lifted = false;

  Object.keys(values).forEach((k) => {
    // A key that is not ours stays in `rest`, and Stash draws its own row for it.
    if (!isOwnField(k)) return;
    lifted = true;
    delete rest[k];
  });

  // Empty on every entity's page but a gallery's, which is what keeps the
  // button off a scene's or a performer's detail page.
  const galleryId = currentGalleryId();

  // Made here rather than at module scope, for the reason on guardedBlock: one
  // class, made once, so the block below is not remounted on every render.
  const Guard = guardedBlock();

  // Nothing to lift out and no toolbar to put a button in: hand the original
  // component its own props object back, unwrapped. This is the common case on
  // every non-gallery entity.
  if (!lifted && !galleryId) return <Original {...props} />;

  return (
    <>
      {/* Stash passed `values`, and `rest` differs from it only when something
          of ours was lifted out; passing the original props object otherwise
          keeps the identity its own memoisation compares. */}
      <Original
        {...(lifted ? Object.assign({}, props, { values: rest }) : props)}
      />
      {/*
        The panel in the details tab, drawn for a marked gallery. The panel itself
        drops out entirely when none of its four fields is set and it has no shop
        link to show.
      */}
      {galleryId && isMarkedNow(galleryId, values) ? (
        <Guard key={galleryId} name="manga panel">
          <MangaDetailsPanel values={values} galleryId={galleryId} />
        </Guard>
      ) : null}
      {/*
        Rendered whether or not this gallery carries the field yet, and that is
        the whole point: this button is the only way to set a mark, so gating it
        on a mark already existing would leave every gallery permanently
        unmarked. An absent key is simply the "not marked" state, and the first
        click writes the canonical spelling.
      */}
      {galleryId ? (
        <GalleryToolbar galleryId={galleryId} values={values} />
      ) : null}
    </>
  );
});

// 5. The settings page lives on the plugin's own page now, so Stash's plugin card
//    gets one thing: a link in its header row, spliced in after the manifest
//    link and before Enable/Disable. The card's body stays Stash's own (empty,
//    since the manifest declares no settings).
installSettingsCardLink();

// 6. Bulk edit: records which galleries are selected. `before` only observes —
//    the props are handed straight back, so GalleryList renders exactly as it
//    would without the plugin. This is the only way to see the selection: the
//    dialog that uses it is not patchable.
registerPatch("before", "GalleryList", (...args: unknown[]) => {
  const props = args[0] as { selectedIds?: unknown };
  noteFired("GalleryList");
  captureSelection(props ? props.selectedIds : null);
  return args;
});

// 7. The gallery list's filter sections. Stash wraps its own sidebar filter
//    sections in a patch container, `FilteredGalleryList.SidebarSections`, and
//    that is where these go: pushed in front of Stash's own, they land where
//    they have always been — after the sidebar's saved-filters header, before
//    its studio filter. Nothing is inserted into the DOM for this, and nothing
//    has to be found again after a re-render.
//
//    Two things make it work, and both are why this is not done from the list
//    below. The container is handed nothing but its children, so the filter
//    model has to come from somewhere else: it is published from
//    `FilteredGalleryList`'s own output (see the patch above), which React
//    renders before the sidebar and so before this container — the sections read
//    it on the same pass. Publishing from `GalleryList` instead, whose props do
//    carry the model, does not work: that is the list of cards, rendered *after*
//    the sidebar, so the sections would read nothing on the first pass and only
//    appear a render later.
registerPatch("after", "FilteredGalleryList.SidebarSections", (...args) => {
  const result = resultFrom(args);
  noteFired("FilteredGalleryList.SidebarSections");
  useGlobalVersion();
  useLocale();

  const filter = currentSidebarFilter();
  if (!filter) return result;

  return (
    <>
      {/* One section per field, each drawn only while its filter is offered. The
          manga section is always offered, and first, because the mark is what
          makes a gallery this plugin's at all.

          The rest follow SIDEBAR_FILTERS' order: language, censorship,
          translation group, original. */}
      <SidebarMangaFilter filter={filter} />
      {filterShowing("language") ? (
        <SidebarLanguageFilter filter={filter} />
      ) : null}
      {filterShowing("censorship") ? (
        <SidebarCensorshipFilter filter={filter} />
      ) : null}
      {filterShowing("translationGroup") ? (
        <SidebarTranslationGroupFilter filter={filter} />
      ) : null}
      {filterShowing("original") ? (
        <SidebarOriginalFilter filter={filter} />
      ) : null}
      {result}
    </>
  );
});

// 7b. Publishes the filter the sidebar's sections are built from.
//
//    `FilteredGalleryList` creates the model (`useFilteredItemList`) and passes
//    it down to everything that uses it; nothing above it has it, and the
//    sidebar's container is handed only children. An `after` patch sees the
//    component's output — the element tree, with the model on the props of the
//    elements that were given it — while still running *before* React descends
//    into that tree, which is exactly the window the sidebar needs.
//
//    The walk is recursive rather than a path through `SidebarPane`/`Sidebar`/
//    `SidebarContent`: that tree is Stash's, and one of those being renamed or
//    wrapped would silently leave the sections unbuilt.
registerPatch("after", "FilteredGalleryList", (...args) => {
  const result = resultFrom(args);
  noteFired("FilteredGalleryList");

  publishSidebarFilter(findFilter(result));
  return result;
});

// 8. The filter dialog's card. Rendered from `GalleryList` because that is the
//    component with the model in hand on this page; the card portals itself into
//    the dialog through the DOM, since a dialog is not part of the list's tree.
registerPatch("instead", "GalleryList", (...args: unknown[]) => {
  const props = args[0] as { filter?: MangaToolsFilterModel };
  const Original = originalFrom(args);
  noteFired("GalleryList.filter");
  useGlobalVersion();
  const locale = useLocale();

  // The filter dialog builds its cards from a shared options array that the
  // model reaches. Registering here is the first moment that array is in hand;
  // the call is idempotent and the titles are refreshed on each render, so a
  // language change reaches the cards. Each of the four fields is offered only
  // while its own switch is on; the mark's card is always offered, as its
  // sidebar section is.
  if (props.filter) {
    registerDialogCriterionOptions(props.filter, locale);
  }

  return (
    <>
      {props.filter ? (
        <>
          <DialogFilterCards filter={props.filter} />
          <ListTagRemoval filter={props.filter} />
          <FilterRepairs filter={props.filter} />
        </>
      ) : null}
      <Original {...props} />
    </>
  );
});

// 8. Bulk edit: mounts the manga rows into the bulk edit dialog. The dialog
//    itself is not a PatchComponent, so RatingSystem — the only patchable
//    component it renders — is used purely as a mount point; the rows are
//    positioned by the DOM anchor and their values reach the mutation through
//    installBulkLink, not through the dialog.
//
//    `after` for the same reason as the card, and one more: RatingSystem is
//    rendered by Stash's own scene and gallery pages with a rating system the
//    user chose, so leaving its output exactly as it was is worth more here than
//    anywhere else.
registerPatch("after", "RatingSystem", (...args: unknown[]) => {
  noteFired("RatingSystem");

  // **Only the dialog's own rating row draws the rows.** Stash renders
  // RatingSystem in twenty-odd places, and with a dialog open a gallery list has
  // more than one of them live at once: the dialog's, and whatever the page
  // happens to draw besides — a studio's page gives one to the *studio's* rating
  // just above the Galleries tab, and the list's table and wall layouts give one
  // to every row or card. They all share the one mount point, so an extra
  // instance portals a *second* copy of the rows into the same node: the reader
  // sees two sets, each with its own pending values, neither aware of the other.
  //
  // Two props say "this is a display, not the dialog": `clickToRate` is what the
  // list's rows and an entity's own rating are given, and `withoutContext` is the
  // wall card's way of saying display-only. The dialog's row has neither — it is
  // the one wrapped in BulkUpdateFormGroup name="rating", which is the row this
  // plugin's mount point is placed under.
  const props = args[0] as { clickToRate?: boolean; withoutContext?: boolean };
  if (props.clickToRate || props.withoutContext) return resultFrom(args);

  return (
    <>
      {resultFrom(args)}
      <BulkFieldsRow />
    </>
  );
});

// 12. The gallery's Images tab, when it is read by physical pages.
//
//     Two patches: the shared image list and the card's link. The list is left to
//     Stash while the setting is off.
registerPhysicalPagePatches();

registerFileGalleryTabPatches();

/**
 * Starts the tools half: the asset base, the location and store listeners, the
 * settings refresh and the first store fetch.
 *
 * The patches above register at module load, and `registerPatch` guards each
 * registration, so none can throw there. The shared entry (`src/mangaTools.tsx`)
 * calls this inside its own guard, so a Stash this half cannot start on costs the
 * tools and not the reader.
 */
export function install(): void {
  start();
}
