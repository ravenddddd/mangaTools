/**
 * The plugin's settings page, mounted at the settings route (`route.tsx`).
 * Values read the live settings object and write patches through `saveSettings`;
 * the page waits for the first read before drawing.
 *
 * @packageDocumentation
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { LOCALES, t } from "@/i18n";
import { useLocale } from "@/ui/use-locale";
import {
  BooleanSetting,
  MultiSelectSetting,
  SelectSetting,
  SettingGroup,
  SettingNote,
  SettingSection,
  SettingSwitch,
  SettingFoldProvider,
} from "./settings-controls";
import { SidebarFiltersSetting } from "./sidebar-filters-setting";
import { ClearFieldsSetting } from "./clear-fields";
import { PythonGuard } from "./python-guard";
import { StashVersionGuard } from "./stash-version-guard";
import { isBackendPaused } from "@/core/backend-health";
import { isStashVersionPaused } from "@/core/stash-version-health";
import { useBackendHealth, useStashVersionHealth } from "@/ui/health-hooks";
import { saveSettings, useGlobalVersion } from "@/core/store";
import { formatLanguageOption } from "@/features/fields/language";
import { fieldLabel } from "@/features/filters/filter-labels";
import { ShopsSetting } from "@/features/shops/shop-editor";
import { IconsSetting } from "@/features/icons/icon-settings";
import {
  parseReaderTakeover,
  parseSettingEnum,
  settings,
  settingValues,
  type GalleryLoadingMode,
  type GroupOrder,
  type HideFileGalleryTabsMode,
  type PluginSettings,
  type SettingsPatch,
} from "@/core/settings";
import {
  languageOptions,
  localeName,
  parseEnabledLanguages,
  serializeEnabledLanguages,
} from "@/core/fields/languages";
import type { MangaToolsOption } from "@/core/plugin-api";

type BooleanSettingKey = {
  [K in keyof PluginSettings]-?: PluginSettings[K] extends boolean ? K : never;
}[keyof PluginSettings];

const LOCALE_CHOICES = LOCALES.map((code) => ({
  value: code,
  label: localeName(code),
}));

function enumOptions(
  key:
    | "galleryLoading"
    | "groupOrder"
    | "hideFileGalleryTabs"
    | "readerTakeover",
  labelPrefix: string
): { value: string; label: string }[] {
  return settingValues(key).map((value) => ({
    value,
    label: t(labelPrefix + "." + value),
  }));
}

/**
 * Renders the plugin's settings page.
 *
 * @returns The settings page, or null until the stored settings have loaded.
 */
