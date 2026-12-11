-- 発注 第 2 阶段：承認（下書き → 申請 → 承認で発注済み）、注文書 PDF・送付、支払条件（下請法・フリーランス法の 60 日チェック）

alter table purchase_order
    -- 注文書の宛先（発注先の先方担当者、空可）
    add column contact_id    uuid references partner_contact (id),
    -- 支払条件：締日・支払月（0 当月 / 1 翌月 …）・支払日（31 は月末）。三つとも入力か三つとも空
    add column closing_day   int check (closing_day between 1 and 31),
    add column payment_month int check (payment_month between 0 and 3),
    add column payment_day   int check (payment_day between 1 and 31),
    -- 承認されて発注済みになった時刻・申請者（注文書の発行者）
    add column ordered_at    timestamptz,
    add column ordered_by    uuid,
    -- 承認時に作った注文書 PDF（送付した原本、再生成しない）
    add column pdf_file_id   uuid references sys.file_object (id),
    add check ((closing_day is null) = (payment_month is null) and (payment_month is null) = (payment_day is null));

-- 既存の発注：発注先の支払条件を写す
update purchase_order po
set closing_day   = p.closing_day,
    payment_month = p.payment_month,
    payment_day   = p.payment_day
from partner p
where p.id = po.partner_id;

-- 注文書の送付記録：メール送信（後台任务）または郵送・手渡しの手動記録（請求書の送付記録と同じ）
create table purchase_order_delivery
(
    id                uuid primary key     default gen_random_uuid(),
    purchase_order_id uuid        not null references purchase_order (id),
    method            varchar(10) not null check (method in ('MAIL', 'POST', 'HAND')),
    delivered_on      date        not null,
    to_addresses      varchar(2600),
    cc_addresses      varchar(2600),
    subject           varchar(200),
    job_id            uuid,
    note              varchar(500),
    created_at        timestamptz not null default now(),
    created_by        uuid,
    updated_at        timestamptz not null default now(),
    updated_by        uuid
);
create index idx_purchase_order_delivery_order on purchase_order_delivery (purchase_order_id, delivered_on);

-- AI 视图に支払条件を追加（列は末尾に追加する）
create or replace view ai.purchase_orders as
select po.id,
       po.number,
       pa.code                 as partner_code,
       pa.name                 as partner_name,
       so.number               as sales_order_number,
       po.title,
       lower(po.contract_type) as contract_type,
       lower(po.status)        as status,
       po.order_date,
       po.start_date,
       po.end_date,
       d.code                  as dept_code,
       d.name                  as dept_name,
       o.code                  as owner_code,
       o.name                  as owner_name,
       po.currency,
       po.amount,
       po.note,
       po.created_at,
       po.closing_day,
       po.payment_month,
       po.payment_day
from purchase_order po
         join partner pa on pa.id = po.partner_id
         left join sales_order so on so.id = po.sales_order_id and so.deleted_at is null
         left join dept d on d.id = po.dept_id
         left join employee o on o.id = po.owner_id
where po.deleted_at is null;
comment on column ai.purchase_orders.status is 'draft (not approved yet), ordered (approved), completed or cancelled';
comment on column ai.purchase_orders.closing_day is 'Payment terms: closing day (31 = end of month)';
comment on column ai.purchase_orders.payment_month is 'Payment terms: 0 = same month, 1 = next month, ...';
comment on column ai.purchase_orders.payment_day is 'Payment terms: payment day (31 = end of month)';
