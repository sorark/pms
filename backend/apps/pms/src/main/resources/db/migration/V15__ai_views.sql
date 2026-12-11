-- AI 助手的数据库查询（query_database）用的视图层与只读角色。
--
-- AI 写的 SQL 只能读 ai schema 的视图：
--   * 视图已排除逻辑删除的数据，编码 / 名称已关联好，枚举为小写（与接口一致）
--   * 个人信息不放进视图：性别、出生年月日、联系方式、住址、口座、登录账号、取引先的联系人与代表者。
--     社员姓名（name 列）由后台在结果中换成代号后才发给 AI
--   * 视图与列的说明（comment）就是给 AI 的数据库说明，修改视图时一起维护
--
-- 权限：视图按画面的查看权限分组授予组角色（pms_ai_partner 等），执行时 SET LOCAL ROLE 为
-- 「当前用户拥有的权限组合」对应的角色 pms_ai_r<n>（n 的位：1 取引先 / 2 社员 / 4 受注 / 8 请求・入金），
-- 所以没有权限的视图在数据库层面就读不到。角色是集群级对象，已存在时沿用。

create schema ai;

-- 组织（所有人可读）
create view ai.departments as
select d.code, d.name, p.code as parent_code, d.sort
from dept d
         left join dept p on p.id = d.parent_id and p.deleted_at is null
where d.deleted_at is null;
comment on view ai.departments is 'Departments (tree). parent_code is the parent department; top-level departments have none.';
comment on column ai.departments.sort is 'Display order among siblings';

create view ai.positions as
select code, name, sort
from job_position
where deleted_at is null;
comment on view ai.positions is 'Positions (job titles). A smaller sort means a higher rank.';

-- 社员（employee:view）
create view ai.employees as
select e.id,
       e.code,
       e.name,
       lower(e.type)                                                      as type,
       d.code                                                             as dept_code,
       d.name                                                             as dept_name,
       jp.code                                                            as position_code,
       jp.name                                                            as position_name,
       jp.sort                                                            as position_sort,
       e.hire_date,
       e.retire_date,
       case when e.retire_date < current_date then 'retired' else 'active' end as status,
       pa.code                                                            as partner_code,
       pa.name                                                            as partner_name,
       e.note
from employee e
         left join dept d on d.id = e.dept_id and d.deleted_at is null
         left join job_position jp on jp.id = e.position_id and jp.deleted_at is null
         left join partner pa on pa.id = e.partner_id and pa.deleted_at is null
where e.deleted_at is null;
comment on view ai.employees is 'Employees. Screen: /employees/{id}. Age, birth date, gender, contact details, address and bank accounts are not available.';
comment on column ai.employees.name is 'Full name (sent to you as a code like [[P:...]])';
comment on column ai.employees.type is 'regular, contract, freelance, or partner (BP: staff of a partner company)';
comment on column ai.employees.position_sort is 'Rank of the position: smaller is higher';
comment on column ai.employees.status is 'active, or retired (retire_date before today)';
comment on column ai.employees.partner_code is 'Partner company of a BP (type partner)';

-- 取引先（partner:view）
create view ai.partners as
select p.id,
       p.code,
       p.name,
       p.short_name,
       p.name_en,
       p.is_customer,
       p.is_supplier,
       p.corporate_number,
       p.invoice_number,
       p.address,
       p.url,
       p.closing_day,
       p.payment_month,
       p.payment_day,
       o.code             as owner_code,
       o.name             as owner_name,
       lower(p.status)    as status,
       p.note,
       p.created_at
from partner p
         left join employee o on o.id = p.owner_id and o.deleted_at is null
where p.deleted_at is null;
comment on view ai.partners is 'Business partners (customers and suppliers). Screen: /partners/{id}. Contact persons and the representative are not available.';
comment on column ai.partners.closing_day is 'Billing closing day (31 = end of month)';
comment on column ai.partners.payment_month is 'Payment month after closing: 0 = same month, 1 = next month, ...';
comment on column ai.partners.payment_day is 'Payment day (31 = end of month)';
comment on column ai.partners.owner_name is 'Our sales owner (employee; sent as a code)';
comment on column ai.partners.status is 'active or stopped';

-- 受注（order:view）
create view ai.orders as
select so.id,
       so.number,
       pa.code                  as partner_code,
       pa.name                  as partner_name,
       so.title,
       lower(so.contract_type)  as contract_type,
       lower(so.status)         as status,
       so.order_date,
       so.start_date,
       so.end_date,
       d.code                   as dept_code,
       d.name                   as dept_name,
       o.code                   as owner_code,
       o.name                   as owner_name,
       so.customer_order_no,
       so.currency,
       so.amount,
       so.note,
       so.created_at
from sales_order so
         join partner pa on pa.id = so.partner_id
         left join dept d on d.id = so.dept_id
         left join employee o on o.id = so.owner_id
where so.deleted_at is null;
comment on view ai.orders is 'Sales orders (受注). Screen: /orders/{id}. amount excludes tax.';
comment on column ai.orders.number is 'Order number (受注番号)';
comment on column ai.orders.contract_type is 'quasi_mandate (準委任 / SES), contract_work (請負), dispatch (派遣) or other';
comment on column ai.orders.status is 'prospect, ordered, completed, lost or cancelled';
comment on column ai.orders.owner_name is 'Sales owner (employee; sent as a code)';
comment on column ai.orders.amount is 'Order amount excluding tax, in currency';

