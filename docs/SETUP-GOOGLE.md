# Google Cloud setup for sending from Gmail

TL;DM asks for one scope, `https://www.googleapis.com/auth/gmail.send` (send only, can't read mail).
It's a *sensitive* scope: until Google verifies the app, only listed test users can sign in and they
see an "unverified app" screen. That's fine for testing.

1. console.cloud.google.com → project picker → **New project** → name `TL;DM` → Create.
2. **APIs & Services → Library** → search **Gmail API** → Enable.
3. **Google Auth Platform → Branding**: app name `TL;DM`, support email, developer email → Save.
4. **Audience**: User type **External**, publishing status **Testing** → **Add users** → your Gmail.
5. **Data Access → Add or remove scopes** → filter `gmail.send` → tick it → Update → Save.
6. **Clients → Create client** → Application type **Android**:
   - Package name: `one.haphazard.tldm`
   - SHA-1 for the test APK (Expo's public debug key):
     `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`
   - Create. No client ID needs to go into the app; Google matches package + SHA-1.
That's all for testing: the APK from GitHub Actions now signs in.

## Later, only when publishing to Google Play

Skip this until the app exists in Play Console (needs a Play developer account).
Google re-signs Play Store builds with its own key, so that key needs its own Android client too:

1. play.google.com/console → pick **TL;DM** → left menu **Test and release** → **App integrity**.
2. Under **Play app signing**, open the **App signing key certificate** section and copy the **SHA-1** line.
3. Back in console.cloud.google.com → **Google Auth Platform → Clients → Create client** → **Android**,
   package `one.haphazard.tldm`, paste that SHA-1 → **Create**.

Verification (before public release) needs a homepage, a privacy policy and a short demo video.
