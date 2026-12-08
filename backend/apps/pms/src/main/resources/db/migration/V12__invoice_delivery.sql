-- 請求書送付メールのテンプレート（空のときは既定の文面）。{取引先}{担当者}{請求番号}{件名}{請求金額}{支払期限}{自社名} を置き換える
alter table company_profile
    add column mail_subject varchar(200),
    add column mail_body    varchar(4000);

-- 請求書の送付記録：メール送信（後台任务で送る）または郵送・手渡しの手動記録
create table invoice_delivery
(
    id           uuid primary key      default gen_random_uuid(),
    invoice_id   uuid         not null references invoice (id),
    method       varchar(10)  not null check (method in ('MAIL', 'POST', 'HAND')),
    -- 送付日（メールは送信を依頼した日、業務時区）
    delivered_on date         not null,
    -- メールの宛先・CC（カンマ区切り）と件名
    to_addresses varchar(2600),
    cc_addresses varchar(2600),
    subject      varchar(200),
    -- メール送信の後台任务（sys.job）。送信結果はここから読む
    job_id       uuid,
    note         varchar(500),
    created_at   timestamptz  not null default now(),
    created_by   uuid,
    updated_at   timestamptz  not null default now(),
    updated_by   uuid
);

create index idx_invoice_delivery_invoice on invoice_delivery (invoice_id, delivered_on);
