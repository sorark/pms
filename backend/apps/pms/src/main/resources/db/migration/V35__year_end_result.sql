-- 年末調整 第 2 段階：年税額の計算結果（源泉徴収簿の年末調整欄）。
-- 12 月に支給する給与の計算で、確定した申告のある社員（甲欄）について年税額を計算し、過不足を明細の「年末調整過不足」行で精算する。
-- 明細 1 件に 1 件。給与を再計算すると作り直す（明細とともに消える）。金額は円
create table year_end_result
(
    id                         uuid primary key        default gen_random_uuid(),
    payslip_id                 uuid           not null references payslip (id),
    run_id                     uuid           not null references payroll_run (id),
    employee_id                uuid           not null references employee (id),
    declaration_id             uuid           not null references year_end_declaration (id),
    -- 計算に使った申告の版（申告が後で変わったら再計算が必要）
    declaration_version        bigint         not null,
    year                       integer        not null,
    currency                   varchar(3)     not null default 'JPY',
    -- 年末調整しない理由：給与の総額 2,000 万円超 / 課税給与所得金額が速算表の上限超（null は年末調整した）
    excluded                   varchar(30) check (excluded in ('SALARY_OVER_LIMIT', 'TAXABLE_OVER_LIMIT')),
    -- 給与の総額（前職分を含む）→ 給与所得控除後 → 所得金額調整控除 → 調整控除後、合計所得金額
    salary                     numeric(15, 2) not null,
    salary_income              numeric(15, 2) not null,
    income_adjustment          numeric(15, 2) not null,
    adjusted_income            numeric(15, 2) not null,
    total_income               numeric(15, 2) not null,
    -- 所得控除
    social_insurance           numeric(15, 2) not null,
    life_insurance             numeric(15, 2) not null,
    earthquake_insurance       numeric(15, 2) not null,
    spouse_deduction           numeric(15, 2) not null,
    specific_relative          numeric(15, 2) not null,
    dependent_deduction        numeric(15, 2) not null,
    disability_deduction       numeric(15, 2) not null,
    widow_deduction            numeric(15, 2) not null,
    working_student_deduction  numeric(15, 2) not null,
    basic_deduction            numeric(15, 2) not null,
    deduction_total            numeric(15, 2) not null,
    -- 課税給与所得金額 → 算出所得税額 → 住宅借入金等特別控除 → 年調所得税額 → 年調年税額（復興特別所得税を含む）
    taxable_income             numeric(15, 2) not null,
    computed_tax               numeric(15, 2) not null,
    housing_loan_credit        numeric(15, 2) not null,
    income_tax                 numeric(15, 2) not null,
    annual_tax                 numeric(15, 2) not null,
    -- 徴収済みの税額（前職分・12 月の通常の税額を含む）と過不足（正は不足＝徴収、負は超過＝還付）
    withheld_tax               numeric(15, 2) not null,
    difference                 numeric(15, 2) not null,
    version                    bigint         not null default 0,
    created_at                 timestamptz    not null default now(),
    created_by                 uuid,
    updated_at                 timestamptz    not null default now(),
    updated_by                 uuid,
    deleted_at                 timestamptz
);
create unique index uq_year_end_result on year_end_result (payslip_id) where deleted_at is null;
create index idx_year_end_result_declaration on year_end_result (declaration_id);
create index idx_year_end_result_run on year_end_result (run_id);
