-- 用户表：既是后台管理的“用户”，也是可登录的账号（username/password_hash 可为空表示不可登录）
create table app_user
(
    id            uuid primary key      default gen_random_uuid(),
    username      varchar(50) unique,
    email         varchar(255) not null unique,
    name          varchar(50)  not null,
    password_hash varchar(100),
    role          varchar(20)  not null check (role in ('ADMIN', 'EDITOR', 'VIEWER')),
    status        varchar(20)  not null check (status in ('ACTIVE', 'DISABLED')),
    created_at    timestamptz  not null default now()
);

create index idx_app_user_created_at on app_user (created_at);
