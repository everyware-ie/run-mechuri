-- 칸의 기록을 text로 옮긴다(합동 그리기 FRD §1 불러오는 동안).
-- oid는 하나를 읽을 때마다 DB를 열두 번쯤 오간다. 다섯 명이 올린 한 장을 여는 데 왕복 68번, 5초가 걸렸다(2026-12-26, 왕복 70ms로 측정).
ALTER TABLE board_cell ADD COLUMN record_json text;
UPDATE board_cell SET record_json = convert_from(lo_get(record), 'UTF8');
ALTER TABLE board_cell ALTER COLUMN record_json SET NOT NULL;
-- 보관함 목록의 작은 그림에 쓰는 점. 비어 있는 것은 앱이 켜질 때 RouteShapeBackfill이 채운다.
ALTER TABLE board_cell ADD COLUMN thumb text;

-- 배포하는 동안과 되돌렸을 때 이전 서버는 record(oid)만 읽고 쓴다. 두 열을 DB가 맞춘다.
-- 이전 서버로 되돌릴 일이 없어지면 record와 이 함수들을 함께 지운다.
CREATE FUNCTION sync_board_cell_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF (TG_OP = 'INSERT' AND NEW.record_json IS NULL) OR (TG_OP = 'UPDATE' AND NEW.record IS DISTINCT FROM OLD.record) THEN
        -- 이전 서버가 썼다
        NEW.record_json := convert_from(lo_get(NEW.record), 'UTF8');
        NEW.thumb := NULL;
    ELSIF TG_OP = 'INSERT' OR NEW.record_json IS DISTINCT FROM OLD.record_json THEN
        NEW.record := lo_from_bytea(0, convert_to(NEW.record_json, 'UTF8'));
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER board_cell_record_synced
    BEFORE INSERT OR UPDATE ON board_cell
    FOR EACH ROW EXECUTE FUNCTION sync_board_cell_record();

-- V4의 트리거는 UPDATE 문에 record가 적혀 있을 때만 돈다. 이제 record를 위의 트리거가 바꾸므로 모든 UPDATE에서 본다.
DROP TRIGGER board_cell_record_removed ON board_cell;
CREATE TRIGGER board_cell_record_removed
    AFTER DELETE OR UPDATE ON board_cell
    FOR EACH ROW EXECUTE FUNCTION remove_board_cell_record();

-- 한 번 더로 시작했으면 앞의 것(FRD §8). previous_board_id는 하나에서 하나만 이어지는 것에만 있고, 이것은 늘 있다.
ALTER TABLE board ADD COLUMN again_of varchar(36);
UPDATE board SET again_of = previous_board_id;
CREATE INDEX idx_board_again_of ON board (again_of);
