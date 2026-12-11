# Music player and sharing

Interim UI in the asset sheet's style (the sheet's audio row: play circle, track
name, gold waveform), as for the rest of the public tree page. It will be rebuilt
to match the player and share screen designs when they arrive.

## Music files

Five original tracks are in `public/audio/`. They were composed in code by
`scripts/compose-music.py`: synthesized piano, bells, music box, pads and soft
bass, with seeded melodies over common chord progressions. There are no samples,
recordings or third-party melodies. Each is 1–2 minutes long, loops seamlessly,
and is levelled to -18 LUFS so the songs play at the same quiet volume. Running the
script again produces the same files.

| Track | Feel | Length |
|---|---|---|
| Everwish Theme | C major, bells over piano arpeggios and pads | 1:31 |
| Winter Night | A minor, slow bells and pads | 2:00 |
| Cozy Fireplace | F major, warm piano chords with soft fire crackles | 1:44 |
| Magical Christmas | D major, music box with a light shaker | 1:14 |
| Soft Piano Wish | G major, solo piano | 1:53 |

### Christmas carols

Four traditional carols whose melodies are in the public domain, arranged for
Everwish in the same script (the arrangements and recordings are Everwish's own).
They are in their own **Christmas Carols** playlist, and in Everwish Favourites.
Jingle Bells is also in Magical Night.

| Track | Arrangement | Length |
|---|---|---|
| Jingle Bells (1857) | Bells, then music box; bouncy piano and a sleigh shaker | 2:00 |
| Deck the Halls (traditional) | Piano, bells, then music box, with a light shaker | 1:39 |
| We Wish You a Merry Christmas (traditional) | A waltz: music box, piano and bells | 1:24 |
| Silent Night (1818) | Slow: piano, then bells, over rolling chords and pads | 1:43 |

To use your own recordings, replace the files and keep these exact names (both
formats; browsers use OGG where they can, MP3 otherwise):

| Track | Files |
|---|---|
| Everwish Theme | `public/audio/everwish_theme.mp3`, `public/audio/everwish_theme.ogg` |
| Winter Night | `public/audio/winter_night.mp3`, `public/audio/winter_night.ogg` |
| Cozy Fireplace | `public/audio/cozy_fireplace.mp3`, `public/audio/cozy_fireplace.ogg` |
| Magical Christmas | `public/audio/magical_christmas.mp3`, `public/audio/magical_christmas.ogg` |
| Soft Piano Wish | `public/audio/soft_piano_wish.mp3`, `public/audio/soft_piano_wish.ogg` |
| Jingle Bells | `public/audio/jingle_bells.mp3`, `public/audio/jingle_bells.ogg` |
| Silent Night | `public/audio/silent_night.mp3`, `public/audio/silent_night.ogg` |
| We Wish You a Merry Christmas | `public/audio/we_wish_you_a_merry_christmas.mp3`, `public/audio/we_wish_you_a_merry_christmas.ogg` |
| Deck the Halls | `public/audio/deck_the_halls.mp3`, `public/audio/deck_the_halls.ogg` |

Only Everwish's own music and public-domain melodies in Everwish's own
arrangements go in the catalog: no third-party copyrighted music or recordings.
If a file is missing, the player says
"Music unavailable: the audio file hasn't been uploaded yet." and skips that track
when playing a playlist. `music_tracks.duration_sec` holds each track's length, so
the track list shows it before a song loads.

## Music player

| Feature | How |
|---|---|
| Play / pause | Play circle; pausing fades out (350 ms), playing fades in (500 ms) |
| Volume, mute | Slider + speaker button; mute keeps the volume to come back to |
| Track selection | "Tracks" panel: pick any track of the current playlist; ←/→ skip buttons |
| Multiple playlists | Everwish Favourites (all), Cozy Evening, Magical Night (`playlists`, `playlist_tracks`) |
| Loop | One button cycles: playlist → this track → off (stops after the last track) |
| Smooth transitions | Changing track crossfades (1.2 s) through Web Audio gain nodes; can be turned off |
| Preferences | Volume, mute, loop, autoplay, smooth transitions, interaction sounds |
| Interaction sounds | Optional (off by default): soft chimes synthesized in the browser for buttons, opening a wish, sending a wish, copying the link. No sound files. |
| Autoplay rules | See below |
| Phones | Media Session: title on the lock screen, play/pause/next/previous from headphones and media keys |

The music starts on the tree's own song (the owner's choice), inside the first
playlist that contains it.

### Autoplay and browser restrictions

