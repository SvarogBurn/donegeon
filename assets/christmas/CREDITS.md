# Christmas

The Secret Santa pages' decoration (`frontend/src/components/Santa/Christmas.tsx`, `christmas.css`): the start page at
`/secretsanta`, the organizer's page, the join page and each person's page. One style: the animated tree pack's two big
trees, and art drawn to match them. The app's winter decorations, 1 December to 9 January (`frontend/src/lib/season.ts`,
`components/Winter/`), use the same art and a few pieces drawn for them (below).

## trees-animated/ — "FREE Pixel Art Christmas Trees Pack - Animated" by karsiori

- By **karsiori**: https://karsiori.itch.io/free-pixel-art-christmas-trees (the pack's read-me names no author; its
  itch.io page does).
- Licence: **CC0** ("use this asset pack however you want, in your commercial or non-commercial projects"); credit
  appreciated, not required.
- `tree_large_green_74x123.png`, `tree_large_teal_74x123.png`: the pack's Large Green and Large Green Teal
  spritesheets, copied as downloaded on 2026-11-30 and renamed: 74x123 frames, 41 to a row, 161 frames, left to right
  then down. The Secret Santa pages show them as tall as the screen, half past each side.

## drawn/ — drawn for Donegeon (2026-11-30)

Drawn in pixels to match the trees (their olive greens, bauble reds and candle gold), each an `.aseprite` with its SVG
export, which the app uses. Edit the `.aseprite` and export the SVG again; save a redo as the next `_vN`.

- `24x12garland_rope_v1`: the pine garland, repeating across (a gold light and a red berry in each 24 px).
- `64x104gift_tag_green_v7`, `_red_`, `_black_` (2026-12-01): the gift tag a wish is shown on (`GiftTag` in
  `Christmas.tsx`), turned 85 degrees to the left. v5's plain look at twice its resolution: a finer dithered shading,
  one thin gold frame line, a bare hole with a dark rim on its left, a dark edge on the left and bottom. Red and black
  swap the two greens for reds or near-blacks.
- `22x13gift_tag_eyelet_green_v4`, `_red_`, `_black_`: v2's hole, and the string through it, curled round itself;
  laid over the tag (each of its pixels 2x2 of the tag's) turned a quarter to the right, its hole on the tag's.
- `64x104gift_tag_*_v6` and `44x26gift_tag_eyelet_*_v5` (2026-12-01): a more detailed redraw at the same size (bevelled
  frame, gold ring round the hole, highlights, a twisted cord). The user found it too detailed; kept, not used.
- `32x52gift_tag_*_v5`: `../140x14tagv2` exactly as drawn. Kept, not used.
- `12x15bauble_red_v1`, `12x15bauble_gold_v1`: the baubles hanging from it.
- `19x18star_v1`: the star in the garland's middle, beside the start page's title and by "You're drawing for …".
- `40x38reindeer_v1` (standing), `40x38reindeer_walking_v1`: the reindeer on the snow, in the flat, simple style of a
  stock picture the user liked (not traced from it).
- `56x12pine_branches_v1` (2026-12-01): the pine branches under the start page's Start, two sprigs crossing with two
  red berries and a gold light, no outline.
- `40x40button_round_v1`, `40x40button_round_pressed_v1`: the start page's old round Start button, and pressed. Not
  used since 2026-12-01 (the user wanted no border round it).
- Drawn for the winter decorations (2026-12-02), in the garland's greens, the baubles' red and the star's golds, the
  snow in the Secret Santa pages' snow colours (`#FFFFFF`, `#E6EFF5`, `#C9D8E3`), no outline:
  - `48x6snow_cap_v1`: snow lying along the top edge of a box or of the News paper, repeating across (one art pixel a
    --u, its last two rows on the frame's top two, a few drips).
  - `32x6snow_ground_v1`: the snow the character stands in, across the bottom of its 32x52 canvas.
  - `9x22pine_tree_v1`: a small decorated tree with the star on top, beside the character (its pixel size).
  - `10x8presents_v1`: a red present with a gold ribbon and a green one with a cream ribbon, at the character's other side.
