-- Times New Roman as a font for the boxes and the notes, and a note's own font (null: the one picked for notes).
ALTER TYPE "TextFont" ADD VALUE 'times';

ALTER TABLE "Note" ADD COLUMN "font" "TextFont";
