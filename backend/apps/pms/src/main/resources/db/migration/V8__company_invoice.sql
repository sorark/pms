-- 自社情報（請求書に記載する発行者の情報。一行のみ）と請求書
-- 共通列：乐观锁 version、创建 / 更新信息（AuditableEntity）

create table company_profile
(
    id             int primary key check (id = 1),
    name           varchar(200) not null,
    -- 適格請求書発行事業者の登録番号（T + 13 桁）
    invoice_number varchar(14),
    postal_code    varchar(8),
    address        varchar(300),
    phone          varchar(20),
    version        bigint       not null default 0,
    created_at     timestamptz  not null default now(),
    created_by     uuid,
    updated_at     timestamptz  not null default now(),
    updated_by     uuid
);

-- 振込先口座（請求書に記載、複数可、順序は sort_order）
create table company_bank_account
(
    company_id     int         not null references company_profile (id),
    sort_order     int         not null,
    bank_name      varchar(50) not null,
    branch_name    varchar(50) not null,
    account_type   varchar(10) not null check (account_type in ('ORDINARY', 'CHECKING', 'SAVINGS')),
    account_number varchar(7)  not null,
    account_holder varchar(40) not null,
    primary key (company_id, sort_order)
);

-- 請求番号の採番：年ごとの連番（S2026-0001）。確定（発行）時に採番するので欠番が出ない
create table invoice_number
(
    year    int primary key,
    last_no int not null
);

-- 請求書（第 1 阶段：下書き → 確定（発行）→ 取消。承認・入金管理は第 2 阶段）
-- 金額：小計（税抜）＋ 消費税 ＝ 合計。消費税は税区分ごとに合計してから一回だけ端数処理（切り捨て）
create table invoice
(
    id                  uuid primary key        default gen_random_uuid(),
    -- 請求番号：下書きは空、確定時に採番
    number              varchar(20),
    -- 顧客・請求先担当者（取引先の先方担当者）・受注（受注から作成したとき）
    partner_id          uuid           not null references partner (id),
    contact_id          uuid,
    order_id            uuid references sales_order (id),
    title               varchar(200)   not null,
    -- 対象月（月初日）
    billing_month       date           not null check (extract(day from billing_month) = 1),
    invoice_date        date           not null,
    due_date            date           not null,
    status              varchar(20)    not null check (status in ('DRAFT', 'ISSUED', 'CANCELLED')),
    currency            varchar(3)     not null,
    subtotal            numeric(15, 2) not null,
    tax                 numeric(15, 2) not null,
    total               numeric(15, 2) not null,
    note                varchar(1000),
    -- 確定時の宛名（確定後に取引先を変更しても請求書の表示は変わらない）
    bill_to_name        varchar(200),
    bill_to_postal_code varchar(8),
    bill_to_address     varchar(300),
    bill_to_contact     varchar(100),
    issued_at           timestamptz,
    issued_by           uuid,
    version             bigint         not null default 0,
    created_at          timestamptz    not null default now(),
    created_by          uuid,
    updated_at          timestamptz    not null default now(),
    updated_by          uuid,
    deleted_at          timestamptz,
    check (due_date >= invoice_date)
);
create unique index uk_invoice_number on invoice (number) where deleted_at is null and number is not null;
create index idx_invoice_partner on invoice (partner_id);
create index idx_invoice_order on invoice (order_id);
create index idx_invoice_billing_month on invoice (billing_month);
create index idx_invoice_updated_at on invoice (updated_at);

-- 請求明細。order_line_id は受注明細（sales_order_line.line_id）：同じ受注明細は同じ対象月に一度だけ請求できる（Service で検査）
-- 精算（受注明細が上下割のとき）：稼働時間を入力し、基準時間・単価は保存時に受注明細から写す。精算額は超過は正、控除は負
create table invoice_line
(
    invoice_id        uuid           not null references invoice (id),
    sort_order        int            not null,
    line_id           uuid           not null,
    order_line_id     uuid,
    item              varchar(100)   not null,
    unit              varchar(10)    not null check (unit in ('MONTH', 'HOUR', 'LOT')),
    unit_price        numeric(15, 2) not null check (unit_price >= 0),
    quantity          numeric(9, 2)  not null check (quantity >= 0),
    -- 単価 × 数量（通貨の小数位で切り捨て）
    amount            numeric(15, 2) not null,
    -- 税区分：標準税率 10% / 軽減税率 8% / 対象外
    tax_category      varchar(10)    not null check (tax_category in ('STANDARD', 'REDUCED', 'EXEMPT')),
    work_hours        numeric(5, 2),
    lower_hours       numeric(4, 1),
    upper_hours       numeric(4, 1),
    excess_rate       numeric(15, 2),
    deduction_rate    numeric(15, 2),
    settlement_amount numeric(15, 2),
    note              varchar(500),
    deleted_at        timestamptz
);
create unique index uq_invoice_line on invoice_line (invoice_id, sort_order) where deleted_at is null;
create index idx_invoice_line_order_line on invoice_line (order_line_id);
