# Security

TL;DM is an Android app with no server of its own. You share something, your phone summarizes it with your own AI key, and sends it to you from your own Gmail.

## Reporting a problem

Email **tldm@haphazard.one** with what you found and how to repeat it. Please don't open a public issue for it, and never include a real API key.

## What we protect

| What | Why it matters |
|---|---|
| Your AI keys | Someone else could spend your money |
| Your Gmail permission | It can send mail as you |
| The pages and files you share | They can be private |
| The app's upload key | It could be used to ship a fake update |

## From whom, and what stops them

| Risk | Answer |
|---|---|
| Copies in the cloud | Android backup is switched off for the app, so settings and the Recent list are not copied to Google |
| Other apps on the phone | Keys are kept in secure storage backed by the Android Keystore |
| Too much access to Gmail | The app asks for permission to send only. It can't read your mail |
| Someone in the middle | AI and Gmail calls use HTTPS and go straight from the phone to the company you chose |
| A web page that hides instructions for the AI | The AI has no tools and the mail goes only to the addresses you set, so the worst case is a bad summary |
| A leaked upload key | It exists only as a GitHub Actions secret, never in the repo. The one workflow that uses it is started by hand |

## Rules when changing code

This repository is public, history and build branches included.

1. Never commit a key, token, `.env` file, keystore, real page or real email. Tests and demos use obvious placeholders.
2. Keys go in secure storage only. Never in AsyncStorage, logs, error messages, notifications or an email.
3. Ask for no Gmail permission beyond `gmail.send`.
4. Treat every page and file as untrusted. Escape it in the email, and never let a page do more than hand back its text.
5. A new address the app talks to, a new permission or newly stored data needs a privacy policy change too.
6. A workflow that uses a signing secret stays manual, and never runs on pull requests.

## Limits we accept

- The text you share goes to the AI company you chose.
- Someone with your unlocked phone can use the app.
- A rooted phone or malware with full control is out of scope.
- The APK built for testing is signed with a debug key. Google Play is the trusted way to install.

## Not worth extra work

- Hiding the app's code. It is public.
- Accounts, servers or rate limits. There are none.
