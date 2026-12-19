-- 発注をプロジェクトに関連付ける（受注があれば受注のプロジェクト。受注のない発注も社内・提案のプロジェクトに付けられる）
alter table purchase_order add column project_id uuid references project (id);

update purchase_order po
set project_id = so.project_id
from sales_order so
where so.id = po.sales_order_id;

create index purchase_order_project_idx on purchase_order (project_id) where deleted_at is null;
