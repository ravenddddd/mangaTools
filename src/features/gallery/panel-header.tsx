/**
 * The collapsible header shared by the gallery manga panels.
 *
 * @packageDocumentation
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { Button, Icon, solidGlyph } from "@/native/stash";

/**
 * Renders the collapsible header shared by manga panels.
 *
 * @param props - Header props carrying the open state and toggle handler
 * @returns The header element.
 */
export function MangaPanelHeader(props: {
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="collapse-header">
      <Button
        className="minimal collapse-button"
        aria-expanded={props.open}
        onClick={props.onToggle}
      >
        <Icon
          icon={solidGlyph(props.open ? "faChevronDown" : "faChevronRight")}
          fixedWidth
        />
        <span>{t("mangaTools.gallery.panel")}</span>
      </Button>
    </div>
  );
}
