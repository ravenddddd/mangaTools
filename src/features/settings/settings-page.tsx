/**
 * The plugin's settings UI, rendered in place of the stock per-setting input
 * (see the PluginSettings patch in manage.tsx).
 *
 * The stock UI can only render STRING/NUMBER/BOOLEAN settings one input each,
 * so "which languages are enabled" would otherwise be a comma-separated text
 * box. This renders a multiselect of flag + localised name instead, writing
 * the same comma-separated value.
 *
 * It reads settings.enabledLanguages (kept fresh by refreshSettings) and writes it
 * back through configurePlugin, which replaces the plugin's whole settings
 * map — with a single setting, that map is just { enabledLanguages }.
 */
import { t } from "@/i18n";
import { ChapterImportSetting } from "./chapter-import";
import {
  BooleanSetting,
  SelectSetting,
  SettingSwitch,
  SettingsGroup,
  SettingsNote,
  SettingsSection,
} from "./settings-controls";
import { SidebarFiltersSetting } from "./sidebar-filters-setting";
import { ClearFieldsSetting } from "./clear-fields";
import { emit, saveSettings, useGlobalVersion } from "@/core/store";
import {
  formatLanguageOption,
  resolveSelect,
} from "@/features/fields/fields-ui";
import { fieldLabel } from "@/features/filters/filter-model";
import { ShopsSetting } from "@/features/shops/shop-editor";
import { IconsSetting } from "@/features/icons/icon-settings";
import { requirePluginApi } from "@/core/plugin-api";
import { useIntl } from "@/native/stash";
import { settings } from "@/core/settings";
import {
  languageOptions,
  parseEnabledLanguages,
  serializeEnabledLanguages,
} from "@/core/languages";
import type { MangaToolsGroupOrder, MangaToolsOption } from "@/core/plugin-api";

const PluginApi = requirePluginApi();

// Must stay: the classic JSX transform compiles every element to
// React.createElement, which resolves to this binding. Every use of it in this
// module is the JSX below, so the linter cannot see it — it reads as unused even
// though the transform emits a reference to it, and renaming it to `_React` (which
// is what the linter's own fix does) makes the emitted JSX look for a global.
// biome-ignore lint/correctness/noUnusedVariables: used by the JSX below, via the classic transform
const React = PluginApi.React;

