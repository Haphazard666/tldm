#!/usr/bin/env python3
"""After `expo prebuild`, point the release build at the Play upload key.

Reads the keystore path and password from the environment at Gradle time
(TLDM_UPLOAD_STORE_FILE, TLDM_UPLOAD_PASSWORD), so no secret is written to disk
by this script. Used only by the AAB workflow; the test APK stays debug-signed.
"""
import pathlib
import sys

path = pathlib.Path("android/app/build.gradle")
s = path.read_text()

signing = """    signingConfigs {
        upload {
            storeFile file(System.getenv('TLDM_UPLOAD_STORE_FILE'))
            storePassword System.getenv('TLDM_UPLOAD_PASSWORD')
            keyAlias 'upload'
            keyPassword System.getenv('TLDM_UPLOAD_PASSWORD')
        }
"""
anchor = "    signingConfigs {\n"
release = "        release {\n            // Caution! In production, you need to generate your own keystore file.\n            // see https://reactnative.dev/docs/signed-apk-android.\n            signingConfig signingConfigs.debug\n"
if s.count(anchor) != 1 or s.count(release) != 1:
    sys.exit("sign-release: build.gradle layout changed; update tools/sign-release.py")
s = s.replace(anchor, signing, 1)
s = s.replace(release, "        release {\n            signingConfig signingConfigs.upload\n", 1)
path.write_text(s)
print("sign-release: release builds now use the upload key")
