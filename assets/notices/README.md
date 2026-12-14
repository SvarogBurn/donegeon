# Notices

The scroll the server's notices are shown on along the top of the page ("Waking the server up…", "Can't reach the
server", offline, saving, a change lost): `frontend/src/components/ServerStatus.tsx`, styled as `.scroll-notice` in
`frontend/src/index.css` (one art pixel a `--u`). Drawn for Donegeon (2026-12-14) in the level banner rod's browns,
flat, lit from the left.

- `24x14scroll_v1`: the scroll, a nine-slice (3 rows at the top and bottom, 6 columns at each side): a parchment sheet
  between two rolled ends that stand two rows above and below it, the roll's hollow showing dark at each end. The
  sheet stretches with the words; the rolls stay as drawn.
- `15x9ok_button_v1`, `15x9ok_button_hover_v1`: the OK button that puts a notice out of the way, the word drawn in;
  the hover one a tone darker.
- `7x7alert_v1`: a red block with a "!": something is wrong (can't reach the server, a change lost).
- `7x7hourglass_v1`: waiting (offline, waking the server, the database resting).

Each `.aseprite` is built by `frontend/scripts/notice-art.lua` (the drawings are grids of letters there), and can be
touched up by hand in Aseprite. To draw them again and export the SVGs the app uses, from the repo root:

```sh
aseprite -b --script-param out="$PWD/assets/notices" --script frontend/scripts/notice-art.lua
for f in assets/notices/*.aseprite; do aseprite -b "$f" --save-as "${f%.aseprite}.svg"; done
```

A redo is saved as the next `_vN`, never over the old file (change the name in the script, and in `index.css`).