export function MangaToolsSettings() {
  useGlobalVersion();

  const intl = useIntl();
  const Select = resolveSelect();

  /**
   * Writes every setting at once — see `saveSettings`, which is where the map is built
   * and which is also what the reading half's own writes go through. It is not the
   * settings *page*'s map: the reader's settings are on it too, and a page that saved
   * only its own would take them with it.
   */
  function persist() {
    saveSettings();
  }

  /**
   * What every switch on this page does: the new value into the live namespace
   * first — so the page, and every other surface reading it, redraws in the same
   * pass — and then the whole map to Stash.
   */
  function writeFlag(into: (next: boolean) => void) {
    return (next: boolean) => {
      into(next);
      emit();
      persist();
    };
  }

  /** The same for the one setting that is a choice rather than a switch. */
  function writeOrder(into: (next: MangaToolsGroupOrder) => void) {
    return (next: string) => {
      into(next === "use" ? "use" : "name");
      emit();
      persist();
    };
  }

  const options: MangaToolsOption[] = languageOptions(intl.locale);
  const enabled = settings.enabledLanguages;
  // null (no restriction) renders an empty box whose placeholder reads
  // "All languages", rather than filling the box with every tag. A non-empty
  // selection renders exactly those tags.
  const value = enabled ? options.filter((o) => enabled?.has(o.value)) : [];

  if (!Select) return null;

  // No description on a field's own switch: heading and switch is the whole of
  // what it has to say, and what turning one off does — including that the values
  // stay on the galleries — is said once, on the master switch above.
  const field = (
    id: string,
    heading: string,
    showing: () => boolean,
    set: (next: boolean) => void
  ) => (
    <BooleanSetting
      id={id}
      heading={heading}
      checked={showing()}
      onChange={writeFlag(set)}
    />
  );

  return (
    <>
      <SettingsSection heading={t("mangaTools.settings.sections.reader")}>
        {/* One child: physical pages. It changes what a page *is* — a file
          occurrence instead of an image — and it only has anywhere to be read
          while this half draws the lightbox, which is why it is here and not
          beside the chapters tab. The stored value is kept when this row is off,
          so turning this back on restores it; the mode itself is off while the
          lightbox is Stash's own (see physicalPageMode).
          Where the lightbox's own reading settings live is the second half of the
          description, set off as a note — see the lightbox's own note string,
          which says "not here" and would otherwise have been a line of grey
          prose. */}
        <SettingSwitch
          id="mangaTools-readerTakeover"
          heading={t("mangaTools.settings.readerTakeover.heading")}
          subHeading={
            <>
              {t("mangaTools.settings.readerTakeover.description")}
              <SettingsNote>
                {t("mangaTools.settings.readerTakeover.note")}
              </SettingsNote>
            </>
          }
          checked={settings.readerTakeover}
          onChange={writeFlag((next) => {
            settings.readerTakeover = next;
          })}
        >
          <SettingSwitch
            id="mangaTools-physicalPages"
            heading={t("mangaTools.settings.physicalPages.heading")}
            subHeading={
              <>
                {t("mangaTools.settings.physicalPages.description")}
                <SettingsNote>
                  {t("mangaTools.settings.physicalPages.note")}
                </SettingsNote>
              </>
            }
            checked={settings.physicalPages}
            onChange={writeFlag((next) => {
              settings.physicalPages = next;
            })}
          />
        </SettingSwitch>
      </SettingsSection>

      <SettingsSection heading={t("mangaTools.settings.sections.chapters")}>
        {/* No children, and a boxed note inside the description — the same shape as
          the lightbox above, because it is the same kind of sentence: what this
          row is about, said in one more line. What it used to be was a row of its
          own under the switch, with `role="alert"` on it, which is a role for a
          message that appears in response to something rather than for a sentence
          that is always part of the row. */}
        <SettingSwitch
          id="mangaTools-manageChapters"
          heading={t("mangaTools.settings.manageChapters.heading")}
          subHeading={
            <>
              {t("mangaTools.settings.manageChapters.description")}
              <SettingsNote>
                {t("mangaTools.settings.manageChapters.note")}
              </SettingsNote>
            </>
          }
          checked={settings.manageChapters}
          onChange={writeFlag((next) => {
            settings.manageChapters = next;
          })}
        />
        <ChapterImportSetting />
      </SettingsSection>

      <SettingsSection heading={t("mangaTools.settings.sections.shops")}>
        {/* One row under the switch: the list itself, with the dialog behind it.
          No style to choose — one icon per shop is both the edit form's square
          head and the manga-info badge. */}
        <SettingSwitch
          id="mangaTools-shopLinks"
          heading={t("mangaTools.settings.shopLinks.heading")}
          subHeading={t("mangaTools.settings.shopLinks.description")}
          checked={settings.shopLinks}
          onChange={writeFlag((next) => {
            settings.shopLinks = next;
          })}
        >
          <ShopsSetting persist={persist} />
        </SettingSwitch>
      </SettingsSection>

      <SettingsSection heading={t("mangaTools.settings.sections.fields")}>
        <SettingSwitch
          id="mangaTools-fields"
          heading={t("mangaTools.settings.fields.heading")}
          subHeading={t("mangaTools.settings.fields.description")}
          checked={settings.fields}
          onChange={writeFlag((next) => {
            settings.fields = next;
          })}
        >
          <SettingSwitch
            id="mangaTools-fieldLanguage"
            heading={fieldLabel()}
            checked={settings.fieldLanguage}
            onChange={writeFlag((next) => {
              settings.fieldLanguage = next;
            })}
          >
            <div className="setting manga-tools-settings">
              <div className="manga-tools-settings-block">
                <h3>{t("mangaTools.settings.enabledLanguages.heading")}</h3>
                <div className="sub-heading">
                  {t("mangaTools.settings.enabledLanguages.description")}
                </div>
                <div className="manga-tools-settings-control">
                  <Select
                    className="manga-tools-settings-select"
                    classNamePrefix="react-select"
                    isMulti
                    isClearable
                    // Flip the menu above the control when there is not enough room
                    // below (the plugin is usually the last entry on the page).
                    menuPlacement="auto"
                    placeholder={t(
                      "mangaTools.settings.enabledLanguages.placeholder"
                    )}
                    value={value}
                    options={options}
                    formatOptionLabel={formatLanguageOption}
                    components={{ IndicatorSeparator: () => null }}
                    onChange={(selected: MangaToolsOption[] | null) => {
                      const codes = (selected || []).map((o) => o.value);

                      // Reflect the change immediately (the dropdown and this UI
                      // both read settings.enabledLanguages), then persist it.
                      settings.enabledLanguages = parseEnabledLanguages(
                        serializeEnabledLanguages(codes)
                      );
                      emit();
                      persist();
                    }}
                  />
                </div>
              </div>
            </div>

            <BooleanSetting
              id="mangaTools-showFlags"
              heading={t("mangaTools.settings.showFlags.heading")}
              subHeading={t("mangaTools.settings.showFlags.description")}
              checked={settings.showFlags}
              onChange={writeFlag((next) => {
                settings.showFlags = next;
              })}
            />

            <BooleanSetting
              id="mangaTools-showCoverBadge"
              heading={t("mangaTools.settings.showCoverBadge.heading")}
              subHeading={t("mangaTools.settings.showCoverBadge.description")}
              help={{
                text: t("mangaTools.settings.showCoverBadge.help"),
                example: "badge",
              }}
              checked={settings.showCoverBadge}
              onChange={writeFlag((next) => {
                settings.showCoverBadge = next;
              })}
            />
          </SettingSwitch>

          {field(
            "mangaTools-fieldCensorship",
            t("mangaTools.censorship.heading"),
            () => settings.fieldCensorship,
            (next) => {
              settings.fieldCensorship = next;
            }
          )}

          {/* The translation group's own switch owns one row under it: the order its
            list is offered in. Only this field asks the question — the bulk row and
            the sidebar's candidates are lists to find a name in, not lists to pick
            one from, and they keep the name order. */}
          <SettingSwitch
            id="mangaTools-fieldTranslationGroup"
            heading={t("mangaTools.translationGroup.heading")}
            checked={settings.fieldTranslationGroup}
            onChange={writeFlag((next) => {
              settings.fieldTranslationGroup = next;
            })}
          >
            <SelectSetting
              id="mangaTools-groupOrder"
              heading={t("mangaTools.settings.groupOrder.heading")}
              subHeading={t("mangaTools.settings.groupOrder.description")}
              value={settings.groupOrder}
              options={[
                {
                  value: "name",
                  label: t("mangaTools.settings.groupOrder.name"),
                },
                {
                  value: "use",
                  label: t("mangaTools.settings.groupOrder.use"),
                },
              ]}
              onChange={writeOrder((next) => {
                settings.groupOrder = next;
              })}
            />
          </SettingSwitch>

          {field(
            "mangaTools-fieldOriginal",
            // The field's own name, not the raw state's: this switch turns the
            // field on and off, and "Raw" is the name of one of its two values — the
            // field itself is what the filter's heading and the clear-fields row
            // call it.
            t("mangaTools.original.heading"),
            () => settings.fieldOriginal,
            (next) => {
              settings.fieldOriginal = next;
            }
          )}

          {/* Four rows that are not fields: they decide how the manga blocks are
            shown — and, for the last of them, what happens to a field that is off — so
            they belong to the feature rather than to any one field, and they get a
            heading instead of a switch to say so — the same kind of group as the
            mark's.

            The first two have no description, which is not an oversight: the heading
            already says what the switch does ("start expanded", "start expanded"), and
            a sentence restating it was a line of grey prose under every row. The
            wording that *was* there — that this decides the state a block opens in and
            not whether it can be opened — is in the README, where a reader who wants
            to know it will look. */}
          <SettingsGroup heading={t("mangaTools.settings.display.heading")}>
            <BooleanSetting
              id="mangaTools-openDetailsBlock"
              heading={t("mangaTools.settings.openDetailsBlock.heading")}
              checked={settings.openDetailsBlock}
              onChange={writeFlag((next) => {
                settings.openDetailsBlock = next;
              })}
            />
            <BooleanSetting
              id="mangaTools-openEditBlock"
              heading={t("mangaTools.settings.openEditBlock.heading")}
              checked={settings.openEditBlock}
              onChange={writeFlag((next) => {
                settings.openEditBlock = next;
              })}
            />
            <BooleanSetting
              id="mangaTools-hidePerformers"
              heading={t("mangaTools.settings.hidePerformers.heading")}
              subHeading={t("mangaTools.settings.hidePerformers.description")}
              checked={settings.hidePerformers}
              onChange={writeFlag((next) => {
                settings.hidePerformers = next;
              })}
            />
            {/* The one row here whose subject is a field that is *off* — see
              showDisabledFields in plugin-api.ts, and the two patches where it decides
              whether a key is lifted out of Stash's own rows. Its note is the second
              half of that: this is about the disabled ones and nothing else. */}
            <BooleanSetting
              id="mangaTools-showDisabledFields"
              heading={t("mangaTools.settings.showDisabledFields.heading")}
              subHeading={
                <>
                  {t("mangaTools.settings.showDisabledFields.description")}
                  <SettingsNote>
                    {t("mangaTools.settings.showDisabledFields.note")}
                  </SettingsNote>
                </>
              }
              checked={settings.showDisabledFields}
              onChange={writeFlag((next) => {
                settings.showDisabledFields = next;
              })}
            />

            <SidebarFiltersSetting persist={persist} />
          </SettingsGroup>
        </SettingSwitch>
      </SettingsSection>

      <SettingsSection heading={t("mangaTools.settings.sections.mark")}>
        {/* No switch: these three are not one feature, they are three answers about
          the mark, and they are deliberately siblings — the pair that is easy to
          mistake for a parent and its child especially.

          They are a heading rather than a switch, because there is no feature to
          own them: see SettingsGroup.

          Two of the three have no description: "ask before unmarking" and "the mark on
          a cover" are the whole of what their headings say, and the sentences that
          were under them said it again at length. Only the one that does something
          with the gallery's own values keeps a sentence — what it clears, and what it
          keeps. */}
        <SettingsGroup heading={t("mangaTools.settings.mark.heading")}>
          <BooleanSetting
            id="mangaTools-confirmUnmark"
            heading={t("mangaTools.settings.confirmUnmark.heading")}
            checked={settings.confirmUnmark}
            onChange={writeFlag((next) => {
              settings.confirmUnmark = next;
            })}
          />
          <BooleanSetting
            id="mangaTools-deleteOnUnmark"
            heading={t("mangaTools.settings.deleteOnUnmark.heading")}
            subHeading={t("mangaTools.settings.deleteOnUnmark.description")}
            checked={settings.deleteOnUnmark}
            onChange={writeFlag((next) => {
              settings.deleteOnUnmark = next;
            })}
          />
          <BooleanSetting
            id="mangaTools-coverIcon"
            heading={t("mangaTools.settings.coverIcon.heading")}
            help={{
              text: t("mangaTools.settings.coverIcon.help"),
              example: "mark",
            }}
            checked={settings.coverIcon}
            onChange={writeFlag((next) => {
              settings.coverIcon = next;
            })}
          />
        </SettingsGroup>

        {/* Icons are drawn with the mark, in the same section: the dialog edits the
          mark and the three field icons together, so it is the same question —
          what this plugin's symbols look like — and a heading above a row that
          already says "Icons" would be one layer more than the thing has. */}
        <IconsSetting persist={persist} />
      </SettingsSection>

      {/* Last on the page: it is not part of how the plugin behaves, it is what to
          do with its data on the way out. The row only queues a task — see
          clear-fields.tsx for why that is a task and not a loop here. */}
      <SettingsSection heading={t("mangaTools.settings.sections.maintenance")}>
        <ClearFieldsSetting />
      </SettingsSection>
    </>
  );
}
