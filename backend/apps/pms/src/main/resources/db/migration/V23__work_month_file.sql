-- 作業表の添付（作業報告書など、任意）
create table work_month_file
(
    month_id   uuid not null references work_month (id),
    sort_order int  not null,
    file_id    uuid not null,
    deleted_at timestamptz
);
create unique index uq_work_month_file on work_month_file (month_id, sort_order) where deleted_at is null;
