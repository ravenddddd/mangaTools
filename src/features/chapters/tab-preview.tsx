/** The page-preview button both chapter editors share. */
import { t } from "@/i18n";
import { Icon, solidGlyph } from "@/native/stash";
import { React } from "@/ui/react";
import { takeOver } from "@/features/lightbox/stash/bridge";
import { pageUrl } from "@/features/lightbox/layout/spreads";
import { pageIndexAt } from "./tab-dom";
import type { ChaptersInHand } from "./tab-state";

/**
 * The button that shows the page a number points at, and the box it shows it in.
 *
 * Hovering draws the picture above the place the button is; clicking opens the
 * lightbox at that page — the same call a chapter row makes, and the same page the
 * number means when the form is saved.
 *
 * The box is only built once the pointer reaches the button: one of the two callers
 * is every row of a table that can hold sixty, and none of those should load a
 * picture to be looked at.
 */
export function PagePreview(props: { gallery: ChaptersInHand; value: string }) {
  const [preview, setPreview] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const label = t("mangaReader.pagePeek");
  const icon = solidGlyph("faImage");

  const target = () => {
    const at = pageIndexAt(props.value, props.gallery);
    if (at < 0) return null;
    const page = props.gallery.pages[at];
    return { at, src: page ? pageUrl(page) : "" };
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-secondary btn-sm manga-reader-page-peek"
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
          takeOver({
            images: props.gallery.images,
            totalCount: props.gallery.images.length,
            at: found.at,
          });
        }}
      >
        {icon ? <Icon icon={icon} /> : null}
      </button>
      {preview ? (
        <div className="manga-reader-page-peek-box" hidden={!open}>
          <img src={preview} />
        </div>
      ) : null}
    </>
  );
}
