-- 確定した請求書の取消：理由・日時・操作者を残す（確定は請求書確定申請の承認で行う）
alter table invoice
    add column cancel_reason varchar(500),
    add column cancelled_at timestamptz,
    add column cancelled_by uuid;
