-- 社員の振込口座（給与振込、個人事業主の報酬支払）。一人一口座、必要な社員だけ登録する
-- 敏感な情報のため社員表とは分け、権限 employee:bank を持つ人だけが参照・編集できる
create table employee_bank_account
(
    id             uuid primary key     default gen_random_uuid(),
    employee_id    uuid        not null references employee (id),
    -- 金融機関コード（4 桁）・名称
    bank_code      varchar(4)  not null check (bank_code ~ '^[0-9]{4}$'),
    bank_name      varchar(50) not null,
    -- 支店コード（3 桁）・名称。ゆうちょ銀行は振込用の店番・店名
    branch_code    varchar(3)  not null check (branch_code ~ '^[0-9]{3}$'),
    branch_name    varchar(50) not null,
    -- 預金種目：普通 / 当座 / 貯蓄
    account_type   varchar(10) not null check (account_type in ('ORDINARY', 'CHECKING', 'SAVINGS')),
    -- 口座番号（7 桁、先頭 0 埋め）
    account_number varchar(7)  not null check (account_number ~ '^[0-9]{7}$'),
    -- 口座名義（全角カタカナ・英大文字・数字・一部の記号）。振込データ作成時に半角へ変換する
    account_holder varchar(40) not null,
    version        bigint      not null default 0,
    created_at     timestamptz not null default now(),
    created_by     uuid,
    updated_at     timestamptz not null default now(),
    updated_by     uuid,
    deleted_at     timestamptz
);
create unique index uk_employee_bank_account_employee on employee_bank_account (employee_id) where deleted_at is null;
