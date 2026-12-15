-- 旅費交通費精算：経費精算（expense_claim）と同じ申請・承認・経理確認・支払の流れで、社員ごと・月ごとに 1 件。
-- 明細は交通費（区間・往復）・宿泊費・日当（旅費規程の定額）。支払の全銀データは経費精算と合わせて社員ごとに合計する

-- 種類：EXPENSE 経費精算 / TRAVEL 旅費交通費精算（対象月あり）
alter table expense_claim
    add column kind         varchar(20) not null default 'EXPENSE' check (kind in ('EXPENSE', 'TRAVEL')),
    add column target_month date check (extract(day from target_month) = 1),
    add constraint expense_claim_travel_month_check check ((kind = 'TRAVEL') = (target_month is not null));
create unique index uk_expense_claim_travel_month on expense_claim (employee_id, target_month)
    where kind = 'TRAVEL' and deleted_at is null;
create index idx_expense_claim_kind on expense_claim (kind);

-- 旅費交通費の番号の年ごとの連番（T2026-0001）
create table travel_claim_number
(
    year    int primary key,
    last_no int not null
);

-- 旅費交通費の明細。交通費は 片道運賃 × (往復なら 2)、宿泊費は入力額、日当は旅費規程の定額（Service で計算）
create table travel_line
(
    claim_id    uuid           not null references expense_claim (id),
    sort_order  int            not null,
    line_date   date           not null,
    -- TRANSPORT 交通費 / LODGING 宿泊費 / PER_DIEM_DAY 日当（日帰り）/ PER_DIEM_STAY 日当（宿泊）
    type        varchar(20)    not null check (type in ('TRANSPORT', 'LODGING', 'PER_DIEM_DAY', 'PER_DIEM_STAY')),
    -- 交通手段（交通費のみ）
    transport   varchar(20) check (transport in ('TRAIN', 'BUS', 'TAXI', 'SHINKANSEN', 'AIRPLANE', 'OTHER')),
    from_place  varchar(100),
    to_place    varchar(100),
    round_trip  boolean        not null default false,
    -- 入力額（交通費は片道運賃、宿泊費は金額、日当は規程額）
    unit_amount numeric(15, 2) not null check (unit_amount > 0),
    amount      numeric(15, 2) not null check (amount > 0),
    -- 訪問先・目的（宿泊費は宿泊先など）
    purpose     varchar(200)   not null,
    note        varchar(200),
    order_id    uuid references sales_order (id),
    project_id  uuid references project (id),
    deleted_at  timestamptz
);
create unique index uq_travel_line on travel_line (claim_id, sort_order) where deleted_at is null;
create index idx_travel_line_order on travel_line (order_id);
create index idx_travel_line_project on travel_line (project_id);

-- 旅費規程：日当（日帰り・宿泊）と宿泊費の上限（1 泊、超えると画面で注意）。適用開始月から次の設定の前月まで有効。
-- 金額は既定の通貨
create table travel_rule
(
    id            uuid primary key        default gen_random_uuid(),
    start_month   date           not null check (extract(day from start_month) = 1),
    per_diem_day  numeric(15, 2) check (per_diem_day > 0),
    per_diem_stay numeric(15, 2) check (per_diem_stay > 0),
    lodging_limit numeric(15, 2) check (lodging_limit > 0),
    note          varchar(500),
    version       bigint         not null default 0,
    created_at    timestamptz    not null default now(),
    created_by    uuid,
    updated_at    timestamptz    not null default now(),
    updated_by    uuid,
    deleted_at    timestamptz
);
create unique index uk_travel_rule on travel_rule (start_month) where deleted_at is null;

-- 経費・旅費交通費の明細をまとめた原価の明細（月度粗利・プロジェクトの実績と予算で使う。削除済みの明細は含まない）。
-- category は経費の区分、旅費交通費は TRANSPORT / LODGING / PER_DIEM
create view expense_cost_line as
select claim_id, expense_date as line_date, category, description, amount, order_id, project_id
from expense_line
where deleted_at is null
union all
select claim_id,
       line_date,
       case type when 'TRANSPORT' then 'TRANSPORT' when 'LODGING' then 'LODGING' else 'PER_DIEM' end,
       purpose,
       amount,
       order_id,
       project_id
from travel_line
where deleted_at is null;
