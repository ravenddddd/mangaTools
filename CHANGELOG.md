# Changelog

All notable changes to this project are documented here. The format is based
on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.0] - 2026-12-28

### Added

- **Auto-play.** The reader turns pages in single-page and double-page modes
  automatically at a configurable interval, or scrolls the column continuously
  at a configurable speed.
- **Fit modes.** Single-page and scroll modes follow Stash's lightbox display
  modes: fit to screen, fit the width or original size, plus optional scaling
  up for smaller pages.
- **Reader loading states.** The reader now shows loading spinners throughout
  and a placeholder when an image fails to load.
- **Page arrow visibility.** The previous and next page arrows can now be
  hidden in the reader options.

### Fixed

- **Image list page sync.** An optional setting makes the paged image list and
  URL follow the reader across page boundaries, as Stash's native lightbox
  does.
- **Settings refresh.** Closing the lightbox or changing only the URL query no
  longer refetches the gallery store and plugin settings.
- **Reader interaction.** Ctrl and shift wheel gestures over the chrome use
  the reader's own bindings, and zooming the scroll column keeps the viewport
  centre.
- **Small UI fixes.** The footer image name stays centred, the progress bar
  measures its width from the page boxes, and header buttons no longer show
  tooltips.

## [1.2.0] - 2026-12-26

### Added

- **Image lightbox takeover.** The takeover setting now offers “All galleries
  and images”, covering standalone image lightboxes.
- **Chunked page loading.** Lightboxes load pages in chunks as you read
  instead of loading everything up front.
- **Header and footer visibility.** The header and footer can stay visible or
  appear on hover, either in reserved space or over the pages. The footer can
  also be completely hidden.

### Fixed

- **Lightbox scrollbar shift.** Opening or closing the lightbox no longer shifts
  the page sideways on systems with classic scrollbars.
- **Wall view.** Taking over lightboxes opened from gallery cards now works in
  Wall view as well as Grid view.
- **Reader interaction.** Pointer and touch input now covers the whole picture
  area, blank taps close the lightbox, and double-tap zoom is removed.
- **Small UI fixes.** Mobile header alignment, progress bar width after
  re-layout, and touch-screen cover badge placement are corrected.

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
