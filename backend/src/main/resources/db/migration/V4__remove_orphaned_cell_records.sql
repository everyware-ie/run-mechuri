-- board_cell.record는 oid라서 내용이 별도의 큰 객체(large object)에 있다. 행을 지우거나 바꿔도 큰 객체는 남아서,
-- 칸을 빼거나 탈퇴한 뒤에도 올렸던 실제 경로가 DB에 남아 있었다(합동 그리기 FRD §5, §7).
-- 앱이 아니라 DB가 함께 지우게 해서 이전 서버로 되돌려도 남지 않게 한다.
CREATE FUNCTION remove_board_cell_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' OR NEW.record IS DISTINCT FROM OLD.record THEN
        -- 이미 없는 것을 지우려 하면 오류가 나서 칸 삭제와 탈퇴까지 막힌다. 있을 때만 지운다
        PERFORM lo_unlink(m.oid) FROM pg_largeobject_metadata m WHERE m.oid = OLD.record;
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER board_cell_record_removed
    AFTER DELETE OR UPDATE OF record ON board_cell
    FOR EACH ROW EXECUTE FUNCTION remove_board_cell_record();

-- 이미 남아 있는 것을 지운다. 이 DB에서 큰 객체를 쓰는 열은 board_cell.record 하나뿐이다.
SELECT lo_unlink(m.oid)
FROM pg_largeobject_metadata m
WHERE NOT EXISTS (SELECT 1 FROM board_cell c WHERE c.record = m.oid);
