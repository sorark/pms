-- 発注（第 1 阶段：承認なし、状態は権限を持つ人が直接変更）と発注明細・添付
-- 発注先は仕入先（区分が協力会社の取引先）。個人事業主も取引先として登録する
-- 対応する受注は一つまで（空可）。明細は受注明細と対応させて粗利（受注単価 − 発注単価）を見る
-- 金額はすべて税抜。共通列：乐观锁 version、创建 / 更新信息（AuditableEntity）、逻辑删除 deleted_at

-- 発注番号の採番：年ごとの連番（H2026-0001）。年は登録日（業務時区）の年
create table purchase_order_number
(
    year    int primary key,
    last_no int not null
);

create table purchase_order
(
    id             uuid primary key        default gen_random_uuid(),
    number         varchar(20)    not null,
    -- 発注先（区分が協力会社の取引先）
    partner_id     uuid           not null references partner (id),
    -- 対応する受注（社内案件・在庫的な発注は空）
    sales_order_id uuid references sales_order (id),
    title          varchar(200)   not null,
    -- 契約形態：準委任 / 請負 / 派遣 / 保守・その他
    contract_type  varchar(20)    not null check (contract_type in ('QUASI_MANDATE', 'CONTRACT_WORK', 'DISPATCH', 'OTHER')),
    -- 状態：下書き / 発注済み / 完了 / 取消
    status         varchar(20)    not null check (status in ('DRAFT', 'ORDERED', 'COMPLETED', 'CANCELLED')),
    -- 発注日（状態が発注済み・完了のときは必須、Service で検査）
    order_date     date,
    -- 発注期間（契約期間）
    start_date     date           not null,
    end_date       date           not null,
    -- 担当部署・担当者（社員）
    dept_id        uuid           not null references dept (id),
    owner_id       uuid           not null references employee (id),
    currency       varchar(3)     not null,
    -- 発注金額（税抜）：明細金額の合計（Service で計算）
    amount         numeric(15, 2) not null,
    note           varchar(1000),
    version        bigint         not null default 0,
    created_at     timestamptz    not null default now(),
    created_by     uuid,
    updated_at     timestamptz    not null default now(),
    updated_by     uuid,
    deleted_at     timestamptz,
    check (end_date >= start_date)
);
create unique index uk_purchase_order_number on purchase_order (number) where deleted_at is null;
create index idx_purchase_order_partner on purchase_order (partner_id);
create index idx_purchase_order_sales_order on purchase_order (sales_order_id);
create index idx_purchase_order_owner on purchase_order (owner_id);
create index idx_purchase_order_dept on purchase_order (dept_id);
create index idx_purchase_order_start_date on purchase_order (start_date);
create index idx_purchase_order_updated_at on purchase_order (updated_at);

-- 発注明細（受注明細と同じ項目 + 対応する受注明細）
create table purchase_order_line
(
    order_id       uuid           not null references purchase_order (id),
    sort_order     int            not null,
    line_id        uuid           not null,
    item           varchar(100)   not null,
    -- 要員（社員・BP・個人事業主、未定のときは空）
    employee_id    uuid references employee (id),
    unit           varchar(10)    not null check (unit in ('MONTH', 'HOUR', 'LOT')),
    unit_price     numeric(15, 2) not null check (unit_price >= 0),
    quantity       numeric(9, 2)  not null check (quantity > 0),
    -- 金額 = 単価 × 数量（通貨の小数位で切り捨て、Service で計算）
    amount         numeric(15, 2) not null,
    start_date     date,
    end_date       date,
    settlement     varchar(10)    not null check (settlement in ('NONE', 'RANGE')),
    lower_hours    numeric(4, 1),
    upper_hours    numeric(4, 1),
    excess_rate    numeric(15, 2),
    deduction_rate numeric(15, 2),
    -- 対応する受注明細（sales_order_line.line_id、発注の受注の明細）
    sales_line_id  uuid,
    note           varchar(500),
    deleted_at     timestamptz
);
create unique index uq_purchase_order_line on purchase_order_line (order_id, sort_order) where deleted_at is null;
create index idx_purchase_order_line_id on purchase_order_line (line_id);
create index idx_purchase_order_line_sales_line on purchase_order_line (sales_line_id);
create index idx_purchase_order_line_employee on purchase_order_line (employee_id);

