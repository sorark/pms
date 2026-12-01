-- 部署（树形）、役職、社員
-- 共通列：乐观锁 version、创建 / 更新信息（AuditableEntity）、逻辑删除 deleted_at

create table dept
(
    id         uuid primary key     default gen_random_uuid(),
    parent_id  uuid references dept (id),
    code       varchar(20) not null,
    name       varchar(50) not null,
    sort       int         not null default 0,
    version    bigint      not null default 0,
    created_at timestamptz not null default now(),
    created_by uuid,
    updated_at timestamptz not null default now(),
    updated_by uuid,
    deleted_at timestamptz
);
create unique index uk_dept_code on dept (lower(code)) where deleted_at is null;
create index idx_dept_parent on dept (parent_id);

-- 役職（position 是 SQL 关键字，表名用 job_position）。sort 小的在前（职位高的在前）
create table job_position
(
    id         uuid primary key     default gen_random_uuid(),
    code       varchar(20) not null,
    name       varchar(50) not null,
    sort       int         not null default 0,
    version    bigint      not null default 0,
    created_at timestamptz not null default now(),
    created_by uuid,
    updated_at timestamptz not null default now(),
    updated_by uuid,
    deleted_at timestamptz
);
create unique index uk_job_position_code on job_position (lower(code)) where deleted_at is null;

create table employee
(
    id              uuid primary key      default gen_random_uuid(),
    code            varchar(20)  not null,
    type            varchar(20)  not null check (type in ('REGULAR', 'CONTRACT', 'FREELANCE', 'PARTNER')),
    name            varchar(50)  not null,
    name_kana       varchar(100) not null,
    name_romaji     varchar(100),
    gender          varchar(10) check (gender in ('MALE', 'FEMALE', 'OTHER')),
    birth_date      date,
    dept_id         uuid references dept (id),
    position_id     uuid references job_position (id),
    -- 所属会社：BP・個人事業主の契約元など
    company         varchar(100),
    hire_date       date         not null,
    retire_date     date check (retire_date is null or retire_date >= hire_date),
    email           varchar(254),
    phone           varchar(20),
    postal_code     varchar(8),
    address         varchar(200),
    nearest_station varchar(50),
    -- 登录账号（可空：不登录系统的社員）
    user_id         uuid references sys.app_user (id),
    note            varchar(500),
    version         bigint       not null default 0,
    created_at      timestamptz  not null default now(),
    created_by      uuid,
    updated_at      timestamptz  not null default now(),
    updated_by      uuid,
    deleted_at      timestamptz
);
create unique index uk_employee_code on employee (lower(code)) where deleted_at is null;
create unique index uk_employee_email on employee (lower(email)) where email is not null and deleted_at is null;
create unique index uk_employee_user on employee (user_id) where user_id is not null and deleted_at is null;
create index idx_employee_dept on employee (dept_id);
create index idx_employee_position on employee (position_id);
create index idx_employee_updated_at on employee (updated_at);
