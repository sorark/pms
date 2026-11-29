-- raku 框架系统管理表（sys schema，由框架独立的 Flyway 迁移管理，与业务系统的迁移编号互不影响）
-- 业务表可以外键引用 sys.app_user(id)、sys.dept(id)

create table dept
(
    id         uuid primary key     default gen_random_uuid(),
    parent_id  uuid references dept (id),
    name       varchar(50) not null,
    sort       int         not null default 0,
    created_at timestamptz not null default now()
);

create index idx_dept_parent on dept (parent_id);

create table role
(
    id          uuid primary key      default gen_random_uuid(),
    code        varchar(50)  not null unique,
    name        varchar(50)  not null,
    description varchar(200),
    -- 内置角色（如超级管理员 admin）不可删除、不可修改权限
    built_in    boolean      not null default false,
    created_at  timestamptz  not null default now()
);

create table role_permission
(
    role_id    uuid         not null references role (id) on delete cascade,
    permission varchar(100) not null,
    primary key (role_id, permission)
);

create table app_user
(
    id                  uuid primary key      default gen_random_uuid(),
    username            varchar(50)  not null unique,
    password_hash       varchar(100) not null,
    name                varchar(50)  not null,
    email               varchar(255),
    phone               varchar(30),
    dept_id             uuid references dept (id),
    status              varchar(20)  not null check (status in ('ACTIVE', 'DISABLED')),
    -- 登录失败计数与锁定（连续失败达到上限后锁定一段时间）
    failed_attempts     int          not null default 0,
    locked_until        timestamptz,
    last_login_at       timestamptz,
    password_changed_at timestamptz,
    created_at          timestamptz  not null default now()
);

create index idx_app_user_dept on app_user (dept_id);
create index idx_app_user_created_at on app_user (created_at);

create table user_role
(
    user_id uuid not null references app_user (id) on delete cascade,
    role_id uuid not null references role (id) on delete cascade,
    primary key (user_id, role_id)
);

create index idx_user_role_role on user_role (role_id);
