-- Hibernate maps the trailing single capitals in cropX and cropY without an underscore.
ALTER TABLE board_cell RENAME COLUMN crop_x TO cropx;
ALTER TABLE board_cell RENAME COLUMN crop_y TO cropy;
