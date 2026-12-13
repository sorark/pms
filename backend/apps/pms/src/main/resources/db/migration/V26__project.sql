-- プロジェクト（案件）：受注の上位。受注は必ずいずれかのプロジェクトに属する（SES の契約更新・受託の段階ごとの受注をまとめる）。
-- 社内開発・提案中など受注のないプロジェクトも管理する
-- 既存の受注がある場合はこの迁移が失敗する（開発中のため演示数据を作り直す：docker compose down -v）

-- プロジェクト番号の採番：年ごとの連番（P2026-0001）。年は登録日（業務時区）の年
create table project_number
(
    year    int primary key,
    last_no int not null
);

create table project
(
    id         uuid primary key       default gen_random_uuid(),
    number     varchar(20)   not null,
    name       varchar(200)  not null,
    -- 種類：SES / 受託開発 / 保守・運用 / 社内
    type       varchar(20)   not null check (type in ('SES', 'DEVELOPMENT', 'MAINTENANCE', 'INTERNAL')),
    -- 状態：提案中 / 進行中 / 完了 / 失注・中止
    status     varchar(20)   not null check (status in ('PROPOSAL', 'ACTIVE', 'COMPLETED', 'LOST')),
    -- 顧客（区分が顧客の取引先）。社内プロジェクトは空、それ以外は必須（Service で検査）
    partner_id uuid references partner (id),
    -- 担当部署・責任者（PM、社員）
    dept_id    uuid          not null references dept (id),
    manager_id uuid          not null references employee (id),
    -- 期間：終了日は未定なら空（継続中の SES など）
    start_date date          not null,
    end_date   date,
    note       varchar(1000),
    version    bigint        not null default 0,
    created_at timestamptz   not null default now(),
    created_by uuid,
    updated_at timestamptz   not null default now(),
    updated_by uuid,
    deleted_at timestamptz,
    check (end_date is null or end_date >= start_date)
);
create unique index uk_project_number on project (number) where deleted_at is null;
create index idx_project_partner on project (partner_id);
create index idx_project_dept on project (dept_id);
create index idx_project_manager on project (manager_id);
create index idx_project_updated_at on project (updated_at);

-- 受注の所属プロジェクト（必須）
alter table sales_order add column project_id uuid not null references project (id);
create index idx_sales_order_project on sales_order (project_id);
