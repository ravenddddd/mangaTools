/**
 * The shop editor's draft rows and validation messages.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import {
  compilePattern,
  domainOwner,
  domainsOverlap,
  isValidHost,
  nameTaken,
  normalizeDomain,
  type Shop,
} from "./shop-model";

/**
 * A draft nobody else holds: the dialog edits this, and Cancel throws it away.
 *
 * @param shops - The configured shops to copy
 * @returns A new array of copied shops
 */
export function draftOf(shops: Shop[]): Shop[] {
  return shops.map((shop) => ({
    name: shop.name,
    icon: shop.icon,
    domains: shop.domains.slice(),
    regexes: shop.regexes.slice(),
  }));
}

/** One row's messages, by where they are shown. "" means "nothing to say". */
export interface RowIssues {
  /** Under the name field */
  name: string;
  /** Under the domain list, when it is empty */
  domains: string;
  /** Per domain row */
  domainAt: string[];
  /** Per pattern row */
  regexAt: string[];
}

/**
 * The messages one row would show, all of them — what is *displayed* is gated.
 *
 * @param shops - Every draft shop, for duplicate and overlap checks
 * @param index - The row being validated
 * @param locale - The locale to translate the messages into
 * @returns The row's messages, keyed by where they are shown
 */
export function issuesOf(
  shops: Shop[],
  index: number,
  locale: string
): RowIssues {
  const shop = shops[index];
  const taken = shop ? nameTaken(shops, shop.name, index) : false;

  const issues: RowIssues = {
    name: !shop?.name.trim()
      ? t("mangaTools.shopLinks.name.required", undefined, locale)
      : taken
        ? t("mangaTools.shopLinks.name.taken", undefined, locale)
        : "",
    domains:
      !shop || shop.domains.length === 0
        ? t("mangaTools.shopLinks.domains.required", undefined, locale)
        : "",
    domainAt: [],
    regexAt: [],
  };

  if (shop) {
    const seen: string[] = [];
    issues.domainAt = shop.domains.map((domain) => {
      const wanted = normalizeDomain(domain);
      if (!isValidHost(wanted)) {
        return t("mangaTools.shopLinks.domains.invalid", undefined, locale);
      }
      const duplicate = seen.some((owned) => domainsOverlap(wanted, owned));
      if (!duplicate) seen.push(wanted);
      const owner = duplicate ? null : domainOwner(shops, wanted, index);
      if (!duplicate && !owner) return "";
      return t(
        "mangaTools.shopLinks.domains.taken",
        { name: duplicate ? shop.name : owner?.name || "" },
        locale
      );
    });
    issues.regexAt = shop.regexes.map((source) =>
      source.trim() !== "" && !compilePattern(source)
        ? t("mangaTools.shopLinks.codes.invalid", undefined, locale)
        : ""
    );
  }

  return issues;
}

/**
 * Whether a draft row has any validation message.
 *
 * @param issues - The row's messages, as returned by issuesOf
 * @returns Whether any message on the row is non-empty
 */
export function rowHasIssues(issues: RowIssues): boolean {
  return (
    issues.name !== "" ||
    issues.domains !== "" ||
    issues.domainAt.some((message) => message !== "") ||
    issues.regexAt.some((message) => message !== "")
  );
}

/** One row of the draft: a stable id, and the shop being edited. */
export interface DraftRow {
  /** Stable row id for list keys, never shown. */
  id: string;
  /** Draft copy of the shop being edited. */
  shop: Shop;
}

/** Ids are compared and never shown; a counter is enough. */
let rowSeq = 0;

/**
 * Allocates the next stable draft row id.
 *
 * @returns The next unique draft row id
 */
export function nextRowId(): string {
  rowSeq += 1;
  return "shop-" + rowSeq;
}

/**
 * A draft row holding a copy of `shop`, so the list can be edited safely.
 *
 * @param shop - The shop to copy into the new row
 * @returns A new draft row with a fresh id and a copy of the shop
 */
export function rowOf(shop: Shop): DraftRow {
  return { id: nextRowId(), shop: draftOf([shop])[0] };
}
