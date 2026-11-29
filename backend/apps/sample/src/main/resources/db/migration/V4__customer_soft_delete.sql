-- 逻辑删除（见 raku-system V4）；邮箱只在未删除的客户中唯一
alter table customer add column deleted_at timestamptz;
alter table customer drop constraint customer_email_key;
create unique index uq_customer_email on customer (lower(email)) where deleted_at is null;
