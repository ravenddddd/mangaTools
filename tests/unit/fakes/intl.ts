/**
 * The platform names this suite's tests read, as a stub.
 *
 * The plugin takes language names from `Intl.DisplayNames` instead of carrying
 * a table, so the tests need somewhere for those names to come from. A stub,
 * not the real thing, for the same three reasons the old smoke suite used one:
 * expected strings would otherwise drift with the Node version; the
 * absent-API and throwing paths cannot be provoked from a working
 * implementation; and only a stub can show *which locale list* the plugin
 * asked for — the guarantee that names follow Stash's language setting rather
 * than the browser's.
 *
 * Import this module before the module under test. Installing the stub is a
 * side effect of importing it, and ES module evaluation follows import order,
 * so a test file that lists it first gets a world where `Intl.DisplayNames` is
 * already the stub before the plugin's module body runs.
 *
 * The names are the strings `Intl.DisplayNames` really returns (checked
 * against Node's ICU) wherever the tests assert them; the extra locales exist
 * so the ordering tests have real names to sort in both English and Chinese.
 */

const FAKE_NAMES: {
  [code: string]: { [locale: string]: string };
} = {
  ja: {
    "en-US": "Japanese",
    en: "Japanese",
    "zh-CN": "日语",
    "zh-TW": "日文",
    "ja-JP": "日本語",
    "de-DE": "Japanisch",
  },
  "zh-Hans": {
    "en-US": "Simplified Chinese",
    en: "Simplified Chinese",
    "zh-CN": "简体中文",
    "zh-TW": "簡體中文",
    "ja-JP": "簡体中国語",
    "de-DE": "Chinesisch (vereinfacht)",
  },
  "zh-Hant": {
    "en-US": "Traditional Chinese",
    en: "Traditional Chinese",
    "zh-CN": "繁体中文",
    "zh-TW": "繁體中文",
    "ja-JP": "繁体中国語",
    "de-DE": "Chinesisch (traditionell)",
  },
  en: { "en-US": "English", en: "English", "zh-CN": "英语", "ja-JP": "英語" },
  // Two complete sets, English and Chinese, so the ordering tests have real
  // names to sort in both.
  ko: { "en-US": "Korean", "zh-CN": "韩语" },
  es: { "en-US": "Spanish", "zh-CN": "西班牙语" },
  fr: { "en-US": "French", "zh-CN": "法语" },
  de: { "en-US": "German", "zh-CN": "德语" },
  it: { "en-US": "Italian", "zh-CN": "意大利语" },
  pt: { "en-US": "Portuguese", "zh-CN": "葡萄牙语" },
  ru: { "en-US": "Russian", "zh-CN": "俄语" },
  th: { "en-US": "Thai", "zh-CN": "泰语" },
  vi: { "en-US": "Vietnamese", "zh-CN": "越南语" },
  id: { "en-US": "Indonesian", en: "Indonesian", "zh-CN": "印度尼西亚语" },
  // The one entry that is not a place, and the reason it was chosen: the real
  // engine names it in every language the plugin might be read in.
  zxx: {
    "en-US": "No linguistic content",
    en: "No linguistic content",
    "zh-CN": "无语言内容",
    "zh-TW": "無語言內容",
    "ja-JP": "言語的内容なし",
  },
};

/** Every locale the stub has any data for, so "unsupported" can be modelled */
const FAKE_LOCALES = new Set<string>();
for (const code of Object.keys(FAKE_NAMES)) {
  for (const locale of Object.keys(FAKE_NAMES[code])) FAKE_LOCALES.add(locale);
}

/** Every construction the plugin performed: `{ locales, options }` */
export const displayNamesCalls: {
  locales: string[];
  options: { type: string };
}[] = [];

/** Set by a test to make every construction throw, as a malformed tag would */
export const intlState: { displayNamesThrows: boolean } = {
  displayNamesThrows: false,
};

/** The fake constructor, as the plugin's own type declares it */
export interface FakeDisplayNamesInstance {
  /** The list the plugin asked for, in its own order */
  locales: string[];
  /** The options the plugin passed */
  options: { type: string };
  /** Which of the requested locales the stub would answer in */
  resolvedLocale: string;
  /** A name for a code, or the code itself — as the real implementation does */
  of(code: string): string;
}

/** Builds one; used both as the global and directly by a test that needs one */
export function makeDisplayNames(
  locales: string[],
  options: { type: string }
): FakeDisplayNamesInstance {
  if (intlState.displayNamesThrows) {
    throw new RangeError("malformed language tag");
  }

  const resolvedLocale =
    locales.find((locale) => FAKE_LOCALES.has(locale)) ||
    locales[locales.length - 1];

  displayNamesCalls.push({ locales: locales.slice(), options });

  return {
    locales,
    options,
    resolvedLocale,
    of(code: string) {
      return FAKE_NAMES[code]?.[resolvedLocale] || code;
    },
  };
}

/** The genuine article, kept so the "no DisplayNames" path can be restored */
export const realDisplayNames: unknown = (
  Intl as unknown as { DisplayNames?: unknown }
).DisplayNames;

/** Puts the stub back after a test has taken DisplayNames away */
export function restoreFake(): void {
  (Intl as unknown as { DisplayNames?: unknown }).DisplayNames =
    FakeDisplayNames;
}

/**
 * The constructor handed to the plugin. A plain function so `new` works: the
 * real one is a constructor, and the plugin calls `new ctor(...)`.
 */
export const FakeDisplayNames = function (
  this: FakeDisplayNamesInstance,
  locales: string[],
  options: { type: string }
) {
  Object.assign(this, makeDisplayNames(locales, options));
} as unknown as new (
  locales: string[],
  options: { type: string }
) => FakeDisplayNamesInstance;

restoreFake();