create view ai.order_lines as
select so.number          as order_number,
       l.sort_order + 1   as line_no,
       l.item,
       e.code             as employee_code,
       e.name             as employee_name,
       lower(l.unit)      as unit,
       l.unit_price,
       l.quantity,
       l.amount,
       l.start_date,
       l.end_date,
       lower(l.settlement) as settlement,
       l.lower_hours,
       l.upper_hours,
       l.excess_rate,
       l.deduction_rate,
       l.note
from sales_order_line l
         join sales_order so on so.id = l.order_id and so.deleted_at is null
         left join employee e on e.id = l.employee_id
where l.deleted_at is null;
comment on view ai.order_lines is 'Sales order lines (one row per item / assigned engineer). Join ai.orders on order_number = number.';
comment on column ai.order_lines.employee_name is 'Assigned engineer (employee; sent as a code)';
comment on column ai.order_lines.unit is 'month, hour or lot';
comment on column ai.order_lines.settlement is 'none, or range (hours outside lower_hours..upper_hours are settled at excess_rate / deduction_rate)';

-- 请求・入金（invoice:view）
create view ai.invoices as
select i.id,
       i.number,
       pa.code                    as partner_code,
       pa.name                    as partner_name,
       so.number                  as order_number,
       i.title,
       i.billing_month,
       i.invoice_date,
       i.due_date,
       lower(i.status)            as status,
       i.currency,
       i.subtotal,
       i.tax,
       i.total,
       i.paid_amount,
       case when i.status = 'ISSUED' then i.total - i.paid_amount else 0 end as balance,
       i.issued_at,
       i.dunned_at,
       i.cancel_reason,
       i.note
from invoice i
         join partner pa on pa.id = i.partner_id
         left join sales_order so on so.id = i.order_id
where i.deleted_at is null;
comment on view ai.invoices is 'Invoices (請求書). Screen: /invoices/{id}. Receivables are issued invoices with balance > 0; overdue ones also have due_date before today.';
comment on column ai.invoices.billing_month is 'Billing month (first day of the month)';
comment on column ai.invoices.status is 'draft, issued or cancelled. Only issued invoices count as sales / receivables.';
comment on column ai.invoices.subtotal is 'Amount excluding tax';
comment on column ai.invoices.total is 'Amount including tax';
comment on column ai.invoices.paid_amount is 'Amount cleared by payments (including transfer fees)';
comment on column ai.invoices.balance is 'Unpaid amount of an issued invoice (0 for draft / cancelled)';
comment on column ai.invoices.dunned_at is 'When a payment reminder was last sent';

create view ai.invoice_lines as
select i.number            as invoice_number,
       l.sort_order + 1    as line_no,
       l.item,
       lower(l.unit)       as unit,
       l.unit_price,
       l.quantity,
       l.amount,
       lower(l.tax_category) as tax_category,
       l.work_hours,
       l.settlement_amount,
       l.note
from invoice_line l
         join invoice i on i.id = l.invoice_id and i.deleted_at is null
where l.deleted_at is null;
comment on view ai.invoice_lines is 'Invoice lines. Join ai.invoices on invoice_number = number.';
comment on column ai.invoice_lines.tax_category is 'standard (10%), reduced (8%) or exempt';

create view ai.payments as
select p.id,
       pa.code          as partner_code,
       pa.name          as partner_name,
       p.payment_date,
       p.amount,
       p.currency,
       lower(p.method)  as method,
       p.note
from payment p
         join partner pa on pa.id = p.partner_id
where p.deleted_at is null;
comment on view ai.payments is 'Received payments (入金). Screen: /payments/{id}.';
comment on column ai.payments.method is 'transfer or other';

create view ai.payment_allocations as
select a.payment_id, i.number as invoice_number, a.amount, a.fee
from payment_allocation a
         join payment p on p.id = a.payment_id and p.deleted_at is null
         join invoice i on i.id = a.invoice_id
where a.deleted_at is null;
comment on view ai.payment_allocations is 'How payments were applied to invoices (消込). fee is the transfer fee borne by us.';

-- 角色
do
$$
    declare
        grp  text;
        n    int;
        r    text;
    begin
        foreach grp in array array ['pms_ai_base', 'pms_ai_partner', 'pms_ai_employee', 'pms_ai_order', 'pms_ai_invoice']
            loop
                if not exists (select from pg_roles where rolname = grp) then
                    execute format('create role %I nologin', grp);
                end if;
            end loop;
        for n in 0..15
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
                -- 后台的数据库用户要能 SET ROLE 为它
                execute format('grant %I to %I', r, current_user);
            end loop;
    end
$$;

grant usage on schema ai to pms_ai_base;
grant select on ai.departments, ai.positions to pms_ai_base;
grant select on ai.partners to pms_ai_partner;
grant select on ai.employees to pms_ai_employee;
grant select on ai.orders, ai.order_lines to pms_ai_order;
grant select on ai.invoices, ai.invoice_lines, ai.payments, ai.payment_allocations to pms_ai_invoice;
