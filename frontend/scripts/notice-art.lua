-- The server notices' art (assets/notices/), drawn pixel by pixel in Aseprite: each sprite below as rows of letters, a
-- letter a colour from its palette ("." empty). Saves each as an .aseprite there, to open and touch up by hand;
-- export the SVGs the app uses with aseprite's --save-as (see assets/notices/README.md).
-- Run: aseprite -b --script-param out=<repo>/assets/notices --script frontend/scripts/notice-art.lua

local out = app.params.out
assert(out, "Give the folder: --script-param out=<repo>/assets/notices")

local function hex(h)
  return Color { r = tonumber(h:sub(2, 3), 16), g = tonumber(h:sub(4, 5), 16), b = tonumber(h:sub(6, 7), 16), a = 255 }
end

-- The scroll's browns: the parchment and its shade, and the rolls (the level banner rod's browns). The alert's reds.
local paper = { A = hex("#EEC39A"), B = hex("#D9A066"), C = hex("#A0693A"), D = hex("#6B3F1F") }
local hover = { A = hex("#D9A066"), B = hex("#A0693A"), C = hex("#A0693A"), D = hex("#6B3F1F") }
local red = { R = hex("#AC3232"), S = hex("#7A2424"), W = hex("#EEC39A") }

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

-- The scroll, a nine-slice (3 rows at the top and bottom, 6 columns at each side): the sheet between its two rolled
-- ends, rolled parchment lit from the left with the dark of the roll's hollow at each end, each roll standing two rows
-- above and below the sheet; the left roll shades the sheet beside it. The middle stretches.
draw("24x14scroll_v1", paper, {
  ".CDC................CDC.",
  "CAABC..............CAABC",
  "CAABCBBBBBBBBBBBBBBCAABC",
  "CAABCBAAAAAAAAAAAAACAABC",
  "CAABCBAAAAAAAAAAAAACAABC",
  "CAABCBAAAAAAAAAAAAACAABC",
  "CAABCBAAAAAAAAAAAAACAABC",
  "CAABCBAAAAAAAAAAAAACAABC",
  "CAABCBAAAAAAAAAAAAACAABC",
  "CAABCBAAAAAAAAAAAAACAABC",
  "CAABCBAAAAAAAAAAAAACAABC",
  "CAABCCCCCCCCCCCCCCCCAABC",
  "CAABC..............CAABC",
  ".CDC................CDC.",
})

-- OK, on a little sheet of the same parchment: square corners cut a pixel, darker on the right and the bottom.
local ok = {
  ".CCCCCCCCCCCCC.",
  "CAAAAAAAAAAAABD",
  "CAAADDAADAADABD",
  "CAADAADADADAABD",
  "CAADAADADDAAABD",
  "CAADAADADADAABD",
  "CAAADDAADAADABD",
  "CBBBBBBBBBBBBBD",
  ".DDDDDDDDDDDDD.",
}
draw("15x9ok_button_v1", paper, ok)
draw("15x9ok_button_hover_v1", hover, ok)

-- Something is wrong: a red block with a cream "!".
draw("7x7alert_v1", red, {
  ".RRRRR.",
  "RRRWRRS",
  "RRRWRRS",
  "RRRWRRS",
  "RRRRRRS",
  "RRRWRRS",
  ".SSSSS.",
})

-- Waiting: an hourglass, sand running down.
draw("7x7hourglass_v1", paper, {
  "DDDDDDD",
  ".C...C.",
  "..CBC..",
  "...B...",
  "..C.C..",
  ".CBBBC.",
  "DDDDDDD",
})
