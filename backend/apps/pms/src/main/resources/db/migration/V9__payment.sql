-- 入金と消込（請求書への充当）
-- 一回の入金を同じ顧客の複数の請求書に消込できる（一部入金も可）。振込手数料（先方が差し引いた額）は消込額と別に記録し、請求書の入金済み額に含める

create table payment
(
    id           uuid primary key        default gen_random_uuid(),
    partner_id   uuid           not null references partner (id),
    payment_date date           not null,
    -- 入金額（口座に入った額）
    amount       numeric(15, 2) not null check (amount > 0),
    currency     varchar(3)     not null,
    method       varchar(20)    not null check (method in ('TRANSFER', 'OTHER')),
    note         varchar(500),
    version      bigint         not null default 0,
    created_at   timestamptz    not null default now(),
    created_by   uuid,
    updated_at   timestamptz    not null default now(),
    updated_by   uuid,
    deleted_at   timestamptz
);
create index idx_payment_partner on payment (partner_id);
create index idx_payment_date on payment (payment_date);

-- 消込：入金のうち請求書に充当した額と、その請求書について先方が差し引いた振込手数料
create table payment_allocation
(
    payment_id uuid           not null references payment (id),
    sort_order int            not null,
    invoice_id uuid           not null references invoice (id),
    amount     numeric(15, 2) not null check (amount >= 0),
    fee        numeric(15, 2) not null default 0 check (fee >= 0),
    deleted_at timestamptz,
    check (amount + fee > 0)
);
create unique index uq_payment_allocation on payment_allocation (payment_id, sort_order) where deleted_at is null;
create index idx_payment_allocation_invoice on payment_allocation (invoice_id);

-- 請求書の入金済み額（消込額 + 手数料の合計。入金の登録・変更・削除時に再計算する）
alter table invoice
    add column paid_amount numeric(15, 2) not null default 0;
