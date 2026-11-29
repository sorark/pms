-- 操作日志：每个标注了 @AuditLog 的接口调用（含登录）记录一行
create table audit_log
(
    id          uuid primary key,
    action      varchar(100) not null,
    target_type varchar(50),
    target_id   varchar(100),
    user_id     uuid,
    username    varchar(50),
    success     boolean      not null,
    error_code  varchar(100),
    ip          varchar(64),
    user_agent  varchar(300),
    duration_ms int          not null,
    created_at  timestamptz  not null default now()
);

create index idx_audit_log_created_at on audit_log (created_at);
create index idx_audit_log_user on audit_log (user_id, created_at);
create index idx_audit_log_target on audit_log (target_type, target_id);
create index idx_audit_log_action on audit_log (action);

-- 字段级变更：标注了 @Audited 的实体新增 / 修改 / 删除时记录（与业务修改在同一事务中写入）
create table audit_change
(
    id          uuid primary key      default gen_random_uuid(),
    -- 所属操作日志（同一请求）；不设外键：变更先于操作日志写入
    log_id      uuid,
    entity_type varchar(50)  not null,
    entity_id   varchar(100) not null,
    operation   varchar(10)  not null check (operation in ('CREATE', 'UPDATE', 'DELETE')),
    -- [{"field": "name", "old": "旧值", "new": "新值"}]
    changes     jsonb        not null,
    user_id     uuid,
    username    varchar(50),
    created_at  timestamptz  not null default now()
);

create index idx_audit_change_entity on audit_change (entity_type, entity_id, created_at);
create index idx_audit_change_log on audit_change (log_id);

-- 上传的文件（内容在 FileStorage 中：本地磁盘或 S3），业务表只保存文件 ID
create table file_object
(
    id            uuid primary key      default gen_random_uuid(),
    storage_key   varchar(300) not null unique,
    original_name varchar(255) not null,
    content_type  varchar(100) not null,
    size          bigint       not null,
    sha256        varchar(64)  not null,
    uploaded_by   uuid references app_user (id) on delete set null,
    created_at    timestamptz  not null default now()
);

create index idx_file_object_uploaded_by on file_object (uploaded_by);
