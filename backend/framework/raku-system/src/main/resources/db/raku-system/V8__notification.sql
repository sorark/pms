-- 系统内通知：顶栏铃铛显示。文字不在写入时生成，保存文案 key 与参数，显示时按查看者的语言翻译
create table notification
(
    id         uuid primary key      default gen_random_uuid(),
    -- 收件人
    user_id    uuid         not null references app_user (id) on delete cascade,
    -- 通知种类，文案 key 为 notification.<type>，如 customer.shared
    type       varchar(100) not null,
    -- 文案的插值参数（JSON 数组，对应 {0} {1} …）
    args       jsonb        not null default '[]',
    -- 点击后打开的画面（前端路由路径，如 /customers?keyword=x）
    link       varchar(500),
    -- 发生通知的操作人；系统处理为空
    actor_id   uuid references app_user (id) on delete set null,
    read_at    timestamptz,
    created_at timestamptz  not null default now()
);

create index idx_notification_user on notification (user_id, created_at desc);
create index idx_notification_unread on notification (user_id) where read_at is null;
create index idx_notification_created_at on notification (created_at);
