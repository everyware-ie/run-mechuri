-- 2026 러닝 리캡(리캡 FRD §8 서버에 저장하는 것).
-- 리캡에 쓴 건강 앱 달리기. 재설치 뒤 리캡을 다시 만들 때 쓴다. 서버는 내용을 해석하지 않는다.
CREATE SEQUENCE recap_run_seq START WITH 1 INCREMENT BY 50;
CREATE TABLE recap_run (
    id bigint PRIMARY KEY,
    account_id bigint NOT NULL REFERENCES account (id) ON DELETE CASCADE,
    health_id varchar(100) NOT NULL,
    payload text NOT NULL,
    uploaded_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT uq_recap_run_account_id_health_id UNIQUE (account_id, health_id)
);

-- 리캡을 만든 때와 공유 창을 연 때. 생성자 수, 공유 창을 연 비율, 많이 공유한 카드를 본다
CREATE SEQUENCE recap_event_seq START WITH 1 INCREMENT BY 50;
CREATE TABLE recap_event (
    id bigint PRIMARY KEY,
    account_id bigint NOT NULL REFERENCES account (id) ON DELETE CASCADE,
    kind varchar(20) NOT NULL,
    card varchar(20),
    happened_at timestamp(6) with time zone NOT NULL,
    CHECK (kind IN ('CREATED', 'SHARE_OPENED'))
);
CREATE INDEX idx_recap_event_account_id ON recap_event (account_id);
