# The Android app and Google Play

The Android app (`com.werules.bodyisatempo`) is the static export in a [Capacitor](https://capacitorjs.com) web view.
Releases and the store listing are managed from this repo with
[`gplay`](https://github.com/tamtom/play-console-cli).

## Everyday commands

```bash
npm run android:sync                 # build the site and copy it into android/
npm run android:test                 # the Java unit tests
npm run android -- apk               # signed .apk, to install on a phone
npm run android -- build             # signed .aab, what Play takes
npm run android -- status            # what is on each Play track

npm version patch --no-git-tag-version                   # a new version, before every upload
npm run android -- upload --dry-run                      # every check, no upload (needs a built .aab)
npm run android -- upload --notes notes.txt              # build, check, upload to internal testing
npm run android -- promote internal production --rollout 0.1
npm run android -- rollout update 0.5                    # or: halt, resume, complete

npm run play -- plan                          # how the store listing differs from android/play/
npm run play -- check --with-images           # Google validates the change; nothing is published
npm run play -- up --yes --with-images        # publish it (goes to Google review)
npm run play -- pull                          # bring text edited in Play Console back into the files
```

`node scripts/release-android.mjs` with no arguments lists every option.

## First publication: what is left to do

The API cannot do these. Do them once, in this order.

1. **Let the service account manage the app.** In Play Console → Users and permissions, open the service account
   (the `client_email` in `~/keys/musclog-play-service-account.json`) → App permissions → add My Body Is a Tempo, and
   tick *Manage store presence*, *Release apps to testing tracks* and *Release to production*. Without it the account
   can read the app but every change answers `403`. It can take a few minutes to apply.
2. **Publish the privacy policy:** push to `main`, so GitHub Pages serves
   `https://blopa.github.io/my-body-is-a-tempo/en/privacy/`.
3. **Send the listing:** `npm run play -- check --with-images`, then `npm run play -- up --yes --with-images`.
4. **Upload the first build as a draft:** `npm run android -- upload --draft`. Play accepts only drafts through the API
   until an app has been published once.
5. **In Play Console, fill in what only exists there:**

   | Form | Answer |
   |------|--------|
   | Privacy policy | the URL from step 2 |
   | Store settings | Game, category *Music*; a contact email |
   | App access | everything is available without signing in |
   | Ads | no ads |
   | Data safety | collects no data, shares no data |
   | Content rating | fill in the questionnaire as a game: cartoon fantasy fighting, nothing else |
   | Target audience | 13 and over (picking younger ages brings in the Families policy) |

6. Roll out the draft release from the console. A personal developer account created after November 2023 must run a
   closed test before production.

After that, releases are `npm version patch --no-git-tag-version` and `npm run android -- upload`.

## Setup on a new machine

- **Tools:** Node (`.nvmrc`), a JDK 21 or newer, the Android SDK (platform 37; set `ANDROID_HOME`, or it looks in
  `~/Android/Sdk`), and `gplay`. Android Studio needs `android/local.properties` with `sdk.dir=...`; Android Studio
  writes it itself.
- **Play sign-in:** the scripts use the gplay profile `musclog`, whose service account has access to this app, and name
  it on every call because `~/.gplay/config.json` is shared between repos. `BODYISATEMPO_GPLAY_PROFILE` picks another.
  To make a profile: `gplay auth login --service-account KEY.json --profile NAME --set-default=false`.
- **Signing key:** see below.

## Signing

The upload key is `~/keys/bodyisatempo-upload.jks`, alias `bodyisatempo`. `android/keystore.properties` (git-ignored)
points at it:

```properties
storeFile=/home/you/keys/bodyisatempo-upload.jks
storePassword=...
keyAlias=bodyisatempo
keyPassword=...
```

A copy of that file is at `~/keys/bodyisatempo-keystore.properties`. **Back up both it and the `.jks`.** With Play App
Signing, Google holds the key that signs what players install, and a lost upload key can be reset through support, but
that takes days. Neither file belongs in the repo.

An `.apk` from `npm run android -- apk` is signed with the upload key, not Google's, so it and a Play install cannot
update each other: uninstall one before installing the other.

## Versions

The version is the one in `package.json`. `versionCode` is `major * 10000 + minor * 100 + patch` (`1.2.3` is `10203`),
made by `android/app/build.gradle`. Play spends a versionCode even on a rejected upload, so `upload` refuses one that
is not higher than everything Play has.

## The store listing

`android/play/` is what the store should say:

| File | |
|------|---|
| `app.json` | contact website and default language (`contactEmail` and `contactPhone` work too) |
| `metadata/<locale>/title.txt`, `short_description.txt`, `full_description.txt` | 30 / 80 / 4000 characters, no newline at the end |
| `metadata/<locale>/images/` | icon, feature graphic, phone and tablet screenshots |

Change `en-US` and `pt-BR` together. A screenshot folder replaces the whole set on Play, in name order.

The pictures are drawn from the game itself. After it changes:

```bash
npm run build
node scripts/store-art.mjs            # or: icons | screenshots
```

It needs ImageMagick and Playwright's Chromium (`npx playwright install chromium`).

## What differs from the website

- **Routes:** Capacitor answers any path without a file extension with the root `index.html`, which here is the
  language redirect, so `/en/` would redirect to itself. `StaticExportWebViewClient.java` serves folders from their
  own `index.html`.
- **Full screen:** the system bars are hidden and the page draws behind a camera hole or notch (`capacitor.config.ts`;
  the screens keep clear of it with `--safe-top` in `app/globals.css`). The full screen button and the link back to the
  blog are not shown (`lib/native.ts`).
- **First launch:** there is no newcomers' intro ("play, or see the portfolio?"): the app opens on the title screen,
  and the first Play starts the tutorial.
- **Back button:** closes a panel, pauses or resumes a run, goes from the game over to the title, and from the title
  puts the app in the background.
- **Links** to other sites open in the phone's browser (Capacitor does this).
- **Offline:** everything is in the app. The portfolio is the one saved at build time, so a portfolio edit reaches the
  app with its next release.

## Trying it on an emulator

```bash
~/Android/Sdk/emulator/emulator -avd <name> -gpu swangle_indirect   # swiftshader_indirect segfaulted here
npm run android -- apk
adb install -r android/app/build/outputs/apk/release/app-release.apk
```