-- 添付（注文請書・見積書など）
create table purchase_order_file
(
    order_id   uuid not null references purchase_order (id),
    sort_order int  not null,
    file_id    uuid not null,
    deleted_at timestamptz
);
create unique index uq_purchase_order_file on purchase_order_file (order_id, sort_order) where deleted_at is null;

-- AI の参照用視图（purchase:view）。説明は V15 と同じく comment に書く
create view ai.purchase_orders as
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
       po.created_at
from purchase_order po
         join partner pa on pa.id = po.partner_id
         left join sales_order so on so.id = po.sales_order_id and so.deleted_at is null
         left join dept d on d.id = po.dept_id
         left join employee o on o.id = po.owner_id
where po.deleted_at is null;
comment on view ai.purchase_orders is 'Purchase orders (発注) to suppliers / freelancers. Screen: /purchase-orders/{id}. amount excludes tax.';
comment on column ai.purchase_orders.number is 'Purchase order number (発注番号, H2026-0001)';
comment on column ai.purchase_orders.partner_code is 'Supplier (partner with is_supplier)';
comment on column ai.purchase_orders.sales_order_number is 'Related sales order (ai.orders.number); empty for internal purchases';
comment on column ai.purchase_orders.contract_type is 'quasi_mandate (準委任 / SES), contract_work (請負), dispatch (派遣) or other';
comment on column ai.purchase_orders.status is 'draft, ordered, completed or cancelled';
comment on column ai.purchase_orders.owner_name is 'Person in charge (employee; sent as a code)';
comment on column ai.purchase_orders.amount is 'Purchase amount excluding tax, in currency';

create view ai.purchase_order_lines as
select po.number              as purchase_order_number,
       l.sort_order + 1       as line_no,
       l.item,
       e.code                 as employee_code,
       e.name                 as employee_name,
       lower(l.unit)          as unit,
       l.unit_price,
       l.quantity,
       l.amount,
       l.start_date,
       l.end_date,
       lower(l.settlement)    as settlement,
       l.lower_hours,
       l.upper_hours,
       l.excess_rate,
       l.deduction_rate,
       sl.unit_price          as sales_unit_price,
       sl.unit_price - l.unit_price as margin,
       l.note
from purchase_order_line l
         join purchase_order po on po.id = l.order_id and po.deleted_at is null
         left join employee e on e.id = l.employee_id
         left join sales_order_line sl
                   on sl.line_id = l.sales_line_id and sl.order_id = po.sales_order_id and sl.deleted_at is null
                       and sl.unit = l.unit
where l.deleted_at is null;
comment on view ai.purchase_order_lines is 'Purchase order lines. Join ai.purchase_orders on purchase_order_number = number.';
comment on column ai.purchase_order_lines.employee_name is 'Engineer (employee; sent as a code)';
comment on column ai.purchase_order_lines.unit is 'month, hour or lot';
comment on column ai.purchase_order_lines.sales_unit_price is 'Unit price of the related sales order line (same unit only)';
comment on column ai.purchase_order_lines.margin is 'Gross margin per unit: sales_unit_price - unit_price';

-- 角色：位 16 = 発注（pms_ai_r16..r31）。0..15 は V15 で作成済み
do
$$
    declare
        n int;
        r text;
    begin
        if not exists (select from pg_roles where rolname = 'pms_ai_purchase') then
            create role pms_ai_purchase nologin;
        end if;
        for n in 16..31
            loop
                r := 'pms_ai_r' || n;
                if not exists (select from pg_roles where rolname = r) then
                    execute format('create role %I nologin', r);
                end if;
                execute format('grant pms_ai_base to %I', r);
                if n & 1 > 0 then execute format('grant pms_ai_partner to %I', r); end if;
                if n & 2 > 0 then execute format('grant pms_ai_employee to %I', r); end if;
                if n & 4 > 0 then execute format('grant pms_ai_order to %I', r); end if;
                if n & 8 > 0 then execute format('grant pms_ai_invoice to %I', r); end if;
                execute format('grant pms_ai_purchase to %I', r);
                execute format('grant %I to %I', r, current_user);
            end loop;
    end
$$;

grant select on ai.purchase_orders, ai.purchase_order_lines to pms_ai_purchase;
