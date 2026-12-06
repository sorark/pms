-- 取引先の振込口座（支払先。一社一口座）と、社員の所属会社を取引先（協力会社）への参照に変更

-- 取引先の振込口座：権限 partner:bank を持つ人だけが参照・編集できる（項目は社員の振込口座と同じ）
create table partner_bank_account
(
    id             uuid primary key     default gen_random_uuid(),
    partner_id     uuid        not null references partner (id),
    bank_code      varchar(4)  not null check (bank_code ~ '^[0-9]{4}$'),
    bank_name      varchar(50) not null,
    branch_code    varchar(3)  not null check (branch_code ~ '^[0-9]{3}$'),
    branch_name    varchar(50) not null,
    account_type   varchar(10) not null check (account_type in ('ORDINARY', 'CHECKING', 'SAVINGS')),
    account_number varchar(7)  not null check (account_number ~ '^[0-9]{7}$'),
    account_holder varchar(40) not null,
    version        bigint      not null default 0,
    created_at     timestamptz not null default now(),
    created_by     uuid,
    updated_at     timestamptz not null default now(),
    updated_by     uuid,
    deleted_at     timestamptz
);
create unique index uk_partner_bank_account_partner on partner_bank_account (partner_id) where deleted_at is null;

-- 社員の所属会社（BP・個人事業主の契約元）：文字列から取引先 ID へ
alter table employee add column partner_id uuid references partner (id);
create index idx_employee_partner on employee (partner_id);

-- 既存の所属会社：名称または略称が一致する取引先に紐付ける。一致する取引先がなければ協力会社として登録する
-- （カナは不明なので名称を仮に入れ、備考に記載。取引先画面で修正する）
insert into partner (code, name, name_kana, is_supplier, status, note)
select 'T' || lpad(nextval('partner_code_seq')::text, 5, '0'), c.company, left(c.company, 200), true, 'ACTIVE',
       '社員の所属会社から移行（名称カナを確認してください）'
from (select distinct e.company
      from employee e
      where e.company is not null
        and e.deleted_at is null
        and not exists (select 1
                        from partner p
                        where p.deleted_at is null
                          and (p.name = e.company or p.short_name = e.company))
      order by e.company) c;

update employee e
set partner_id = (select p.id
                  from partner p
                  where p.deleted_at is null
                    and (p.name = e.company or p.short_name = e.company)
                  order by p.is_supplier desc, p.code
                  limit 1)
where e.company is not null;

-- 紐付いた取引先は協力会社とする
update partner p
set is_supplier = true
where not p.is_supplier
  and exists (select 1 from employee e where e.partner_id = p.id and e.deleted_at is null);

alter table employee drop column company;
