-- 受注（第 1 阶段：承認なし、状態は権限を持つ人が直接変更）と受注明細・添付
-- 金額はすべて税抜（消費税は請求時に計算）。金額と通貨は対で持つ（明細の金額は受注の通貨）
-- 共通列：乐观锁 version、创建 / 更新信息（AuditableEntity）、逻辑删除 deleted_at

-- 受注番号の採番：年ごとの連番（J2026-0001）。年は登録日（業務時区）の年
create table sales_order_number
(
    year    int primary key,
    last_no int not null
);

create table sales_order
(
    id                uuid primary key      default gen_random_uuid(),
    number            varchar(20)  not null,
    -- 顧客（区分が顧客の取引先）
    partner_id        uuid         not null references partner (id),
    title             varchar(200) not null,
    -- 契約形態：準委任 / 請負 / 派遣 / 保守・その他
    contract_type     varchar(20)  not null check (contract_type in ('QUASI_MANDATE', 'CONTRACT_WORK', 'DISPATCH', 'OTHER')),
    -- 状態：見込み / 受注 / 完了 / 失注 / 取消
    status            varchar(20)  not null check (status in ('PROSPECT', 'ORDERED', 'COMPLETED', 'LOST', 'CANCELLED')),
    -- 受注日（状態が受注・完了のときは必須、Service で検査）
    order_date        date,
    -- 受注期間（契約期間）
    start_date        date         not null,
    end_date          date         not null,
    -- 担当部署・営業担当（社員）
    dept_id           uuid         not null references dept (id),
    owner_id          uuid         not null references employee (id),
    -- 先方の注文書番号
    customer_order_no varchar(50),
    currency          varchar(3)   not null,
    -- 受注金額（税抜）：明細金額の合計（Service で計算）
    amount            numeric(15, 2) not null,
    note              varchar(1000),
    version           bigint       not null default 0,
    created_at        timestamptz  not null default now(),
    created_by        uuid,
    updated_at        timestamptz  not null default now(),
    updated_by        uuid,
    deleted_at        timestamptz,
    check (end_date >= start_date)
);
create unique index uk_sales_order_number on sales_order (number) where deleted_at is null;
create index idx_sales_order_partner on sales_order (partner_id);
create index idx_sales_order_owner on sales_order (owner_id);
create index idx_sales_order_dept on sales_order (dept_id);
create index idx_sales_order_start_date on sales_order (start_date);
create index idx_sales_order_updated_at on sales_order (updated_at);

-- 受注明細（受注の編集画面で行を追加・削除、順序は sort_order）。line_id は編集しても変わらない明細の ID（将来の売上計上などから参照）
-- 受注は逻辑删除のため、集合表も deleted_at を持つ（Hibernate が行を削除するときに削除時刻を書き込む）
create table sales_order_line
(
    order_id       uuid           not null references sales_order (id),
    sort_order     int            not null,
    line_id        uuid           not null,
    item           varchar(100)   not null,
    -- 担当要員（社員・BP、未定のときは空）
    employee_id    uuid references employee (id),
    -- 単位：人月 / 時間 / 式
    unit           varchar(10)    not null check (unit in ('MONTH', 'HOUR', 'LOT')),
    unit_price     numeric(15, 2) not null check (unit_price >= 0),
    quantity       numeric(9, 2)  not null check (quantity > 0),
    -- 金額 = 単価 × 数量（通貨の小数位で切り捨て、Service で計算）
    amount         numeric(15, 2) not null,
    -- 明細期間（空は受注期間と同じ）
    start_date     date,
    end_date       date,
    -- 精算条件（単位が人月のときだけ）：精算なし / 上下割（基準時間 下限〜上限、超過単価・控除単価）
    settlement     varchar(10)    not null check (settlement in ('NONE', 'RANGE')),
    lower_hours    numeric(4, 1),
    upper_hours    numeric(4, 1),
    excess_rate    numeric(15, 2),
    deduction_rate numeric(15, 2),
    note           varchar(500),
    deleted_at     timestamptz
);
create unique index uq_sales_order_line on sales_order_line (order_id, sort_order) where deleted_at is null;
create index idx_sales_order_line_id on sales_order_line (line_id);
create index idx_sales_order_line_employee on sales_order_line (employee_id);

-- 添付（注文書・見積書など）：ファイル ID（sys.file_object）の一覧
create table sales_order_file
(
    order_id   uuid not null references sales_order (id),
    sort_order int  not null,
    file_id    uuid not null,
    deleted_at timestamptz
);
create unique index uq_sales_order_file on sales_order_file (order_id, sort_order) where deleted_at is null;
