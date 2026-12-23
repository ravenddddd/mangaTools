/**
 * Hides Stash's Images/Add tab bar on folder- and zip-based galleries.
 *
 * Their images come from a folder or archive, so Stash's gallery mutations refuse
 * to add or remove images. The right-hand tab bar then has no working second
 * tab; depending on the setting it is hidden for all such galleries or only
 * manga-marked ones, and a direct `/add` route returns to the Images tab.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { isMarkedNow } from "@/core/fields/mark";
import { galleryScopeOf } from "@/core/gallery-files";
import { noteFired, registerPatch, resultFrom } from "@/core/patches";
import { requirePluginApi } from "@/core/plugin-api";
import { settings } from "@/core/settings";
import { type CustomFieldsMap, useGlobalVersion } from "@/core/store";

/** The gallery fields the file-tab patches read. */
type GalleryWithScope = NonNullable<Parameters<typeof galleryScopeOf>[0]> & {
  id?: string | number;
  custom_fields?: CustomFieldsMap;
};

/** Class on Stash's gallery tab bar while it is hidden. */
const CLASS_HIDDEN_TABS = "manga-tools-hide-gallery-tabs";

/** Whether the Images/Add tab bar should be hidden for a gallery. */
function hideTabsFor(gallery: GalleryWithScope | null | undefined): boolean {
  if (!gallery) return false;
  const mode = settings.hideFileGalleryTabs;
  if (mode === "off") return false;
  if (
    mode === "manga" &&
    !isMarkedNow(String(gallery.id ?? ""), gallery.custom_fields)
  ) {
    return false;
  }
  const scope = galleryScopeOf(gallery);
  return scope.folderId !== null || scope.zipFileId !== null;
}

/** Finds the Images/Add tab bar on the current gallery page. */
function galleryTabsBar(): HTMLElement | null {
  const add = document.querySelector<HTMLElement>(
    '.gallery-container [data-rb-event-key="add"]'
  );
  return add?.closest<HTMLElement>(".nav-tabs") ?? null;
}

/**
 * Keeps the gallery tab bar hidden while `active`, restoring it on cleanup.
 *
 * @param active - Whether the tab bar should be hidden
 */
function useHiddenGalleryTabs(active: boolean): void {
  React.useLayoutEffect(() => {
    if (!active) return;
    const bar = galleryTabsBar();
    if (!bar) return;
    bar.classList.add(CLASS_HIDDEN_TABS);
    return () => {
      bar.classList.remove(CLASS_HIDDEN_TABS);
    };
  }, [active]);
}

/** Returns a direct `/add` visit to the gallery's Images tab. */
function RedirectToGallery(props: { galleryId?: string | number }): null {
  const history = requirePluginApi().libraries.ReactRouterDOM.useHistory();
  const id = String(props.galleryId ?? "");

  React.useLayoutEffect(() => {
    if (!id) return;
    history.replace({
      pathname: "/galleries/" + id,
      search: history.location.search,
      state: history.location.state,
    });
  }, [history, id]);

  return null;
}

/** Registers one panel patch; the Images panel owns the bar, the Add panel redirects. */
function registerPanelPatch(target: string, hidesTabs: boolean): void {
  registerPatch("after", target, (...args: unknown[]) => {
    const props = args[0] as { gallery?: GalleryWithScope };
    const result = resultFrom(args);
    noteFired(target);
    useGlobalVersion();
    const hidden = hideTabsFor(props.gallery);
    useHiddenGalleryTabs(hidesTabs && hidden);
    if (!hidden || hidesTabs) return result;
    return <RedirectToGallery galleryId={props.gallery?.id} />;
  });
}

/**
 * Registers the patches that hide the Images/Add tab bar and redirect locked
 * Add-panel visits.
 */
export function registerFileGalleryTabPatches(): void {
  registerPanelPatch("GalleryImagesPanel", true);
  registerPanelPatch("GalleryAddPanel", false);
}
