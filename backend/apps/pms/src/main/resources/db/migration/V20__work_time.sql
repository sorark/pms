-- 作業時間（工数）：社員ごと・月ごとの作業表。本人（BP・個人事業主を含む）が日ごとに入力し、月末に提出 → 承認（worktime:approve）。
-- 承認中は框架の承認（sys.approval、subject_key = 'worktime:' || id）で判断し、ここでは未確定 / 承認済みだけを持つ
create table work_month
(
    id          uuid primary key      default gen_random_uuid(),
    employee_id uuid         not null references employee (id),
    -- 対象月（月初日）
    month       date         not null check (extract(day from month) = 1),
    -- OPEN：入力中（未提出・承認中・差し戻しを含む） / APPROVED：承認済み（変更不可、承認者が差し戻すと OPEN）
    status      varchar(20)  not null check (status in ('OPEN', 'APPROVED')),
    -- 合計時間（明細の合計、Service で計算）
    total_hours numeric(6, 2) not null default 0,
    approved_at timestamptz,
    approved_by uuid,
    version     bigint       not null default 0,
    created_at  timestamptz  not null default now(),
    created_by  uuid,
    updated_at  timestamptz  not null default now(),
    updated_by  uuid,
    deleted_at  timestamptz
);
create unique index uq_work_month on work_month (employee_id, month) where deleted_at is null;
create index idx_work_month_month on work_month (month);

-- 作業時間の明細：一日に複数行（案件ごと・時間帯ごと）。作業時間 = 終了 − 開始 − 休憩（15 分単位、Service で計算）
create table work_entry
(
    month_id      uuid          not null references work_month (id),
    sort_order    int           not null,
    work_date     date          not null,
    -- 作業区分：受注明細の作業 / 待機 / 研修 / 社内開発 / その他
    category      varchar(20)   not null check (category in ('ORDER', 'STANDBY', 'TRAINING', 'INTERNAL', 'OTHER')),
    -- 受注明細（sales_order_line.line_id、区分が ORDER のときだけ）
    order_line_id uuid,
    start_time    time          not null,
    end_time      time          not null,
    break_minutes int           not null default 0 check (break_minutes >= 0),
    hours         numeric(5, 2) not null check (hours > 0),
    note          varchar(200),
    deleted_at    timestamptz,
    check (end_time > start_time),
    check ((category = 'ORDER') = (order_line_id is not null))
);
create unique index uq_work_entry on work_entry (month_id, sort_order) where deleted_at is null;
create index idx_work_entry_order_line on work_entry (order_line_id);