export function MangaToolsSettings() {
  useGlobalVersion();
  const locale = useLocale();
  const health = useBackendHealth();
  const stashVersion = useStashVersionHealth();

  const persist = saveSettings;

  if (isStashVersionPaused(stashVersion)) {
    return <StashVersionGuard health={stashVersion} />;
  }
  if (isBackendPaused(health)) {
    return <PythonGuard health={health} />;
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
    { value: "", label: t("mangaTools.settings.interface.language.auto") },
    ...LOCALE_CHOICES,
  ];

  return (
    <SettingFoldProvider>
      <SettingSection heading={t("mangaTools.settings.section.interface")}>
        <SelectSetting
          id="mangaTools-uiLocale"
          heading={t("mangaTools.settings.interface.language")}
          subHeading={t("mangaTools.settings.interface.language.hint")}
          value={settings.uiLocale}
          options={localeChoices}
          onChange={(next) => persist({ uiLocale: next })}
        />
        <IconsSetting persist={persist} />
        <BooleanSetting
          id="mangaTools-openDetailsBlock"
          heading={t("mangaTools.settings.interface.openDetailsBlock")}
          checked={settings.openDetailsBlock}
          onChange={writeFlag("openDetailsBlock")}
        />
        <BooleanSetting
          id="mangaTools-openEditBlock"
          heading={t("mangaTools.settings.interface.openEditBlock")}
          checked={settings.openEditBlock}
          onChange={writeFlag("openEditBlock")}
        />
        <BooleanSetting
          id="mangaTools-hidePerformers"
          heading={t("mangaTools.settings.interface.hidePerformers")}
          subHeading={t("mangaTools.settings.interface.hidePerformers.hint")}
          checked={settings.hidePerformers}
          onChange={writeFlag("hidePerformers")}
        />
        <SelectSetting
          id="mangaTools-hideFileGalleryTabs"
          heading={t("mangaTools.settings.interface.hideFileGalleryTabs")}
          subHeading={t(
            "mangaTools.settings.interface.hideFileGalleryTabs.hint"
          )}
          value={settings.hideFileGalleryTabs}
          options={enumOptions(
            "hideFileGalleryTabs",
            "mangaTools.settings.common.options"
          )}
          onChange={(next: string) =>
            persist({
              hideFileGalleryTabs: parseSettingEnum(
                "hideFileGalleryTabs",
                next
              ) as HideFileGalleryTabsMode,
            })
          }
        />
      </SettingSection>

      <SettingSection heading={t("mangaTools.settings.section.fields")}>
        <SettingGroup
          id="mangaTools-mark"
          heading={t("mangaTools.fields.manga")}
        >
          <BooleanSetting
            id="mangaTools-confirmUnmark"
            heading={t("mangaTools.settings.fields.manga.confirmUnmark")}
            checked={settings.confirmUnmark}
            onChange={writeFlag("confirmUnmark")}
          />
          <BooleanSetting
            id="mangaTools-deleteOnUnmark"
            heading={t("mangaTools.settings.fields.manga.deleteOnUnmark")}
            subHeading={t(
              "mangaTools.settings.fields.manga.deleteOnUnmark.hint"
            )}
            checked={settings.deleteOnUnmark}
            onChange={writeFlag("deleteOnUnmark")}
          />
          <BooleanSetting
            id="mangaTools-coverIcon"
            heading={t("mangaTools.settings.fields.manga.coverIcon")}
            help={{
              text: t("mangaTools.settings.fields.manga.coverIcon.help"),
              example: "mark",
            }}
            checked={settings.coverIcon}
            onChange={writeFlag("coverIcon")}
          />
        </SettingGroup>

        <SettingSwitch
          id="mangaTools-fields"
          heading={t("mangaTools.settings.fields")}
          subHeading={t("mangaTools.settings.fields.hint")}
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
              heading={t(
                "mangaTools.settings.fields.language.enabledLanguages"
              )}
              subHeading={t(
                "mangaTools.settings.fields.language.enabledLanguages.hint"
              )}
              placeholder={t(
                "mangaTools.settings.fields.language.enabledLanguages.placeholder"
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
              heading={t("mangaTools.settings.fields.language.showFlags")}
              subHeading={t(
                "mangaTools.settings.fields.language.showFlags.hint"
              )}
              checked={settings.showFlags}
              onChange={writeFlag("showFlags")}
            />

            <BooleanSetting
              id="mangaTools-showCoverBadge"
              heading={t("mangaTools.settings.fields.language.showCoverBadge")}
              subHeading={t(
                "mangaTools.settings.fields.language.showCoverBadge.hint"
              )}
              help={{
                text: t(
                  "mangaTools.settings.fields.language.showCoverBadge.help"
                ),
                example: "badge",
              }}
              checked={settings.showCoverBadge}
              onChange={writeFlag("showCoverBadge")}
            />
          </SettingSwitch>

          {fieldSwitch(
            "mangaTools-fieldCensorship",
            t("mangaTools.fields.censorship"),
            "fieldCensorship"
          )}

          {/* Only the edit form's translation group picker uses this order. */}
          <SettingSwitch
            id="mangaTools-fieldTranslationGroup"
            heading={t("mangaTools.fields.translationGroup")}
            checked={settings.fieldTranslationGroup}
            onChange={writeFlag("fieldTranslationGroup")}
          >
            <SelectSetting
              id="mangaTools-groupOrder"
              heading={t(
                "mangaTools.settings.fields.translationGroup.groupOrder"
              )}
              subHeading={t(
                "mangaTools.settings.fields.translationGroup.groupOrder.hint"
              )}
              value={settings.groupOrder}
              options={enumOptions(
                "groupOrder",
                "mangaTools.settings.fields.translationGroup.groupOrder"
              )}
              onChange={(next: string) =>
                persist({
                  groupOrder: parseSettingEnum(
                    "groupOrder",
                    next
                  ) as GroupOrder,
                })
              }
            />
          </SettingSwitch>

          {fieldSwitch(
            "mangaTools-fieldOriginal",
            t("mangaTools.fields.original"),
            "fieldOriginal"
          )}

          {/* Under the fields switch because it only applies while fields are on. */}
          <SidebarFiltersSetting persist={persist} />
        </SettingSwitch>

        <SettingSwitch
          id="mangaTools-shopLinks"
          heading={t("mangaTools.settings.fields.shopLinks")}
          subHeading={t("mangaTools.settings.fields.shopLinks.hint")}
          checked={settings.shopLinks}
          onChange={writeFlag("shopLinks")}
          leading={
            settings.shopLinks ? <ShopsSetting persist={persist} /> : null
          }
        />
      </SettingSection>

      <SettingSection heading={t("mangaTools.settings.section.reader")}>
        <SelectSetting
          id="mangaTools-readerTakeover"
          heading={t("mangaTools.settings.reader.readerTakeover")}
          subHeading={
            <>
              {t("mangaTools.settings.reader.readerTakeover.hint")}
              <SettingNote>
                {t("mangaTools.settings.reader.readerTakeover.note")}
              </SettingNote>
            </>
          }
          value={settings.readerTakeover}
          options={enumOptions(
            "readerTakeover",
            "mangaTools.settings.common.options"
          )}
          onChange={(next: string) =>
            persist({ readerTakeover: parseReaderTakeover(next) })
          }
          active={settings.readerTakeover !== "off"}
        >
          <SelectSetting
            id="mangaTools-galleryLoading"
            heading={t("mangaTools.settings.reader.galleryLoading")}
            subHeading={
              <>
                {t("mangaTools.settings.reader.galleryLoading.hint")}
                <SettingNote>
                  {t("mangaTools.settings.reader.galleryLoading.note")}
                </SettingNote>
              </>
            }
            value={settings.galleryLoading}
            options={enumOptions(
              "galleryLoading",
              "mangaTools.settings.reader.galleryLoading.options"
            )}
            onChange={(next: string) =>
              persist({ galleryLoading: next as GalleryLoadingMode })
            }
          />
          <SettingSwitch
            id="mangaTools-syncListPage"
            heading={t("mangaTools.settings.reader.syncListPage")}
            subHeading={t("mangaTools.settings.reader.syncListPage.hint")}
            checked={settings.syncListPage}
            onChange={writeFlag("syncListPage")}
          />
          <SettingSwitch
            id="mangaTools-manageChapters"
            heading={t("mangaTools.settings.reader.manageChapters")}
            subHeading={
              <>
                {t("mangaTools.settings.reader.manageChapters.hint")}
                <SettingNote>
                  {t("mangaTools.settings.reader.manageChapters.note")}
                </SettingNote>
              </>
            }
            checked={settings.manageChapters}
            onChange={writeFlag("manageChapters")}
          >
            {/* Physical pages changes what a page is, so it lives under chapter
                management. It is mandatory while chapters are managed and drawn
                as a fixed on switch. */}
            <BooleanSetting
              id="mangaTools-physicalPages"
              heading={t("mangaTools.settings.reader.physicalPages")}
              subHeading={
                <>
                  {t("mangaTools.settings.reader.physicalPages.hint")}
                  <SettingNote>
                    {t("mangaTools.settings.reader.physicalPages.note")}
                  </SettingNote>
                </>
              }
              checked
              disabled
              onChange={() => undefined}
            />
          </SettingSwitch>
        </SelectSetting>
      </SettingSection>

      {/* Maintenance is last and only queues a task. */}
      <SettingSection heading={t("mangaTools.settings.section.maintenance")}>
        <ClearFieldsSetting />
      </SettingSection>
    </SettingFoldProvider>
  );
}
