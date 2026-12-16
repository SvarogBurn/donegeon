# Notices

The server's notices along the top of the page ("Waking the server up…", "Can't reach the server", offline, saving, a
change lost): `frontend/src/components/ServerStatus.tsx`, styled as `.band-notice` in `frontend/src/index.css` (one art
pixel a `--u`).

Each notice is a box folded to its band, so it is drawn with the boxes' own art and not with any art in this folder:
the folded box's frame (`assets/140x140minimized_v1.svg`, the slices of `.tile-collapsed`), its band recoloured to the
app icon's wine red for an alert (the `alert` tone in `frontend/src/lib/frameTones.ts`), the box's X
(`assets/buttons/7x7x_blue_v1`) to hide it, and the band's text plate (`assets/59x15border_text_v1`) for Try again.
What is drawn here is the badge at its start, saying what kind of news it is (2026-12-16):

- `7x7wait_badge_v1`: an hourglass: waiting (offline, waking the server, the database resting).
- `7x7saving_badge_v1`: an arrow going up: the waiting changes being saved.
- `7x7alert_badge_v1`: a red "!": something is wrong (can't reach the server, a change lost).

Each is a box button's plate, as the X's is: the light `#EAF0FD` top row and left column, the `#CBDBFC` face, the mark
in the 5x5 at the top left in navy `#3F3F74` (the alert's in DB32 red `#AC3232`, the red of its band).

The notices were drawn on a parchment scroll before (2026-12-14): `24x14scroll_v1`, `15x9ok_button_v1`,
`15x9ok_button_hover_v1`, `7x7alert_v1`, `7x7hourglass_v1`. Those files are kept as they were; the app no longer uses
them.

Each badge's `.aseprite` is built by `frontend/scripts/notice-art.lua` (the drawings are grids of letters there), and
can be touched up by hand in Aseprite. To draw them again and export the SVGs the app uses, from the repo root:

```sh
aseprite -b --script-param out="$PWD/assets/notices" --script frontend/scripts/notice-art.lua
for f in assets/notices/7x7*_badge_v1.aseprite; do aseprite -b "$f" --save-as "${f%.aseprite}.svg"; done
```

A redo is saved as the next `_vN`, never over the old file (change the name in the script, and in `index.css`).
