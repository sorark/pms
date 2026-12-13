-- 勤怠の拡張：会社カレンダー（土日以外の休日）、作業表の標準作業時間・休憩時間帯、勤務 / 残業 / 休日出勤の区分、休暇、年休の付与

-- 会社カレンダー：土日以外の休日（祝日・年末年始・夏季休暇・創立記念日など）。土日は常に休日
create table company_holiday
(
    id           uuid primary key     default gen_random_uuid(),
    holiday_date date        not null,
    name         varchar(50) not null,
    version      bigint      not null default 0,
    created_at   timestamptz not null default now(),
    created_by   uuid,
    updated_at   timestamptz not null default now(),
    updated_by   uuid,
    deleted_at   timestamptz
);
create unique index uq_company_holiday on company_holiday (holiday_date) where deleted_at is null;

insert into company_holiday (holiday_date, name)
values ('2025-12-29', '年末年始休暇'),
       ('2025-12-30', '年末年始休暇'),
       ('2025-12-31', '年末年始休暇'),
       ('2026-01-01', '元日'),
       ('2026-01-02', '年末年始休暇'),
       ('2026-01-03', '年末年始休暇'),
       ('2026-01-12', '成人の日'),
       ('2026-02-11', '建国記念の日'),
       ('2026-02-23', '天皇誕生日'),
       ('2026-03-20', '春分の日'),
       ('2026-04-29', '昭和の日'),
       ('2026-05-03', '憲法記念日'),
       ('2026-05-04', 'みどりの日'),
       ('2026-05-05', 'こどもの日'),
       ('2026-05-06', '振替休日'),
       ('2026-07-20', '海の日'),
       ('2026-08-11', '山の日'),
       ('2026-09-21', '敬老の日'),
       ('2026-09-22', '国民の休日'),
       ('2026-09-23', '秋分の日'),
       ('2026-10-12', 'スポーツの日'),
       ('2026-11-03', '文化の日'),
       ('2026-11-23', '勤労感謝の日'),
       ('2026-12-29', '年末年始休暇'),
       ('2026-12-30', '年末年始休暇'),
       ('2026-12-31', '年末年始休暇'),
       ('2027-01-01', '元日'),
       ('2027-01-02', '年末年始休暇'),
       ('2027-01-03', '年末年始休暇'),
       ('2027-01-11', '成人の日'),
       ('2027-02-11', '建国記念の日'),
       ('2027-02-23', '天皇誕生日'),
       ('2027-03-21', '春分の日'),
       ('2027-03-22', '振替休日'),
       ('2027-04-29', '昭和の日'),
       ('2027-05-03', '憲法記念日'),
       ('2027-05-04', 'みどりの日'),
       ('2027-05-05', 'こどもの日'),
       ('2027-07-19', '海の日'),
       ('2027-08-11', '山の日'),
       ('2027-09-20', '敬老の日'),
       ('2027-09-23', '秋分の日'),
       ('2027-10-11', 'スポーツの日'),
       ('2027-11-03', '文化の日'),
       ('2027-11-23', '勤労感謝の日'),
       ('2027-12-29', '年末年始休暇'),
       ('2027-12-30', '年末年始休暇'),
       ('2027-12-31', '年末年始休暇');

-- 作業表：標準作業時間（この時間外の作業が残業）と合計（Service で計算）
alter table work_month
    add column standard_start time          not null default '09:00',
    add column standard_end   time          not null default '18:00',
    add column overtime_hours numeric(6, 2) not null default 0,
    add column holiday_hours  numeric(6, 2) not null default 0,
    -- 休暇の日数（年休・半休・特別休暇・欠勤。半休は 0.5）
    add column leave_days     numeric(4, 1) not null default 0,
    add check (standard_end > standard_start);

-- 作業表の休憩時間帯（作業時間に含めない。標準作業時間の外の休憩（18:00〜18:30 など）も可）
create table work_month_break
(
    month_id   uuid not null references work_month (id),
    sort_order int  not null,
    start_time time not null,
    end_time   time not null,
    deleted_at timestamptz,
    check (end_time > start_time)
);
create unique index uq_work_month_break on work_month_break (month_id, sort_order) where deleted_at is null;
insert into work_month_break (month_id, sort_order, start_time, end_time)
select id, 0, '12:00', '13:00'
from work_month;

-- 明細：休暇の区分（時刻なし、作業時間 0）と残業・休日出勤の時間
alter table work_entry
    drop constraint work_entry_category_check,
    drop constraint work_entry_check,
    drop constraint work_entry_hours_check,
    alter column start_time drop not null,
    alter column end_time drop not null,
    add column overtime_hours numeric(5, 2) not null default 0,
    add column holiday_hours  numeric(5, 2) not null default 0,
    add constraint work_entry_category_check check (category in
                                                    ('ORDER', 'STANDBY', 'TRAINING', 'INTERNAL', 'OTHER',
                                                     'PAID_LEAVE', 'HALF_PAID_LEAVE', 'SPECIAL_LEAVE', 'ABSENCE')),
    add constraint work_entry_time_check check (
        (category in ('PAID_LEAVE', 'HALF_PAID_LEAVE', 'SPECIAL_LEAVE', 'ABSENCE'))
            = (start_time is null and end_time is null)),
    add constraint work_entry_time_order_check check (end_time > start_time),
    add constraint work_entry_hours_check check (hours >= 0 and overtime_hours >= 0 and holiday_hours >= 0);

-- 既存の明細：土日・会社の休日は休日出勤、平日は 9:00〜18:00 の外を残業とする
update work_entry we
set holiday_hours = we.hours
where extract(isodow from we.work_date) >= 6
   or exists (select 1 from company_holiday h where h.holiday_date = we.work_date and h.deleted_at is null);
update work_entry we
set overtime_hours = least(we.hours,
                           (greatest(0, extract(epoch from (least(we.end_time, time '09:00') - we.start_time)) / 60)
                               + greatest(0, extract(epoch from (we.end_time - greatest(we.start_time, time '18:00'))) / 60))
                               / 60)
where we.holiday_hours = 0;
update work_month wm
set overtime_hours = coalesce((select sum(overtime_hours) from work_entry where month_id = wm.id and deleted_at is null), 0),
    holiday_hours  = coalesce((select sum(holiday_hours) from work_entry where month_id = wm.id and deleted_at is null), 0);

-- 年休（年次有給休暇）の付与：入社日から自動（AUTO：労基法の日数、半年後 10 日〜20 日）と人事の手動（MANUAL：導入時の残日数など）。
-- 有効期限は付与日から 2 年。取得は承認済みの作業表の年休・半休から古い付与順に充当する（Service で計算）
create table leave_grant
(
    id          uuid primary key       default gen_random_uuid(),
    employee_id uuid          not null references employee (id),
    grant_date  date          not null,
    expire_date date          not null,
    days        numeric(4, 1) not null check (days > 0),
    kind        varchar(20)   not null check (kind in ('AUTO', 'MANUAL')),
    note        varchar(200),
    version     bigint        not null default 0,
    created_at  timestamptz   not null default now(),
    created_by  uuid,
    updated_at  timestamptz   not null default now(),
    updated_by  uuid,
    deleted_at  timestamptz,
    check (expire_date > grant_date)
);
create index idx_leave_grant_employee on leave_grant (employee_id);
-- 自動付与は社員 × 付与日で 1 件（定時任务を何度動かしても重複しない）
create unique index uq_leave_grant_auto on leave_grant (employee_id, grant_date) where kind = 'AUTO' and deleted_at is null;
