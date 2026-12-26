-- 응원(합동 그리기 FRD §15). 한 사람이 러닝 하나에 하나만 보낸다.
-- 되돌린 이전 서버가 응원을 모른 채 칸을 지울 수 있어, 칸이 지워지면 응원도 함께 지워지게 둔다.
CREATE SEQUENCE cheer_seq START WITH 1 INCREMENT BY 50;
CREATE TABLE cheer (
    id bigint NOT NULL PRIMARY KEY,
    cell_id bigint NOT NULL REFERENCES board_cell (id) ON DELETE CASCADE,
    account_id bigint NOT NULL,
    kind varchar(20) NOT NULL,
    sent_at timestamp(6) with time zone NOT NULL,
    seen_at timestamp(6) with time zone,
    CONSTRAINT uq_cheer_cell_id_account_id UNIQUE (cell_id, account_id)
);
CREATE INDEX idx_cheer_account_id ON cheer (account_id);
