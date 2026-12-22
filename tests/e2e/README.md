# End-to-end baseline

This directory holds the baseline only: one smoke spec that proves Stash loads
the bundle and the management half mounts. It is not a feature suite, it is not
part of `pnpm test`, and the publishing workflow does not run it. A specific
behaviour is checked with a temporary Playwright script instead.

## The instance it needs

A test instance (never the live library), with the plugin installed and the
same build the unit suite checks — `pnpm dev:install` installs onto the
instance named by `STASH_URL` (for example `:9997`):

- **Gallery 1** exists (the smoke spec opens its page);
- at least one of the plugin's fields is switched on (the default), so the
  gallery list's sidebar carries its filter sections.

Set `STASH_URL` (and `STASH_API_KEY` if the instance has a password) in `.env`;
`playwright.config.ts` reads the same file `pnpm dev:install` does.

## The rules

- **Read only.** The baseline only reads; a spec that writes would change the
  state the next run reads.
- **No dependence on an empty library.** Assertions name the gallery they are
  about (`/galleries/1`) instead of counting elements on the whole page, so
  another gallery on the instance cannot fail them.
- A failing spec is a report about the instance as much as about the plugin:
  check the list above before reading it as a regression.
- **No growth.** Do not add feature specs here. Write a temporary script, run
  it, and delete it.

## Running it

```sh
pnpm test:e2e
```

The config uses the system Edge (`channel: "msedge"`), so no browser is
downloaded. Change `channel` in `playwright.config.ts` on a machine without it.
