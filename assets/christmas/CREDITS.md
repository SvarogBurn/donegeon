# Christmas

The Secret Santa pages' decoration (`frontend/src/components/Santa/Christmas.tsx`, `christmas.css`): the start page at
`/secretsanta`, the organizer's page, the join page and each person's page. One style: the animated tree pack's two big
trees, and art drawn to match them.

## trees-animated/ — "Pixel Art Christmas Trees Pack - Animated"

- Licence: **CC0** ("use this asset pack however you want, in your commercial or non-commercial projects"); credit
  appreciated, not required. The pack's read-me names no author.
- `tree_large_green_74x123.png`, `tree_large_teal_74x123.png`: the pack's Large Green and Large Green Teal
  spritesheets, copied as downloaded on 2026-11-30 and renamed: 74x123 frames, 41 to a row, 161 frames, left to right
  then down. The pages show them as tall as the screen, half past each side.

## drawn/ — drawn for Donegeon (2026-11-30)

Drawn in pixels to match the trees (their olive greens, bauble reds and candle gold), each an `.aseprite` with its SVG
export, which the app uses. Edit the `.aseprite` and export the SVG again; save a redo as the next `_vN`.

- `24x12garland_rope_v1`: the pine garland, repeating across (a gold light and a red berry in each 24 px).
- `64x104gift_tag_green_v6`, `_red_`, `_black_` (2026-12-01): the gift tag a wish is shown on (`GiftTag` in
  `Christmas.tsx`), turned 85 degrees to the left. v5 redrawn at twice the resolution with more detail: a finer
  dithered shading, a highlight along the top and right edges, a bevelled gold frame, a gold ring round the hole and
  a 1 px outline. Red and black swap the body's three greens (highlight, light, dark) for reds or near-blacks.
- `44x26gift_tag_eyelet_green_v5`, `_red_`, `_black_` (2026-12-01): the string through the tag's hole, at v6's
  resolution: a twisted cord out of the hole, a second strand from behind the tag, looped once, with its shadow on
  the tag. Laid over the tag turned a quarter to the right, its hole on the tag's.
- `32x52gift_tag_*_v5` (`../140x14tagv2` exactly as drawn) and `22x13gift_tag_eyelet_*_v4`: the tag and string before
  that. Kept, not used.
- `12x15bauble_red_v1`, `12x15bauble_gold_v1`: the baubles hanging from it.
- `19x18star_v1`: the star in the garland's middle, beside the start page's title and by "You're drawing for …".
- `40x38reindeer_v1` (standing), `40x38reindeer_walking_v1`: the reindeer on the snow, in the flat, simple style of a
  stock picture the user liked (not traced from it).
- `56x12pine_branches_v1` (2026-12-01): the pine branches under the start page's Start, two sprigs crossing with two
  red berries and a gold light, no outline.
- `40x40button_round_v1`, `40x40button_round_pressed_v1`: the start page's old round Start button, and pressed. Not
  used since 2026-12-01 (the user wanted no border round it).
