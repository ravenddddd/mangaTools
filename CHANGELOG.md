# Changelog

All notable changes to this project are documented here. The format is based
on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-24

### Added

- **Reader takeover scope.** Choose whether this plugin's lightbox replaces
  Stash's for galleries marked as manga, all galleries or none. All galleries
  affects gallery lightboxes only; image lightboxes stay with Stash. Chapter
  management and duplicate images remain limited to manga galleries.

## [1.0.0] - 2026-12-24

### Added

- The first public release.
- **Manga fields.** Mark galleries as manga and record their language,
  censorship, translation group and original-text (raw) state. The fields are
  available on the gallery edit page, the details panel and the bulk edit
  dialog, and work with Stash's native filter dialog, sidebar filters and
  filter tags.
- **Reader.** For galleries marked as manga, replace Stash's lightbox with a
  reader offering single-page, double-page and continuous-scroll modes, a
  progress bar with chapter marks, and keyboard, wheel and touch controls.
  Related upstream requests include
  [stashapp/stash#4640](https://github.com/stashapp/stash/issues/4640).
- **Chapters.** Take over the Chapters tab to create, rename, move, delete and
  bulk-create chapters. Chapters are stored in the plugin's own custom field
  without modifying Stash's chapter rows.
- **Allow duplicate images.** Show every image file separately in the Images
  tab and the reader, so duplicate images appear in their original positions.
  Related upstream requests include
  [stashapp/stash#7192](https://github.com/stashapp/stash/issues/7192).
- **Settings.** All of the above can be configured from the plugin's settings
  page, along with custom icons, interface language and maintenance tasks.
- **Languages.** English, Simplified Chinese and Traditional Chinese are
  supported today. More translations are welcome as issues or pull requests.
