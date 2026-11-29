-- 用户与登录改由框架 raku-system 管理（sys schema），示例系统的业务示例改为“客户”
drop table app_user;

create table customer
(
    id         uuid primary key      default gen_random_uuid(),
    name       varchar(50)  not null,
    email      varchar(255) not null unique,
    level      varchar(20)  not null check (level in ('KEY', 'NORMAL', 'POTENTIAL')),
    status     varchar(20)  not null check (status in ('ACTIVE', 'INACTIVE')),
    created_at timestamptz  not null default now()
);

create index idx_customer_created_at on customer (created_at);
