# Tri Nguyen: personal homepage

Static site (HTML, CSS, vanilla JS, no build step) for the ESC Group page at UB.
Direction "Graphite": graphite is many graphene sheets stacked. One matte graphite sheet (a few large honeycomb
cells that only show where a light passes, no balls and sticks), drawn in WebGL behind the page,
travels through six scenes, and the background colour and light change with each one.

1. **Hero:** the name in graphite letters and the portrait, with the sheet soft and out of focus behind the
   portrait (upper right only).
   **The top of the page moves in auto steps** (wide screens with WebGL and motion allowed). One scroll,
   swipe or key (arrow, Page Up/Down, Space) plays one whole step on time and lands on the next screen; while it
   plays, scroll input is swallowed; the opposite gesture plays it backwards. Durations: `*_BASE` and the
   separate forward / reverse `*_SPEED` constants at the top of `script.js` (duration = base / speed).
   - **Hero <-> Research** (`A_BASE`): the sheet wakes up while the hero leaves; the centre cell opens and the
     camera dives straight down through its middle (square to the sheet, so its six lit edges sweep out past the
     screen edges, never across the image), towards a soft light below; under the sheet it orbits that light and
     turns up to the underside, which becomes the Research table. Then the cells around the foot open like an
     iris (shrinking and twisting away, rim lit, light coming up through the opening), the recorder rises through
     the opening, and the cells close back under its foot.
   - **Research <-> Projects** (`RP_BASE`, forward x1.2, back x2.4): the opening appears again, the recorder sinks
     through it and it closes; the same sheet stands up into a wall behind the projects with a ring of lit cells,
     the first card comes out of it.
   - **Project to project** (`SWAP_BASE`): the card in front swings open like a door on its right edge (always
     opaque) while the next comes forward underneath: never an empty frame, never two see-through pictures.
     Forward starts moving on the first frame and settles at the end (same length as going back).
     The tabs and keyboard focus play the same step.
   - **Projects <-> Awards** (`PA_BASE`): the last card goes back into the sheet; graphite becomes diamond: the
     cells tighten, the edges turn silver, the page turns light, and the sheet closes onto the certificate's rim.
   The last frame of every step is the resting state of the next screen, pixel for pixel. Links and reloads land
   on a screen, never halfway. Below Awards the page scrolls normally; scrolling back up from Outside the lab
   stops at the top of Awards, and only a new gesture from there plays Projects <- Awards. Phones, reduced motion and browsers
   without WebGL keep the normal layout. The first screen always fits in one window (on short laptop windows the
   name goes on one line; on phones the name, the role and the two buttons come first, the portrait after them).
2. **Research:** the SATE recorder in 3D, standing on the graphite table in the same scene and camera, with a
   contact shadow and a glow where it touches. Built in code (no model file) from the render
   `assets/img/sate-device.webp`: a thin slate card with a darker edge band and a plain slate back, a recessed
   panel with the logo, a glossy black window with the OLED icons, a brushed steel button and a slider. Drag it
   (mouse or finger) to turn it all the way round, up/down tilts it a little; it springs back to its rest pose.
   One small sway when it comes to rest is the only hint. The photo stays when WebGL is missing or motion is reduced.
3. **Projects:** one screen (no pin). Three large layers (check-in system, Mì Sài Gòn 0đ website, Listening
   Station) on the one graphite sheet, which stands behind them as a wall; the light on it moves with the project.
   Only transform and opacity change per frame (dimming is an overlay's opacity, not a filter).
4. **Awards:** the page turns light (diamond). A plain list beside one lit certificate slab. Every arrival (the
   step, a link, scrolling back up, a reload) starts on the first row (BMEI). The mouse picks a row only when it
   really moves (a cursor already resting on the list when Awards arrives changes nothing); leaving the list keeps
   the last row. Focus picks a row; on touch, the first tap picks a row and a second tap (or a tap on the slab) opens it. A light crosses the
   certificate once (`SHEEN_MS`) when you arrive, never when the row changes; the slab tilts a little with the scroll.
5. **Outside the lab:** text and two photos on the left, the team photo large on the right.
6. **Contact:** the sheet closes into one solid graphite tile (an extruded hexagon with a lit rim) beside the email.

**Top bar:** always on screen, also during the auto steps, so you can leave a slow step at any moment. The
underline marks the current screen and moves when a step lands. A menu link (and the name) cuts straight to that
screen's resting state with no animation (Research: the recorder standing; Projects: the first project; Awards:
the first certificate, with its light once); a step that is playing stops at once. Scrolling from there plays the
usual next / previous step. On phones the bar shows the four section words.

## Files
- `index.html`: all text.
- `styles.css`: layout, tokens at the top. Parts of the desktop layout are drawn on a 1440 x 900 frame (`--u`).
- `script.js`: the auto steps and their timing constants, background colours blended in OKLab, hero, project
  layers, award slabs, nav, lightbox, copy email.
  `CV_URL` at the top: set it (e.g. `'assets/cv.pdf'`) and the CV buttons appear.
- `graphene.js`: the graphite sheet, the film camera path, the SATE recorder and the contact tile (three.js). Reads `window.FILM` from `script.js` and the
  placeholder slots `#slot-hero`, `#slot-table`, `#slot-stack`, `#slot-hex`. If WebGL is not available the
  canvas is removed and the page still works.
- `assets/img/sate-logo-white.png`: the SATE logo (from the SATE site), drawn light grey on the recorder's panel.
- The auto steps run on time; everything else (below Awards, and the whole page on phones) follows the scroll.
- Phones and windows under 900 px: no auto steps, the projects are a plain list. Reduced motion: same, no opening
  animation, and the SATE photo instead of the 3D recorder.
- Native scrolling (Lenis was removed).

## Third-party files (all self-hosted, nothing loads from another site)
- `vendor/three/`: three.js **0.188.0** (`three.module.js`, `three.core.js`) from the official npm package.
  MIT license, see `vendor/three/LICENSE`.
- `fonts/`: Barlow Condensed (600, 700) and Source Serif 4 (variable weight), woff2, latin + latin-ext +
  vietnamese subsets, from the Fontsource packages. SIL Open Font License 1.1, see
  `fonts/LICENSE-BarlowCondensed.txt` and `fonts/LICENSE-SourceSerif4.txt`.

## Run locally
`python3 -m http.server 8000` in this folder, then open http://localhost:8000.
(Opening `index.html` directly from the disk does not work because the scripts are ES modules.)
