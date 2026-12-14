# Pitwall Guru brand assets

Source art for the "guru with headset" brand (PW headset emblem). The app
icons, splash, favicons and link preview image are generated from these two
files.

| File | Use |
| --- | --- |
| `app_icon_concept_1024.png` | Square emblem: app icon, adaptive icon, favicons, in-app logo |
| `wordmark_concept.png` | Emblem + "pitwall.guru" wordmark on dark: splash screen, link preview (`og-image.png`) |
| `emblem_transparent.png` | The emblem without the black square: in-app header, Sign in |
| `wordmark_on_dark.png` | "pitwall.guru" wordmark, light grey + red, transparent: dark and `ink` surfaces |
| `wordmark_on_light.png` | "pitwall.guru" wordmark, near-black + red, transparent: light surfaces |
| `stripes.svg` | Three-stripe motif in the brand red: Home hero, Sign in |

Generated files: `mobile/assets/{icon,adaptive-icon,favicon,logo-mark,splash}.png`
and `web/public/{apple-touch-icon,favicon-32,logo-mark,og-image}.png`; from the
transparent files, cropped to the artwork and scaled down only:
`{web/public,mobile/assets}/{emblem,wordmark-on-dark,wordmark-on-light}.png`
and `web/public/stripes.svg` (the mobile app draws the same three paths with
`react-native-svg`). The icon
is cropped by 24 px on each side to drop the concept's pre-rounded rim, since
iOS and Android apply their own masks. The Android adaptive foreground is the
icon at 70 % so the circle mask keeps the face and the "pw" headset. Splash and
adaptive-icon background is `#0D0F11`, the wordmark's own background.

The asset pack also had a brand board and five promotional panel mock-ups.
They are not in the repo and must not be used as store screenshots as they
are: they say "F1", show real driver names and mock data. Store screenshots
should come from the real app (see `mobile/store/README.md`).

All brand graphics are the owner's (made with ChatGPT). New illustrations,
logos or motifs come from the owner, not from code or from an agent; UI icons
come from Lucide. In the app, use the components in
`web|mobile/src/components/brand/Brand` (`Emblem`, `Wordmark`, `Stripes`).
