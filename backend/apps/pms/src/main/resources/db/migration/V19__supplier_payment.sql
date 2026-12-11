-- 支払（協力会社への支払と仕入への消込）、取引先の振込手数料の負担、自社の振込元（全銀 総合振込データ）

-- 振込手数料の負担：OURS 当方負担（請求額どおり振り込む）/ THEIRS 先方負担（手数料を差し引いて振り込む）
alter table partner
    add column transfer_fee_bearer varchar(10) not null default 'OURS'
        check (transfer_fee_bearer in ('OURS', 'THEIRS'));

-- 振込元（総合振込の依頼人）：委託者コード（銀行が付与する 10 桁）・依頼人名（カナ）・振込元口座
-- 先方負担の取引先に振り込むときに差し引く手数料の既定額（支払登録時の初期値。支払ごとに変更できる）
alter table company_profile
    add column payer_client_code    varchar(10) check (payer_client_code ~ '^[0-9]{10}$'),
    add column payer_client_name    varchar(40),
    add column payer_bank_code      varchar(4) check (payer_bank_code ~ '^[0-9]{4}$'),
    add column payer_bank_name      varchar(50),
    add column payer_branch_code    varchar(3) check (payer_branch_code ~ '^[0-9]{3}$'),
    add column payer_branch_name    varchar(50),
    add column payer_account_type   varchar(10) check (payer_account_type in ('ORDINARY', 'CHECKING', 'SAVINGS')),
    add column payer_account_number varchar(7) check (payer_account_number ~ '^[0-9]{7}$'),
    add column transfer_fee         numeric(15, 2) check (transfer_fee >= 0),
    -- 振込元は全項目そろっているか、すべて空
    add constraint ck_company_payer check (
        (payer_client_code is null and payer_client_name is null and payer_bank_code is null and
         payer_bank_name is null and payer_branch_code is null and payer_branch_name is null and
         payer_account_type is null and payer_account_number is null)
            or
        (payer_client_code is not null and payer_client_name is not null and payer_bank_code is not null and
         payer_bank_name is not null and payer_branch_code is not null and payer_branch_name is not null and
         payer_account_type is not null and payer_account_number is not null));

-- 支払：協力会社への一回の振込（または他の方法での支払）。支払額は消込額の合計
create table supplier_payment
(
    id           uuid primary key        default gen_random_uuid(),
    partner_id   uuid           not null references partner (id),
    payment_date date           not null,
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
create index idx_supplier_payment_partner on supplier_payment (partner_id);
create index idx_supplier_payment_date on supplier_payment (payment_date);

-- 消込：仕入に充当した額（振り込んだ額）と、先方負担で差し引いた振込手数料。仕入の支払済み額は amount + fee
create table supplier_payment_allocation
(
    payment_id uuid           not null references supplier_payment (id),
    sort_order int            not null,
    bill_id    uuid           not null references supplier_bill (id),
    amount     numeric(15, 2) not null check (amount >= 0),
    fee        numeric(15, 2) not null default 0 check (fee >= 0),
    deleted_at timestamptz,
    check (amount + fee > 0)
);
create unique index uq_supplier_payment_allocation on supplier_payment_allocation (payment_id, sort_order) where deleted_at is null;
create index idx_supplier_payment_allocation_bill on supplier_payment_allocation (bill_id);

-- 仕入の支払済み額（消込額 + 手数料の合計。支払の登録・変更・削除時に再計算する）
alter table supplier_bill
    add column paid_amount numeric(15, 2) not null default 0;
create index idx_supplier_bill_due on supplier_bill (due_date) where deleted_at is null;
