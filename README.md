# TL;DM: Too Long; Did Mail

Share an article, PDF, YouTube video, text or file to TL;DM on Android and it lands in your inbox:
summarized when that makes sense, sent as-is when it doesn't. A Haphazard thing.

- **Your keys, your mail.** You bring a Claude, Gemini, OpenAI or Grok API key (stored in the Android Keystore) and
  TL;DM sends from your own Gmail with the send-only permission. There is no server.
- **Pages are read on the phone** in a hidden WebView with Mozilla Readability, so sites you're
  logged in to work.
- **Fails soft.** If a page can't be read or the model errors, you still get the link with a one-line note.

## Develop

```bash
npm ci --legacy-peer-deps
npm test            # node:test, pure logic (pipeline, MIME, AI request shapes)
npm run typecheck
npx expo prebuild --platform android --clean   # generates android/ (never edit it by hand)
```

`src/shared/` is copied from chrome-tldr (prompt, classifier, email template); keep it in sync.
`src/vendor/readability.ts` is generated: `npm run gen:readability`.

## Build

GitHub Actions → **APK** → Run workflow. It builds an arm64 release APK (debug-signed, for
side-loading), kept for 1 day. Tests run on every push (`CI`).

Google Sign-In needs the OAuth setup in [docs/SETUP-GOOGLE.md](docs/SETUP-GOOGLE.md).
