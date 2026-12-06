-- 设置密码链接：新建用户不再由管理员设定初始密码，改为发送一次性的设置链接（邀请），重置密码同样发送链接
-- 还没有设置密码的用户 password_hash 为空（不能登录）
alter table app_user alter column password_hash drop not null;

create table password_token
(
    id         uuid primary key     default gen_random_uuid(),
    user_id    uuid        not null references app_user (id) on delete cascade,
    -- 用途：INVITE 首次设置 / RESET 重置
    purpose    varchar(20) not null check (purpose in ('INVITE', 'RESET')),
    -- 令牌的 SHA-256（十六进制）。令牌本身不保存，数据库泄露也不能直接使用
    token_hash varchar(64) not null,
    expires_at timestamptz not null,
    -- 使用后不能再用
    used_at    timestamptz,
    created_at timestamptz not null default now(),
    -- 发出链接的管理员
    created_by uuid
);
create unique index uk_password_token_hash on password_token (token_hash);
create index idx_password_token_user on password_token (user_id);
