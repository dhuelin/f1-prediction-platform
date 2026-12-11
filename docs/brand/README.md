# Pitwall Guru brand assets

Source art for the "guru with headset" brand (PW headset emblem). The app
icons, splash, favicons and link preview image are generated from these two
files.

| File | Use |
| --- | --- |
| `app_icon_concept_1024.png` | Square emblem: app icon, adaptive icon, favicons, in-app logo |
| `wordmark_concept.png` | Emblem + "pitwall.guru" wordmark on dark: splash screen, link preview (`og-image.png`) |

Generated files: `mobile/assets/{icon,adaptive-icon,favicon,logo-mark,splash}.png`
and `web/public/{apple-touch-icon,favicon-32,logo-mark,og-image}.png`. The icon
is cropped by 24 px on each side to drop the concept's pre-rounded rim, since
iOS and Android apply their own masks. The Android adaptive foreground is the
icon at 70 % so the circle mask keeps the face and the "pw" headset. Splash and
adaptive-icon background is `#0D0F11`, the wordmark's own background.

The asset pack also had a brand board and five promotional panel mock-ups.
They are not in the repo and must not be used as store screenshots as they
are: they say "F1", show real driver names and mock data. Store screenshots
should come from the real app (see `mobile/store/README.md`).
