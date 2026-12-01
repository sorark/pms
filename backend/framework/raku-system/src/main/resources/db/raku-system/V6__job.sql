-- 异步任务：导出、导入、定时批处理、发送通知等耗时处理在后台执行（JobWorker 用 skip locked 领取，多台服务器不会重复执行）
create table job
(
    id               uuid primary key      default gen_random_uuid(),
    -- 任务类型（JobHandler.type()），如 customer.export
    type             varchar(100) not null,
    status           varchar(20)  not null default 'QUEUED'
        check (status in ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED')),
    -- 执行参数（JSON，反序列化为 JobHandler 的参数类型）
    params           jsonb        not null default '{}',
    -- 提交时的语言：执行中的文案、结果文件按此语言生成
    locale           varchar(20),
    progress         int          not null default 0 check (progress between 0 and 100),
    -- 执行结果的说明（已按 locale 翻译），如「成功 10 件，失败 2 件」
    message          varchar(1000),
    result_file_id   uuid references file_object (id) on delete set null,
    error_code       varchar(100),
    error_message    varchar(1000),
    attempts         int          not null default 0,
    max_attempts     int          not null default 1 check (max_attempts >= 1),
    -- 最早执行时刻（失败重试时延后）
    run_at           timestamptz  not null default now(),
    -- 去重：定时任务每个触发时刻只生成一条
    dedup_key        varchar(200),
    cancel_requested boolean      not null default false,
    -- 执行中的服务器与心跳：心跳长时间未更新（服务器宕机）时由其他服务器回收
    worker           varchar(100),
    heartbeat_at     timestamptz,
    -- 提交人；定时任务为空
    created_by       uuid references app_user (id) on delete set null,
    created_at       timestamptz  not null default now(),
    started_at       timestamptz,
    finished_at      timestamptz
);

create index idx_job_queue on job (run_at) where status = 'QUEUED';
create index idx_job_running on job (heartbeat_at) where status = 'RUNNING';
create index idx_job_created_by on job (created_by, created_at);
create index idx_job_created_at on job (created_at);
create unique index uk_job_dedup_key on job (dedup_key) where dedup_key is not null;
