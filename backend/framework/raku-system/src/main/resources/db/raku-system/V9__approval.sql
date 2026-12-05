-- 承认（申请 → 多级承认）。申请种类由业务系统的 ApprovalHandler 定义，框架负责状态迁移、承认人判断与通知。
-- 申请是记录，不删除（不加 deleted_at）

create table approval_request
(
    id           uuid primary key      default gen_random_uuid(),
    -- 申请种类，如 customer.creditLimit；名称的文案 key 为 approval.type.<type>
    type         varchar(100) not null,
    -- 一览中显示的概要（不翻译的数据，如客户名）
    summary      varchar(200) not null,
    -- 同一对象只允许一个进行中的申请（如 customer:<id>），为空则不限制
    subject_key  varchar(200),
    applicant_id uuid         not null references app_user (id),
    -- 申请内容（ApprovalHandler 的 payload 类型）
    payload      jsonb        not null,
    -- 申请时的当前值（承认画面中对比用），可为空
    snapshot     jsonb,
    -- PENDING 承认中 / RETURNED 差し戻し（申请人修改后再申请）/ APPROVED / REJECTED / WITHDRAWN 取下げ
    status       varchar(20)  not null check (status in ('PENDING', 'RETURNED', 'APPROVED', 'REJECTED', 'WITHDRAWN')),
    -- 第几回（差し戻し后再申请加 1，从第 1 步重新开始）
    round        int          not null default 1,
    -- PENDING 时轮到的步骤（从 1 开始）
    current_step int,
    submitted_at timestamptz  not null default now(),
    completed_at timestamptz,
    version      bigint       not null default 0,
    updated_at   timestamptz  not null default now()
);

create unique index uq_approval_subject on approval_request (type, subject_key)
    where status in ('PENDING', 'RETURNED') and subject_key is not null;
create index idx_approval_applicant on approval_request (applicant_id, submitted_at desc);
create index idx_approval_status on approval_request (status, submitted_at desc);

-- 承认路线的各步骤（每一回各一套）
create table approval_step
(
    id         uuid primary key      default gen_random_uuid(),
    request_id uuid         not null references approval_request (id),
    round      int          not null,
    step_no    int          not null,
    -- 步骤名的文案 key，如 approval.step.manager
    name_key   varchar(100) not null,
    -- 由「有此权限的人」承认（按角色动态判断）；为空时由 approval_step_approver 中指定的用户承认
    permission varchar(100),
    -- WAITING 未轮到 / PENDING 轮到 / APPROVED / RETURNED / REJECTED / CANCELLED（取下げ等）
    status     varchar(20)  not null check (status in ('WAITING', 'PENDING', 'APPROVED', 'RETURNED', 'REJECTED', 'CANCELLED')),
    acted_by   uuid references app_user (id),
    acted_at   timestamptz,
    comment    varchar(1000),
    unique (request_id, round, step_no)
);

create table approval_step_approver
(
    step_id uuid not null references approval_step (id),
    user_id uuid not null references app_user (id),
    primary key (step_id, user_id)
);

create index idx_approval_step_approver_user on approval_step_approver (user_id);

-- 操作记录（时间线）
create table approval_action
(
    id         uuid primary key     default gen_random_uuid(),
    request_id uuid        not null references approval_request (id),
    round      int         not null,
    step_no    int,
    -- SUBMIT / RESUBMIT / APPROVE / RETURN / REJECT / WITHDRAW
    action     varchar(20) not null,
    actor_id   uuid        not null references app_user (id),
    acted_at   timestamptz not null default now(),
    comment    varchar(1000)
);

create index idx_approval_action_request on approval_action (request_id, acted_at);
create index idx_approval_action_actor on approval_action (actor_id, acted_at desc);
