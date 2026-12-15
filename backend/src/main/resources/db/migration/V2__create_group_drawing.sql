CREATE SEQUENCE board_member_seq START WITH 1 INCREMENT BY 50;
CREATE SEQUENCE board_cell_seq START WITH 1 INCREMENT BY 50;
CREATE SEQUENCE cell_report_seq START WITH 1 INCREMENT BY 50;
CREATE SEQUENCE account_hide_seq START WITH 1 INCREMENT BY 50;

CREATE TABLE board (
    id varchar(36) PRIMARY KEY,
    layout varchar(255) NOT NULL,
    week_start date NOT NULL,
    created_by bigint NOT NULL,
    created_at timestamp(6) with time zone NOT NULL
);

CREATE TABLE board_member (
    id bigint PRIMARY KEY,
    board_id varchar(255),
    account_id bigint,
    UNIQUE (board_id, account_id)
);

CREATE TABLE board_cell (
    id bigint PRIMARY KEY,
    board_id varchar(36) NOT NULL,
    slot integer NOT NULL,
    account_id bigint NOT NULL,
    display_name varchar(10) NOT NULL,
    background varchar(40) NOT NULL,
    crop_x double precision,
    crop_y double precision,
    photo_file varchar(255),
    caption varchar(80),
    route_scale double precision,
    show_time boolean,
    show_pace boolean,
    route_style varchar(10),
    record oid NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    UNIQUE (board_id, slot),
    UNIQUE (board_id, account_id)
);

CREATE TABLE cell_report (
    id bigint PRIMARY KEY,
    board_id varchar(255),
    slot integer NOT NULL,
    reported_account_id bigint,
    reporter_id bigint,
    reason varchar(255),
    created_at timestamp(6) with time zone
);

CREATE TABLE account_hide (
    id bigint PRIMARY KEY,
    account_id bigint,
    hidden_account_id bigint,
    UNIQUE (account_id, hidden_account_id)
);
