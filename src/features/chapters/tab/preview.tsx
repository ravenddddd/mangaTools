/**
 * The page-preview button both chapter editors share.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import { Button, Icon, solidGlyph } from "@/native/stash";
import { React } from "@/ui/react";
import { openReader } from "@/features/lightbox/stash/bridge";
import { pageUrl } from "@/features/lightbox/layout/spreads";
import { pageIndexAt } from "./dom";
import type { ChaptersInHand } from "./store";

/**
 * Shows the page a number points at: hovering previews it, clicking opens the
 * lightbox there. The image loads only once the pointer reaches the button.
 *
 * @param props - The component props, with the chapter list and the page value.
 * @returns The preview button, with its image box while a page is previewed.
 */
export function PagePreview(props: { gallery: ChaptersInHand; value: string }) {
  const [preview, setPreview] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const label = t("mangaTools.chapters.pagePeek");
  const icon = solidGlyph("faImage");

  const target = () => {
    const at = pageIndexAt(props.value, props.gallery);
    if (at < 0) return null;
    const page = props.gallery.pages[at];
    return { at, src: page ? pageUrl(page) : "" };
  };

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="manga-reader-page-peek"
        aria-label={label}
        title={label}
        onMouseEnter={() => {
          const found = target();
          if (!found?.src) return;
          setPreview(found.src);
          setOpen(true);
        }}
        onMouseLeave={() => setOpen(false)}
        onClick={() => {
          const found = target();
          if (!found) return;
          openReader({
            images: props.gallery.images,
            totalCount: props.gallery.images.length,
            at: found.at,
            canonicalGalleryId: props.gallery.id,
          });
        }}
      >
        {icon ? <Icon icon={icon} /> : null}
      </Button>
      {preview ? (
        <div className="manga-reader-page-peek-box" hidden={!open}>
          <img src={preview} />
        </div>
      ) : null}
    </>
  );
}
