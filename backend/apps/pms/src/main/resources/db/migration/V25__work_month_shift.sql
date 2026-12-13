-- 作業表のシフト表：標準作業時間を最多 3 つ（シフト出勤の案件）、各シフトに休憩時間帯を 2 つまで。
-- 明細は適用するシフトの番号（0 始まり）を持ち、残業・休憩はそのシフトで計算する。
create table work_month_shift
(
    month_id     uuid    not null references work_month (id),
    sort_order   integer not null,
    name         varchar(20),
    start_time   time    not null,
    end_time     time    not null,
    break1_start time,
    break1_end   time,
    break2_start time,
    break2_end   time,
    deleted_at   timestamptz,
    check (end_time > start_time),
    check ((break1_start is null) = (break1_end is null)),
    check ((break2_start is null) = (break2_end is null)),
    check (break1_start is null or break1_end > break1_start),
    check (break2_start is null or break2_end > break2_start)
);
create unique index uq_work_month_shift on work_month_shift (month_id, sort_order) where deleted_at is null;

-- これまでの標準作業時間・休憩時間帯をシフト 1 に移す
insert into work_month_shift (month_id, sort_order, start_time, end_time, break1_start, break1_end, break2_start, break2_end)
select m.id, 0, m.standard_start, m.standard_end, b1.start_time, b1.end_time, b2.start_time, b2.end_time
from work_month m
         left join work_month_break b1 on b1.month_id = m.id and b1.sort_order = 0 and b1.deleted_at is null
         left join work_month_break b2 on b2.month_id = m.id and b2.sort_order = 1 and b2.deleted_at is null;

alter table work_entry
    add column shift_no integer not null default 0 check (shift_no between 0 and 2);

drop table work_month_break;
alter table work_month
    drop column standard_start,
    drop column standard_end;