Music starts by itself only when **all** of these hold: the owner turned
"autoplay" on for the tree, the listener's "Play music automatically" setting is
on, and the browser allows sound. Browsers block sound until the visitor has
interacted with the page. The player detects this (the audio context stays
suspended, or `play()` is refused) and shows **"Your browser paused autoplay. Tap
anywhere to start the music."**; the music then starts on the visitor's first
click or key press anywhere on the page. It never plays silently or retries in
a loop.

### Where preferences are kept

- Everyone: in this browser (`localStorage`, key `everwish:music-preferences`),
  shared by all tabs, which follow changes live.
- Signed-in (registered) listeners: also on their account,
  `profiles.music_preferences`, so the settings follow them to other devices. The
  most recently changed copy wins. Row Level Security allows each user only their
  own row; the database validates the value (`is_valid_music_preferences`: known
  keys only, volume 0–1, loop ∈ all/one/off, booleans, `updatedAt` ≥ 0).

### Code

| Part | Where |
|---|---|
| Audio engine (two decks, fades, crossfade, autoplay detection, missing files) | `src/features/audio/engine.ts`, `audio-context.ts` |
| Playlist order, loop rules | `src/features/audio/playlist.ts` |
| Preferences store + account sync | `src/features/audio/preferences.ts`, `account-sync.ts` |
| Interaction sounds | `src/features/audio/sfx.ts` (`playSfx("tap" \| "open" \| "toggle" \| "success" \| "copy")`) |
| Player UI | `src/features/trees/components/public/music-player.tsx` |
| On/off switch (reusable) | `src/components/ui/switch.tsx` |
| Database | `supabase/migrations/20261209001500_music_and_sharing.sql` |

Playlists are catalog data: everyone reads them, nobody can change them from the
app. Edit them with SQL (or the Supabase dashboard): `playlists` (id, name,
description, is_active, sort_order) and `playlist_tracks` (playlist_id, track_id,
position).

## Sharing

Everything shares the tree's canonical, unique URL: `/tree/{username}/{tree}`.

| Feature | How |
|---|---|
| Copy tree URL | Copy button (with "Copied!" and a fallback message if the clipboard is blocked) |
| WhatsApp | `https://wa.me/?text=…` with the message and the link (WhatsApp app or web) |
| Native mobile sharing | "Share…" on devices with a share sheet; includes the tree picture as a file where the device supports it, else the link |
| QR code | Dialog with the code (night on cream, error correction M), "Download QR" (1024 px PNG) and "Tree card with QR" |
| Download tree as an image | 1080×1350 PNG card: the tree, owner, wish count, link and QR code |
| Shareable tree preview | Open Graph + Twitter card tags with a 1200×630 picture of the tree, so links show the tree in chats and social apps; the share panel shows the same preview |
| Other apps | Telegram, X, Facebook, email |

### Tree image route

`GET /tree/{username}/{tree}/image`

| Parameter | Meaning |
|---|---|
| `format=og` (default) | 1200×630 link preview |
| `format=portrait` | 1080×1350 card with QR code |
| `download=1` | sent as an attachment (`everwish-{title}.png`) |

The picture is drawn from the tree's saved configuration with the same layout
rules as the page (`src/features/sharing/tree-image.tsx`, rendered by `next/og`),
using only the tree's own artwork and the vendored Outfit and DM Mono fonts (`assets/fonts`, SIL OFL)
(`assets/fonts/`, SIL Open Font License). It shows only public information.
Unknown trees answer 404. Cached for 5 minutes in browsers, 10 minutes on a CDN.

For link previews to work for people outside your computer, `NEXT_PUBLIC_SITE_URL`
must be the public address of the site (it is also `metadataBase`).

## Tests

- Unit (`tests/unit/music-and-sharing.test.ts`): playlist order and loop rules,
  preference sanitizing and merging, share file names and the WhatsApp link.
- Database (`supabase/tests/music_and_sharing.test.sql`): playlists are readable
  and not writable; preference validation; own row only.
- Browser (`tests/e2e/music-sharing.e2e.test.mjs`), with Chromium's strict
  autoplay policy and generated test tones (so lengths and missing files can be controlled):
  autoplay blocked then started by a tap, autoplay off (owner / listener),
  play/pause, next/previous, playlists, track selection, loop modes, playing
  through and stopping, volume and mute, remembered settings, missing files
  skipped, interaction sounds; copy, WhatsApp, QR code + download, image download
  (size checked), native share with the image (mocked share sheet), Open Graph
  tags and image.

## Limitations

- Crossfades are checked by ear only; the tests check that tracks change and play.
- On iPhones, music stops when the page goes to the background (Safari rule).
- Some apps receiving a native share ignore the image and keep only the link.
- The background artwork is the small crop from the asset sheet, so tree pictures
  look soft until the original files arrive (open item 1).
