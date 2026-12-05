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
7. For the Play Store build, add a second Android client with the **app signing key SHA-1** from
   Play Console → Test and release → App integrity.

Verification (before public release) needs a homepage, a privacy policy and a short demo video.
