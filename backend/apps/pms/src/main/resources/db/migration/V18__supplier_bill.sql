-- 仕入（協力会社から受け取った請求書の計上）：発注 × 対象月で一件
-- 事業部（purchase:edit）が下書きを登録し、経理（payable:edit）が先方の請求書と照合して確定すると買掛金になる
-- 明細は発注明細から引き継ぎ、上下割の明細は稼働時間で精算する（請求書と対称）
-- 共通列：乐观锁 version、创建 / 更新信息（AuditableEntity）、逻辑删除 deleted_at

-- 仕入番号の採番：年ごとの連番（B2026-0001）。年は登録日（業務時区）の年
create table supplier_bill_number
(
    year    int primary key,
    last_no int not null
);

create table supplier_bill
(
    id                  uuid primary key        default gen_random_uuid(),
    number              varchar(20)    not null,
    purchase_order_id   uuid           not null references purchase_order (id),
    -- 仕入先（発注の発注先を写す）
    partner_id          uuid           not null references partner (id),
    -- 対象月（月初日）
    billing_month       date           not null check (extract(day from billing_month) = 1),
    -- 先方の請求日・請求番号
    bill_date           date           not null,
    supplier_invoice_no varchar(50),
    -- 支払予定日（省略時は発注の支払条件から計算）
    due_date            date           not null,
    status              varchar(20)    not null check (status in ('DRAFT', 'CONFIRMED')),
    currency            varchar(3)     not null,
    -- 消費税の端数処理（先方の請求書に合わせる）：切り捨て / 四捨五入 / 切り上げ
    tax_rounding        varchar(10)    not null check (tax_rounding in ('DOWN', 'HALF_UP', 'UP')),
    subtotal            numeric(15, 2) not null,
    tax                 numeric(15, 2) not null,
    total               numeric(15, 2) not null,
    note                varchar(1000),
    confirmed_at        timestamptz,
    confirmed_by        uuid,
    version             bigint         not null default 0,
    created_at          timestamptz    not null default now(),
    created_by          uuid,
    updated_at          timestamptz    not null default now(),
    updated_by          uuid,
    deleted_at          timestamptz
);
create unique index uk_supplier_bill_number on supplier_bill (number) where deleted_at is null;
-- 同じ発注の同じ対象月は一件
create unique index uk_supplier_bill_order_month on supplier_bill (purchase_order_id, billing_month) where deleted_at is null;
create index idx_supplier_bill_partner on supplier_bill (partner_id);
create index idx_supplier_bill_billing_month on supplier_bill (billing_month);
create index idx_supplier_bill_due_date on supplier_bill (due_date);
create index idx_supplier_bill_updated_at on supplier_bill (updated_at);

-- 仕入明細。purchase_line_id は発注明細（purchase_order_line.line_id）
-- 精算（発注明細が上下割のとき）：稼働時間を入力し、基準時間・単価は保存時に発注明細から写す。精算額は超過は正、控除は負
create table supplier_bill_line
(
    bill_id           uuid           not null references supplier_bill (id),
    sort_order        int            not null,
    line_id           uuid           not null,
    purchase_line_id  uuid,
    item              varchar(100)   not null,
    employee_id       uuid references employee (id),
    unit              varchar(10)    not null check (unit in ('MONTH', 'HOUR', 'LOT')),
    unit_price        numeric(15, 2) not null check (unit_price >= 0),
    quantity          numeric(9, 2)  not null check (quantity >= 0),
    -- 単価 × 数量（通貨の小数位で切り捨て）
    amount            numeric(15, 2) not null,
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
create unique index uq_supplier_bill_line on supplier_bill_line (bill_id, sort_order) where deleted_at is null;
create index idx_supplier_bill_line_purchase_line on supplier_bill_line (purchase_line_id);

-- 添付（先方の請求書など）
create table supplier_bill_file
(
    bill_id    uuid not null references supplier_bill (id),
    sort_order int  not null,
    file_id    uuid not null,
    deleted_at timestamptz
);
create unique index uq_supplier_bill_file on supplier_bill_file (bill_id, sort_order) where deleted_at is null;
