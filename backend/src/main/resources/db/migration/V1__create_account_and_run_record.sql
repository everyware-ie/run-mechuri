CREATE SEQUENCE account_seq START WITH 1 INCREMENT BY 50;
CREATE SEQUENCE run_record_seq START WITH 1 INCREMENT BY 50;

CREATE TABLE account (
    id bigint PRIMARY KEY,
    provider varchar(255) NOT NULL,
    provider_user_id varchar(255) NOT NULL,
    nickname varchar(10) UNIQUE,
    UNIQUE (provider, provider_user_id),
    CHECK (provider IN ('APPLE', 'KAKAO'))
);

CREATE TABLE run_record (
    id bigint PRIMARY KEY,
    account_id bigint NOT NULL,
    record_id varchar(100) NOT NULL,
    payload text NOT NULL,
    uploaded_at timestamp(6) with time zone NOT NULL,
    UNIQUE (account_id, record_id)
);
