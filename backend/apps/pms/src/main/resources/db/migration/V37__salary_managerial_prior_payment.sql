-- 管理監督者（労働基準法 41 条 2 号）：残業代・休日出勤の割増を支払わない（固定残業とは併用しない）
alter table employee_salary
    add column managerial boolean not null default false;
alter table employee_salary
    add constraint ck_employee_salary_managerial check (not managerial or fixed_overtime_pay is null);

-- 導入前の給与支払実績：システムを年の途中から使うとき、それ以前にその年に支払った給与（年末調整・源泉徴収票の合計に含める）
create table payroll_prior_payment
(
    id               uuid primary key        default gen_random_uuid(),
    employee_id      uuid           not null references employee (id),
    pay_date         date           not null,
    -- 課税支給額（通勤手当など非課税のものを除く）
    taxable          numeric(15, 2) not null check (taxable >= 0),
    -- 社会保険料等（健康保険・介護保険・子ども・子育て支援金・厚生年金・雇用保険の本人負担）
    social_insurance numeric(15, 2) not null check (social_insurance >= 0),
    -- 源泉徴収した所得税
    income_tax       numeric(15, 2) not null check (income_tax >= 0),
    currency         varchar(3)     not null,
    note             varchar(500),
    version          bigint         not null default 0,
    created_at       timestamptz    not null default now(),
    created_by       uuid,
    updated_at       timestamptz    not null default now(),
    updated_by       uuid,
    deleted_at       timestamptz
);
create unique index uk_payroll_prior_payment on payroll_prior_payment (employee_id, pay_date) where deleted_at is null;
