-- 経費精算：社員（正社員・契約社員）が立て替えた経費の精算。本人が申請 → 承認（expense:approve）→ 経理が確認（expense:pay）。
-- 承認中・差し戻し・却下は框架の承認（sys.approval、subject_key = 'expense:' || id）で判断し、ここでは
-- 入力中 / 承認済み / 経理確認済みだけを持つ。支払（全銀データ）は第 2 阶段

-- 経費番号の年ごとの連番（K2026-0001）
create table expense_claim_number
(
    year    int primary key,
    last_no int not null
);

create table expense_claim
(
    id           uuid primary key        default gen_random_uuid(),
    number       varchar(20)    not null,
    -- 申請者（社員）
    employee_id  uuid           not null references employee (id),
    title        varchar(100)   not null,
    currency     varchar(3)     not null,
    -- 合計（明細の合計、税込、Service で計算）
    total_amount numeric(15, 2) not null default 0,
    -- OPEN：入力中（未申請・承認中・差し戻し・却下を含む） / APPROVED：承認済み / CONFIRMED：経理確認済み
    status       varchar(20)    not null check (status in ('OPEN', 'APPROVED', 'CONFIRMED')),
    note         varchar(500),
    approved_at  timestamptz,
    approved_by  uuid,
    confirmed_at timestamptz,
    confirmed_by uuid,
    version      bigint         not null default 0,
    created_at   timestamptz    not null default now(),
    created_by   uuid,
    updated_at   timestamptz    not null default now(),
    updated_by   uuid,
    deleted_at   timestamptz
);
create unique index uk_expense_claim_number on expense_claim (number) where deleted_at is null;
create index idx_expense_claim_employee on expense_claim (employee_id);
create index idx_expense_claim_updated_at on expense_claim (updated_at);

-- 明細：利用日・区分・内容（交通費は区間）・支払先・金額（税込）
create table expense_line
(
    claim_id     uuid           not null references expense_claim (id),
    sort_order   int            not null,
    expense_date date           not null,
    category     varchar(20)    not null check (category in
                                                ('TRANSPORT', 'LODGING', 'ENTERTAINMENT', 'MEETING', 'SUPPLIES', 'BOOKS',
                                                 'OTHER')),
    description  varchar(200)   not null,
    payee        varchar(100),
    amount       numeric(15, 2) not null check (amount > 0),
    note         varchar(200),
    deleted_at   timestamptz
);
create unique index uq_expense_line on expense_line (claim_id, sort_order) where deleted_at is null;

-- 添付（領収書など、任意）
create table expense_claim_file
(
    claim_id   uuid not null references expense_claim (id),
    sort_order int  not null,
    file_id    uuid not null,
    deleted_at timestamptz
);
create unique index uq_expense_claim_file on expense_claim_file (claim_id, sort_order) where deleted_at is null;
