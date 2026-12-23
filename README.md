# Manga Tools

One Stash plugin for managing a manga library and reading it. It adds manga
fields, shop links and chapter tools to Stash's gallery surfaces, and replaces
the lightbox for marked galleries with a configurable single-page, double-page
or continuous-scroll reader.

It does not modify Stash core code. Everything goes through the UI plugin API,
so Stash upgrades do not produce merge conflicts.

## What it does

- **Manga fields.** Mark galleries as manga and record their language,
  censorship, translation group and original-text (raw) state. The fields are
  available on the gallery edit page, the details panel and the bulk edit
  dialog, with a language badge and manga mark on gallery cards and a
  language filter in the gallery-list sidebar.
- **Shop links.** Recognise supported shop URLs on a gallery, show them as
  badges with their product code, and manage the recognised shop list.
- **Reader.** For galleries marked as manga, replace Stash's lightbox with a
  reader offering single-page, double-page and continuous-scroll modes,
  configurable fade/slide/page-turn animations, a progress bar with chapter
  marks, keyboard, wheel and touch controls, and settings stored on the server
  per reading mode.
- **Chapters.** Take over the Chapters tab to create, rename, move, delete and
  bulk-create chapters. Chapters are stored in the plugin's own custom field
  and never modify Stash's chapter rows. Stash's existing chapters are read as
  a fallback until the first edit writes the plugin's own list.
- **Physical pages.** Read galleries by the files they actually contain, so
  repeated content appears as separate pages and chapters can be anchored to
  file occurrences.
- **Settings.** One settings page for the plugin's fields, the manga mark,
  reader takeover, chapter management, icons, shops and maintenance tasks.
  The interface is available in English, Simplified Chinese and Traditional
  Chinese, following Stash's interface language.

## Requirements

- **Stash 0.32 or later.** When Stash reports an older version, plugin features
  are paused and the settings page explains the minimum version. If the version
  cannot be read, plugin features are paused with a retryable notice as well.
- **Python 3.10 or later** for the plugin's backend (icon upload/fetch and the
  Stash task for surveying and clearing the plugin's fields). When Stash cannot
  run a suitable Python, plugin features are paused and the settings page shows
  how to configure it. The plugin itself has no Python package dependencies.
- Node.js and pnpm are only needed for development.

## Installation

Add this source under **Settings → Plugins → Available Plugins → Add Source**:

```
https://ravenddddd.github.io/stash-plugin-repo/index.yml
```

Install **Manga Tools**, then reload plugins. Updates are available under
**Installed Plugins → Update**.

To install manually instead, run `pnpm build` and copy the contents of
`dist/` into `<Stash config dir>/plugins/mangaTools/`, then reload plugins.
Keep the files together: the JS and CSS paths in `mangaTools.yml` are relative
to the manifest.

## Development

### Install

- [Node.js](https://nodejs.org/), version 22.22.2 or newer (on newer release lines: 24.15+ or 26+).
- [pnpm 10](https://pnpm.io/installation).
- [Python 3.10+](https://www.python.org/), for the backend task and its checks.

### Commands

```bash
pnpm install
python -m pip install -r requirements-dev.txt
pnpm test         # lint, format check, typecheck, build, unit tests, Python checks
pnpm build        # dist/

# dev:install talks to a real instance named by STASH_URL (and STASH_API_KEY
# when it is passworded), read from .env or the environment.
cp .env.example .env
pnpm dev:install  # build and install onto the instance STASH_URL names
pnpm dev:serve    # serve the last packaged site in _site/
pnpm dev:uninstall
```

`pnpm test` builds the bundle before running the tests so the artifact checks
inspect the same files that get published. `pnpm test:e2e` runs the Playwright
smoke suite against a real Stash instance.

### Translating

The plugin's strings live in `src/i18n/locales/*.jsonc`; `en-GB.jsonc` is the
complete catalog and other locales fall back to it for missing keys. To add a
language, copy `en-GB.jsonc` to the Stash interface tag (`de-DE.jsonc`,
`zh-CN.jsonc`, `ja-JP.jsonc`, and so on), generate its `native/` layer from
Stash's catalogs with `pnpm i18n:native --stash <path>`, then run `pnpm format`.

## Known limitations

- **Grid view only.** Language badges and the manga mark are drawn on gallery
  cards, so Stash's List and Wall display modes do not show them.
- **Changes made elsewhere wait for a navigation or reload.** The store has no
  periodic poll; changes from another tab or outside the browser appear on the
  next route change or page reload. Actions on the current page refresh it
  immediately.

## Documentation

The plugin's detailed implementation notes are kept in source comments and
tests. The previous long-form README is preserved in git history.

## Licence

The plugin is distributed under the **GNU Affero General Public License v3 only**
(AGPL-3.0-only, [LICENSE](LICENSE)). Components under `src/native/` are copied
from Stash under AGPL-3.0, and the page-curl model is adapted from StPageFlip
under the MIT licence, retained in [LICENSES/MIT.txt](LICENSES/MIT.txt). See
[NOTICE](NOTICE) for third-party components and provenance.

## Credits

- The page-curl sheet and layout model were originally adapted from
  [StPageFlip](https://github.com/Nodlik/StPageFlip) (MIT); the current
  canvas/WebGL renderer is this plugin's own.
- Components under `src/native/` are copied from Stash (AGPL-3.0); see the
  headers of the files for their sources and revisions.
