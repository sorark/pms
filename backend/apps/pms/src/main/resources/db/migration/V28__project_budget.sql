-- プロジェクト第 3 段階：社員の原価単価（履歴）とプロジェクト予算

-- 社員の原価単価（時間単価）。適用開始月から次の単価の前月まで有効。正社員・契約社員だけ（Service で検査）。
-- BP・個人事業主の原価は発注・仕入で計上するので登録しない
create table employee_cost_rate
(
    id          uuid primary key       default gen_random_uuid(),
    employee_id uuid          not null references employee (id),
    -- 適用開始月（月初日）
    start_month date          not null check (extract(day from start_month) = 1),
    hourly_rate numeric(15, 2) not null check (hourly_rate >= 0),
    currency    varchar(3)    not null,
    note        varchar(500),
    version     bigint        not null default 0,
    created_at  timestamptz   not null default now(),
    created_by  uuid,
    updated_at  timestamptz   not null default now(),
    updated_by  uuid,
    deleted_at  timestamptz
);
create unique index uk_employee_cost_rate on employee_cost_rate (employee_id, start_month) where deleted_at is null;

-- プロジェクト予算（プロジェクト全体で 1 つ）：売上・原価（税抜）・工数（時間）。未設定は空
alter table project
    add column budget_sales    numeric(15, 2) check (budget_sales >= 0),
    add column budget_cost     numeric(15, 2) check (budget_cost >= 0),
    add column budget_hours    numeric(9, 2) check (budget_hours >= 0),
    add column budget_currency varchar(3);
