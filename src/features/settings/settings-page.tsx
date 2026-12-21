/**
 * The plugin's settings page, mounted at the settings route (`route.tsx`).
 * Values read the live settings object and write patches through `saveSettings`;
 * the page waits for the first read before drawing.
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { LOCALES, t } from "@/i18n";
import { useLocale } from "@/ui/use-locale";
import {
  BooleanSetting,
  MultiSelectSetting,
  SelectSetting,
  SettingNote,
  SettingSection,
  SettingSwitch,
  SettingFoldProvider,
} from "./settings-controls";
import { SidebarFiltersSetting } from "./sidebar-filters-setting";
import { ClearFieldsSetting } from "./clear-fields";
import { saveSettings, useGlobalVersion } from "@/core/store";
import { formatLanguageOption } from "@/features/fields/language";
import { fieldLabel } from "@/features/filters/filter-labels";
import { ShopsSetting } from "@/features/shops/shop-editor";
import { IconsSetting } from "@/features/icons/icon-settings";
import {
  settings,
  type PluginSettings,
  type SettingsPatch,
} from "@/core/settings";
import {
  languageOptions,
  localeName,
  parseEnabledLanguages,
  serializeEnabledLanguages,
} from "@/core/languages";
import type { MangaToolsOption } from "@/core/plugin-api";

type BooleanSettingKey = {
  [K in keyof PluginSettings]-?: PluginSettings[K] extends boolean ? K : never;
}[keyof PluginSettings];

const LOCALE_CHOICES = LOCALES.map((code) => ({
  value: code,
  label: localeName(code),
}));

export function MangaToolsSettings() {
  useGlobalVersion();
  const locale = useLocale();

  function persist(patch: SettingsPatch) {
    void saveSettings(patch);
  }

  /** Writes one boolean setting. */
  function writeFlag(key: BooleanSettingKey) {
    return (next: boolean) => persist({ [key]: next } as SettingsPatch);
  }

  // The rows are only meaningful once the stored map has been read; drawing
  // defaults before that would invite a click that can only be refused.
  if (!settings.settingsLoaded) return null;

  const options: MangaToolsOption[] = languageOptions(locale);
  const enabled = settings.enabledLanguages;
  // null (no restriction) renders an empty box whose placeholder reads
  // "All languages", rather than filling the box with every tag. A non-empty
  // selection renders exactly those tags.
  const value = enabled ? options.filter((o) => enabled.has(o.value)) : [];

  const fieldSwitch = (id: string, heading: string, key: BooleanSettingKey) => (
    <BooleanSetting
      id={id}
      heading={heading}
      checked={settings[key]}
      onChange={writeFlag(key)}
    />
  );

  const localeChoices = [
    { value: "", label: t("mangaTools.settings.uiLocale.auto") },
    ...LOCALE_CHOICES,
  ];

  return (
    <SettingFoldProvider>
      <SettingSection heading={t("mangaTools.settings.sections.interface")}>
        <SelectSetting
          id="mangaTools-uiLocale"
          heading={t("mangaTools.settings.uiLocale.heading")}
          subHeading={t("mangaTools.settings.uiLocale.description")}
          value={settings.uiLocale}
          options={localeChoices}
          onChange={(next) => persist({ uiLocale: next })}
        />
      </SettingSection>
      <SettingSection heading={t("mangaTools.settings.sections.reader")}>
        {/* Physical pages changes what a page is, so it lives under the
            lightbox takeover. It is mandatory and drawn as a fixed on switch. */}
        <SettingSwitch
          id="mangaTools-readerTakeover"
          heading={t("mangaTools.settings.readerTakeover.heading")}
          subHeading={
            <>
              {t("mangaTools.settings.readerTakeover.description")}
              <SettingNote>
                {t("mangaTools.settings.readerTakeover.note")}
              </SettingNote>
            </>
          }
          checked={settings.readerTakeover}
          onChange={writeFlag("readerTakeover")}
        >
          <BooleanSetting
            id="mangaTools-physicalPages"
            heading={t("mangaTools.settings.physicalPages.heading")}
            subHeading={
              <>
                {t("mangaTools.settings.physicalPages.description")}
                <SettingNote>
                  {t("mangaTools.settings.physicalPages.note")}
                </SettingNote>
              </>
            }
            checked
            disabled
            onChange={() => undefined}
          />
        </SettingSwitch>
      </SettingSection>

      <SettingSection heading={t("mangaTools.settings.sections.chapters")}>
        <SettingSwitch
          id="mangaTools-manageChapters"
          heading={t("mangaTools.settings.manageChapters.heading")}
          subHeading={
            <>
              {t("mangaTools.settings.manageChapters.description")}
              <SettingNote>
                {t("mangaTools.settings.manageChapters.note")}
              </SettingNote>
            </>
          }
          checked={settings.manageChapters}
          onChange={writeFlag("manageChapters")}
        />
      </SettingSection>

      <SettingSection heading={t("mangaTools.settings.sections.shops")}>
        <SettingSwitch
          id="mangaTools-shopLinks"
          heading={t("mangaTools.settings.shopLinks.heading")}
          subHeading={t("mangaTools.settings.shopLinks.description")}
          checked={settings.shopLinks}
          onChange={writeFlag("shopLinks")}
          leading={
            settings.shopLinks ? <ShopsSetting persist={persist} /> : null
          }
        />
      </SettingSection>

      <SettingSection heading={t("mangaTools.settings.sections.fields")}>
        <SettingSwitch
          id="mangaTools-fields"
          heading={t("mangaTools.settings.fields.heading")}
          subHeading={t("mangaTools.settings.fields.description")}
          checked={settings.fields}
          onChange={writeFlag("fields")}
        >
          <SettingSwitch
            id="mangaTools-fieldLanguage"
            heading={fieldLabel()}
            checked={settings.fieldLanguage}
            onChange={writeFlag("fieldLanguage")}
          >
            <MultiSelectSetting
              heading={t("mangaTools.settings.enabledLanguages.heading")}
              subHeading={t("mangaTools.settings.enabledLanguages.description")}
              placeholder={t(
                "mangaTools.settings.enabledLanguages.placeholder"
              )}
              value={value}
              options={options}
              formatOptionLabel={formatLanguageOption}
              onChange={(selected) => {
                const codes = (selected || []).map((o) => o.value);
                persist({
                  enabledLanguages: parseEnabledLanguages(
                    serializeEnabledLanguages(codes)
                  ),
                });
              }}
            />

            <BooleanSetting
              id="mangaTools-showFlags"
              heading={t("mangaTools.settings.showFlags.heading")}
              subHeading={t("mangaTools.settings.showFlags.description")}
              checked={settings.showFlags}
              onChange={writeFlag("showFlags")}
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
              onChange={writeFlag("showCoverBadge")}
            />
          </SettingSwitch>

          {fieldSwitch(
            "mangaTools-fieldCensorship",
            t("mangaTools.censorship.heading"),
            "fieldCensorship"
          )}

          {/* Only the edit form's translation group picker uses this order. */}
          <SettingSwitch
            id="mangaTools-fieldTranslationGroup"
            heading={t("mangaTools.translationGroup.heading")}
            checked={settings.fieldTranslationGroup}
            onChange={writeFlag("fieldTranslationGroup")}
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
              onChange={(next: string) =>
                persist({ groupOrder: next === "use" ? "use" : "name" })
              }
            />
          </SettingSwitch>

          {fieldSwitch(
            "mangaTools-fieldOriginal",
            t("mangaTools.original.heading"),
            "fieldOriginal"
          )}

          {/* Under the fields switch because it only applies while fields are on. */}
          <SidebarFiltersSetting persist={persist} />
        </SettingSwitch>
      </SettingSection>

      <SettingSection heading={t("mangaTools.settings.display.heading")}>
        {/* Display settings stay visible when custom fields are off. */}
        <BooleanSetting
          id="mangaTools-openDetailsBlock"
          heading={t("mangaTools.settings.openDetailsBlock.heading")}
          checked={settings.openDetailsBlock}
          onChange={writeFlag("openDetailsBlock")}
        />
        <BooleanSetting
          id="mangaTools-openEditBlock"
          heading={t("mangaTools.settings.openEditBlock.heading")}
          checked={settings.openEditBlock}
          onChange={writeFlag("openEditBlock")}
        />
        <BooleanSetting
          id="mangaTools-hidePerformers"
          heading={t("mangaTools.settings.hidePerformers.heading")}
          subHeading={t("mangaTools.settings.hidePerformers.description")}
          checked={settings.hidePerformers}
          onChange={writeFlag("hidePerformers")}
        />
      </SettingSection>

      <SettingSection heading={t("mangaTools.settings.sections.mark")}>
        <BooleanSetting
          id="mangaTools-confirmUnmark"
          heading={t("mangaTools.settings.confirmUnmark.heading")}
          checked={settings.confirmUnmark}
          onChange={writeFlag("confirmUnmark")}
        />
        <BooleanSetting
          id="mangaTools-deleteOnUnmark"
          heading={t("mangaTools.settings.deleteOnUnmark.heading")}
          subHeading={t("mangaTools.settings.deleteOnUnmark.description")}
          checked={settings.deleteOnUnmark}
          onChange={writeFlag("deleteOnUnmark")}
        />
        <BooleanSetting
          id="mangaTools-coverIcon"
          heading={t("mangaTools.settings.coverIcon.heading")}
          help={{
            text: t("mangaTools.settings.coverIcon.help"),
            example: "mark",
          }}
          checked={settings.coverIcon}
          onChange={writeFlag("coverIcon")}
        />

        {/* Icons sit with the mark: the dialog edits all of them together. */}
        <IconsSetting persist={persist} />
      </SettingSection>

      {/* Maintenance is last and only queues a task. */}
      <SettingSection heading={t("mangaTools.settings.sections.maintenance")}>
        <ClearFieldsSetting />
      </SettingSection>
    </SettingFoldProvider>
  );
}
