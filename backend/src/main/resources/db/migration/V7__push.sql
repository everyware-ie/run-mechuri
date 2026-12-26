-- 알림(합동 그리기 FRD §16).
-- 기기 하나에 계정 하나다. 다른 계정으로 로그인하면 주인이 바뀐다.
CREATE TABLE push_device (
    token varchar(200) NOT NULL PRIMARY KEY,
    account_id bigint NOT NULL REFERENCES account (id) ON DELETE CASCADE,
    updated_at timestamp(6) with time zone NOT NULL
);
CREATE INDEX idx_push_device_account_id ON push_device (account_id);

-- 알릴 일. 한 사람이 한 장에 처음 올린 것과 한 번 더 시작한 것을 한 번씩만 적는다.
-- 밤에 생긴 것은 announced_at을 비워 두고 아침에 알린다.
CREATE SEQUENCE board_news_seq START WITH 1 INCREMENT BY 50;
CREATE TABLE board_news (
    id bigint NOT NULL PRIMARY KEY,
    board_id varchar(36) NOT NULL REFERENCES board (id) ON DELETE CASCADE,
    account_id bigint NOT NULL,
    kind varchar(20) NOT NULL,
    happened_at timestamp(6) with time zone NOT NULL,
    announced_at timestamp(6) with time zone,
    CONSTRAINT uq_board_news_board_id_account_id_kind UNIQUE (board_id, account_id, kind)
);

ALTER TABLE board ADD COLUMN closing_pushed_at timestamp(6) with time zone;
ALTER TABLE board ADD COLUMN done_pushed_at timestamp(6) with time zone;
-- 이 사람에게 이 한 장의 `올렸어요`를 마지막으로 소리 내어 알린 때
ALTER TABLE board_member ADD COLUMN alerted_at timestamp(6) with time zone;

-- 이미 올라와 있는 러닝을 다시 꾸밀 때 새로 올린 것으로 알리지 않는다
INSERT INTO board_news (id, board_id, account_id, kind, happened_at, announced_at)
SELECT nextval('board_news_seq'), c.board_id, c.account_id, 'UPLOAD', now(), now() FROM board_cell c;
