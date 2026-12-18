# TL;DM for Chrome

The TL;DM share flow as a Chrome extension (Manifest V3). Click the toolbar icon, or right-click a page, link or selected text, and the summary goes to your inbox. Same rules as the app: your own AI key, your own Gmail, nothing in between.

It reuses the app's code as is: `src/lib/pipeline.ts` (classify, read, summarize, email), `src/lib/ai.ts`, `src/lib/mime.ts`, `src/lib/readHtml.ts` and `src/shared/*`. Only Chrome-specific parts live here:

| File | Does |
|---|---|
| `src/background.ts` | Service worker: toolbar click and right-click menu, badge, reads the tab or fetches a link |
| `src/reader.ts` | Injected into the tab on click; Readability on the live page |
| `src/gmail.ts` | `chrome.identity` token (gmail.send scope) and the Gmail send |
| `src/settings.ts` | Settings, keys and Recent in `chrome.storage.local` |
| `src/status.ts` | Pure helpers (badge, menu → share, recipients), unit-tested in `test/extension.test.ts` |
| `src/options.*` | Options page: Gmail, recipients, AI keys, summary style, link permission, Recent |

## Build

```bash
npm run ext:build      # extension/dist, load unpacked from there
npm run ext:zip        # dev ZIP (keeps the dev key, so the ID stays the same on any PC)
npm run ext:store      # minified Web Store ZIP, dev key removed
npm run ext:typecheck
```

Dev extension ID (from the manifest `key`): `bdckonabmoiiebhjeohenkgdljkedpnp`. The Gmail OAuth client of type "Chrome extension" is tied to this ID; the Web Store item gets its own ID and needs a second client.

## Permissions

`activeTab` + `scripting` read the page you clicked on, only then. `contextMenus`, `storage`, `identity`. Host access only to the four AI APIs and Gmail. Reading links you have not opened needs all-sites access, which is optional and asked for from the options page.

Status is never colour alone: the badge shows ✓ sent, ! sent without a summary, ✕ not sent, with the reason in its tooltip and in Recent.
