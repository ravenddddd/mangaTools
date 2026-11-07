# End-to-end checks

These run against a **real Stash** with this plugin installed. They are not part
of `pnpm test` and the publishing workflow does not run them.

## The instance they need

A test instance (never the live library), with the plugin installed and the
same build the unit suite checks — `pnpm dev:install` puts it on `:9997`:

- **Gallery 1** is marked manga (the mark is a gallery's own
  `plugin.mangaTools.manga` custom field), with a language set, and holds **at
  least two images** — the reader spec turns a page and expects a different one.
- **Gallery 2** exists and is *not* marked.
- Neither has chapter rows of its own, so the Chapters tab's import control does
  not appear — the tab's takeover is what is asserted.
- At least one image thumbnail is visible on a gallery page, so the reader spec
  can open Stash's lightbox from it.

Set `STASH_URL` (and `STASH_API_KEY` if the instance has a password) in `.env`;
`playwright.config.ts` reads the same file `pnpm dev:install` does.

## The rules

- **Read only.** A spec may open a dialog, a tab or the lightbox; none of them
  saves anything. A spec that writes would change the state the next run reads.
- **No dependence on an empty library.** Assertions name the gallery they are
  about (`/galleries/1`, `/galleries/2`) instead of counting elements on the
  whole page, so another gallery on the instance cannot fail them.
- A failing spec is a report about the instance as much as about the plugin:
  check the list above before reading it as a regression.

## Running them

```sh
pnpm test:e2e
```

The config uses the system Edge (`channel: "msedge"`), so no browser is
downloaded. Change it, or pass `--project`, on a machine without it.
