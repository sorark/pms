-- 创建人、最后更新时间、最后更新人（见 raku-system 的 AuditableEntity）
alter table customer add column created_by uuid;
alter table customer add column updated_at timestamptz;
alter table customer add column updated_by uuid;
update customer set updated_at = created_at;
alter table customer alter column updated_at set not null;
create index idx_customer_updated_at on customer (updated_at);
