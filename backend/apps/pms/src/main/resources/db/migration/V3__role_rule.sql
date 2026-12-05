-- 権限ルール：社員の部署・役職・社員種別の条件に合うログインユーザーへロールを自動で付与する（PmsRoleSource）
-- 条件が空の項目は「すべて」。有効なロール = 手動で付与したロール ∪ ルールで付与されたロール（毎リクエスト計算）
create table role_rule
(
    id                 uuid primary key      default gen_random_uuid(),
    -- 部署（空 = すべての部署）。include_children：下位部署も含む
    dept_id            uuid references dept (id),
    include_children   boolean      not null default true,
    -- 役職（空 = すべての役職）。position_and_above：その役職以上（job_position.sort が同じか小さい）
    position_id        uuid references job_position (id),
    position_and_above boolean      not null default false,
    -- 社員種別（カンマ区切り、空 = すべての種別）
    employee_types     varchar(100) check (employee_types ~ '^(REGULAR|CONTRACT|FREELANCE|PARTNER)(,(REGULAR|CONTRACT|FREELANCE|PARTNER))*$'),
    -- 付与するロール
    role_id            uuid         not null references sys.role (id),
    note               varchar(200),
    version            bigint       not null default 0,
    created_at         timestamptz  not null default now(),
    created_by         uuid,
    updated_at         timestamptz  not null default now(),
    updated_by         uuid,
    deleted_at         timestamptz
);
create index idx_role_rule_role on role_rule (role_id) where deleted_at is null;
create index idx_role_rule_dept on role_rule (dept_id) where deleted_at is null;
create index idx_role_rule_position on role_rule (position_id) where deleted_at is null;
