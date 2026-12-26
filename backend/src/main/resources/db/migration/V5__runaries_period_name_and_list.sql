-- 러너리즈 개편(합동 그리기 FRD §1, §2, §5, §7, §8). 열을 더하기만 한다.
-- 배포하는 동안과 되돌렸을 때 이전 서버가 새 열을 모른 채 행을 넣을 수 있어 NOT NULL을 걸지 않는다.
-- 비어 있는 값은 앱이 켜질 때 RouteShapeBackfill이 채운다.
ALTER TABLE board ADD COLUMN start_date date;
ALTER TABLE board ADD COLUMN end_date date;
ALTER TABLE board ADD COLUMN name varchar(80);
ALTER TABLE board ADD COLUMN previous_board_id varchar(36);
UPDATE board SET start_date = week_start, end_date = week_start + 6;
ALTER TABLE board ADD CONSTRAINT uq_board_previous_board_id UNIQUE (previous_board_id);

ALTER TABLE board_member ADD COLUMN custom_name varchar(80);
ALTER TABLE board_member ADD COLUMN joined_at timestamp(6) with time zone;
ALTER TABLE board_member ADD COLUMN removed_at timestamp(6) with time zone;
CREATE INDEX idx_board_member_account_id ON board_member (account_id);

-- 앱 프리셋 id는 16자까지다
ALTER TABLE board_cell ALTER COLUMN route_style TYPE varchar(20);
ALTER TABLE board_cell ADD COLUMN shape_only boolean;
