-- 旅費規程と日当をやめる：旅費交通費の明細は交通費・宿泊費のみ（金額は本人が入力）。
-- 既存の日当の明細は削除し、明細の並び順と申請の合計を詰め直す

drop view expense_cost_line;

delete from travel_line where type in ('PER_DIEM_DAY', 'PER_DIEM_STAY');

-- 一意索引 (claim_id, sort_order) に当たらないよう、いったん負の値にしてから戻す
update travel_line t
set sort_order = -1 - r.rn
from (select claim_id, sort_order, row_number() over (partition by claim_id order by sort_order) - 1 as rn
      from travel_line
      where deleted_at is null) r
where t.claim_id = r.claim_id
  and t.sort_order = r.sort_order
  and t.deleted_at is null;
update travel_line set sort_order = -1 - sort_order where sort_order < 0;

update expense_claim c
set total_amount = coalesce((select sum(amount) from travel_line l where l.claim_id = c.id and l.deleted_at is null), 0)
where c.kind = 'TRAVEL';

alter table travel_line drop constraint travel_line_type_check;
alter table travel_line add constraint travel_line_type_check check (type in ('TRANSPORT', 'LODGING'));

drop table travel_rule;

-- 経費・旅費交通費の明細をまとめた原価の明細（月度粗利・プロジェクトの実績と予算で使う。削除済みの明細は含まない）。
-- category は経費の区分、旅費交通費は TRANSPORT / LODGING
create view expense_cost_line as
select claim_id, expense_date as line_date, category, description, amount, order_id, project_id
from expense_line
where deleted_at is null
union all
select claim_id, line_date, type, purpose, amount, order_id, project_id
from travel_line
where deleted_at is null;
