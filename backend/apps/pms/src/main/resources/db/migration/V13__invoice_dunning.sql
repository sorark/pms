-- 督促：支払期限を過ぎて未入金の請求書を通知した日時（1 枚につき 1 回だけ通知する）
alter table invoice
    add column dunned_at timestamptz;

create index idx_invoice_outstanding on invoice (due_date) where status = 'ISSUED' and deleted_at is null;
