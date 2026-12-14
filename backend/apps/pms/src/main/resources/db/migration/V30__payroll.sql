-- 給与第 2 段階：料率・基準（適用開始月で履歴）、源泉徴収税額表（月額表、年ごとに取り込み）、毎月の給与計算

-- 社会保険料率（労使合計、%）・雇用保険料率（被保険者負担分、%）・月平均所定労働時間・割増率
create table payroll_rate
(
    id                uuid primary key       default gen_random_uuid(),
    -- 適用開始月（月初日）。勤務月がこの月以降の給与に適用する
    start_month       date          not null check (extract(day from start_month) = 1),
    health_rate       numeric(6, 3) not null check (health_rate >= 0),
    care_rate         numeric(6, 3) not null check (care_rate >= 0),
    pension_rate      numeric(6, 3) not null check (pension_rate >= 0),
    child_rate        numeric(6, 3) not null check (child_rate >= 0),
    employment_rate   numeric(6, 3) not null check (employment_rate >= 0),
    monthly_hours     numeric(6, 2) not null check (monthly_hours > 0),
    overtime_premium  numeric(4, 2) not null check (overtime_premium >= 1),
    holiday_premium   numeric(4, 2) not null check (holiday_premium >= 1),
    note              varchar(500),
    version           bigint        not null default 0,
    created_at        timestamptz   not null default now(),
    created_by        uuid,
    updated_at        timestamptz   not null default now(),
    updated_by        uuid,
    deleted_at        timestamptz
);
create unique index uk_payroll_rate on payroll_rate (start_month) where deleted_at is null;

-- 源泉徴収税額表（月額表）。社会保険料等控除後の給与等の金額 lower 以上 upper 未満の行：
-- 甲欄（扶養親族等 0〜7 人）= ko_n + (金額 − lower) × ko_rate%、乙欄 = otsu + (金額 − lower) × otsu_rate%（円未満切り捨て）
create table withholding_tax_row
(
    year       integer        not null check (year between 2000 and 2100),
    lower      numeric(15, 2) not null,
    upper      numeric(15, 2),
    ko0        numeric(15, 2) not null,
    ko1        numeric(15, 2) not null,
    ko2        numeric(15, 2) not null,
    ko3        numeric(15, 2) not null,
    ko4        numeric(15, 2) not null,
    ko5        numeric(15, 2) not null,
    ko6        numeric(15, 2) not null,
    ko7        numeric(15, 2) not null,
    otsu       numeric(15, 2) not null,
    ko_rate    numeric(6, 3)  not null default 0,
    otsu_rate  numeric(6, 3)  not null default 0,
    deleted_at timestamptz
);
create index ix_withholding_tax_row on withholding_tax_row (year, lower) where deleted_at is null;

-- 税額表の取り込み記録（年ごと。取り込み直すと前の行は論理削除）
create table withholding_tax_table
(
    year        integer primary key check (year between 2000 and 2100),
    row_count   integer     not null,
    note        varchar(200),
    imported_at timestamptz not null default now(),
    imported_by uuid
);

-- 毎月の給与計算（勤務月ごと 1 件）。下書き → 確定（確定後は変更できない、差し戻しで下書きへ）
create table payroll_run
(
    id           uuid primary key     default gen_random_uuid(),
    -- 勤務月（月初日）
    month        date        not null check (extract(day from month) = 1),
    pay_date     date        not null,
    status       varchar(20) not null check (status in ('DRAFT', 'CONFIRMED')),
    confirmed_at timestamptz,
    confirmed_by uuid,
    note         varchar(500),
    version      bigint      not null default 0,
    created_at   timestamptz not null default now(),
    created_by   uuid,
    updated_at   timestamptz not null default now(),
    updated_by   uuid,
    deleted_at   timestamptz
);
create unique index uk_payroll_run on payroll_run (month) where deleted_at is null;

-- 給与明細（社員ごと）。計算の根拠（時間・日数・単価）と合計
create table payslip
(
    id                uuid primary key        default gen_random_uuid(),
    run_id            uuid           not null references payroll_run (id),
    employee_id       uuid           not null references employee (id),
    salary_id         uuid           not null references employee_salary (id),
    currency          varchar(3)     not null,
    work_hours        numeric(7, 2)  not null,
    overtime_hours    numeric(7, 2)  not null,
    holiday_hours     numeric(7, 2)  not null,
    absence_days      numeric(5, 1)  not null,
    scheduled_days    integer        not null,
    hourly_unit       numeric(15, 2) not null,
    gross             numeric(15, 2) not null,
    taxable           numeric(15, 2) not null,
    deductions        numeric(15, 2) not null,
    net               numeric(15, 2) not null,
    -- 注意事項のコード（カンマ区切り）：作業表が未承認、税額表なし、法定残業代の差額を補填、月の途中の入退社
    warnings          varchar(200),
    -- 人事が明細を修正した（再計算で自動計算に戻す）
    adjusted          boolean        not null default false,
    version           bigint         not null default 0,
    created_at        timestamptz    not null default now(),
    created_by        uuid,
    updated_at        timestamptz    not null default now(),
    updated_by        uuid,
    deleted_at        timestamptz
);
create unique index uk_payslip on payslip (run_id, employee_id) where deleted_at is null;

-- 明細行：支給（欠勤控除は負の支給）と控除
create table payslip_line
(
    payslip_id uuid           not null references payslip (id),
    sort_order integer        not null,
    kind       varchar(20)    not null check (kind in ('EARNING', 'DEDUCTION')),
    code       varchar(30)    not null,
    name       varchar(50)    not null,
    amount     numeric(15, 2) not null,
    -- 支給のうち所得税の課税対象か（控除は false）
    taxable    boolean        not null,
    deleted_at timestamptz
);
create unique index uq_payslip_line on payslip_line (payslip_id, sort_order) where deleted_at is null;
