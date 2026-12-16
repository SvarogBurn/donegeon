-- The server notices' art (assets/notices/), drawn pixel by pixel in Aseprite: each sprite below as rows of letters, a
-- letter a colour from its palette ("." empty). Saves each as an .aseprite there, to open and touch up by hand;
-- export the SVGs the app uses with aseprite's --save-as (see assets/notices/README.md).
-- Run: aseprite -b --script-param out=<repo>/assets/notices --script frontend/scripts/notice-art.lua
--
-- A notice is a box folded to its band (the box frame's own art, assets/140x140minimized_v1, its band recoloured red
-- for an alert in lib/frameTones.ts), so only the badge at its start is drawn here. The scroll the notices were shown
-- on before (24x14scroll_v1, 15x9ok_button_v1, 7x7alert_v1, 7x7hourglass_v1) was drawn by this script's earlier
-- version; those files are kept as they are.

local out = app.params.out
assert(out, "Give the folder: --script-param out=<repo>/assets/notices")

local function hex(h)
  return Color { r = tonumber(h:sub(2, 3), 16), g = tonumber(h:sub(4, 5), 16), b = tonumber(h:sub(6, 7), 16), a = 255 }
end

-- The box buttons' plate (assets/buttons/7x7x_blue_v1): lit top and left, a pale blue face, the mark in navy; an alert's
-- mark in red (DB32's, the red the alert band is recoloured to).
local plate = { L = hex("#EAF0FD"), F = hex("#CBDBFC"), M = hex("#3F3F74"), R = hex("#AC3232") }

local function draw(name, palette, rows)
  local width, height = #rows[1], #rows
  local sprite = Sprite(width, height, ColorMode.RGB)
  local image = sprite.cels[1].image
  for y, row in ipairs(rows) do
    assert(#row == width, name .. ": row " .. y .. " is " .. #row .. " wide, not " .. width)
    for x = 1, width do
      local letter = row:sub(x, x)
      if letter ~= "." then image:drawPixel(x - 1, y - 1, assert(palette[letter], name .. ": no colour " .. letter)) end
    end
  end
  sprite:saveAs(out .. "/" .. name .. ".aseprite")
  sprite:close()
end

-- Each badge is a box button's plate with its mark in the 5x5 at its top left, as the X's is.

-- Waiting (offline, waking the server, the database resting): an hourglass, the sand run down.
draw("7x7wait_badge_v1", plate, {
  "LLLLLLL",
  "LMMMMMF",
  "LFMFMFF",
  "LFFMFFF",
  "LFMMMFF",
  "LMMMMMF",
  "LFFFFFF",
})

-- Saving the waiting changes: an arrow going up, to the server.
draw("7x7saving_badge_v1", plate, {
  "LLLLLLL",
  "LFFMFFF",
  "LFMMMFF",
  "LMFMFMF",
  "LFFMFFF",
  "LFFMFFF",
  "LFFFFFF",
})

-- Something is wrong (can't reach the server, a change lost): a red "!".
draw("7x7alert_badge_v1", plate, {
  "LLLLLLL",
  "LFFRFFF",
  "LFFRFFF",
  "LFFRFFF",
  "LFFFFFF",
  "LFFRFFF",
  "LFFFFFF",
})
