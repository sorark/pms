-- 給与第 1 段階：給与マスタ（社員ごと、適用開始月で履歴）と住民税（特別徴収）。正社員・契約社員だけ（Service で検査）

create table employee_salary
(
    id                   uuid primary key        default gen_random_uuid(),
    employee_id          uuid           not null references employee (id),
    -- 適用開始月（月初日）。次の設定の前月まで有効
    start_month          date           not null check (extract(day from start_month) = 1),
    base_salary          numeric(15, 2) not null check (base_salary >= 0),
    currency             varchar(3)     not null,
    -- 固定残業：月の総作業時間がこの時間以内なら残業代は固定残業代に含まれる（両方設定か両方空）
    included_hours       numeric(6, 2) check (included_hours > 0),
    fixed_overtime_pay   numeric(15, 2) check (fixed_overtime_pay >= 0),
    -- 社会保険（健康保険・厚生年金）の加入と標準報酬月額
    social_insurance     boolean        not null default true,
    health_standard      numeric(15, 2) check (health_standard > 0),
    pension_standard     numeric(15, 2) check (pension_standard > 0),
    employment_insurance boolean        not null default true,
    -- 源泉所得税：甲欄 / 乙欄、扶養親族等の数
    tax_column           varchar(10)    not null check (tax_column in ('KO', 'OTSU')),
    dependents           integer        not null default 0 check (dependents between 0 and 20),
    note                 varchar(500),
    version              bigint         not null default 0,
    created_at           timestamptz    not null default now(),
    created_by           uuid,
    updated_at           timestamptz    not null default now(),
    updated_by           uuid,
    deleted_at           timestamptz,
    check ((included_hours is null) = (fixed_overtime_pay is null)),
    check (not social_insurance or (health_standard is not null and pension_standard is not null))
);
create unique index uk_employee_salary on employee_salary (employee_id, start_month) where deleted_at is null;

-- 手当（名称・金額・課税 / 非課税・割増賃金の基礎に含めるか）
create table employee_salary_allowance
(
    salary_id     uuid           not null references employee_salary (id),
    sort_order    integer        not null,
    name          varchar(50)    not null,
    amount        numeric(15, 2) not null check (amount >= 0),
    taxable       boolean        not null,
    overtime_base boolean        not null,
    deleted_at    timestamptz
);
create unique index uq_employee_salary_allowance on employee_salary_allowance (salary_id, sort_order) where deleted_at is null;

-- 住民税（特別徴収税額通知書）：年度 = 6 月〜翌年 5 月。6 月分と 7 月以降の毎月分
create table employee_resident_tax
(
    id             uuid primary key        default gen_random_uuid(),
    employee_id    uuid           not null references employee (id),
    fiscal_year    integer        not null check (fiscal_year between 2000 and 2100),
    june_amount    numeric(15, 2) not null check (june_amount >= 0),
    monthly_amount numeric(15, 2) not null check (monthly_amount >= 0),
    currency       varchar(3)     not null,
    note           varchar(500),
    version        bigint         not null default 0,
    created_at     timestamptz    not null default now(),
    created_by     uuid,
    updated_at     timestamptz    not null default now(),
    updated_by     uuid,
    deleted_at     timestamptz
);
create unique index uk_employee_resident_tax on employee_resident_tax (employee_id, fiscal_year) where deleted_at is null;
