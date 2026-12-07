-- 客户的联系人（明细行）：客户编辑表单中按行添加、删除，顺序为 sort_order
-- 客户为逻辑删除，集合表同样带 deleted_at（Hibernate 删除行时写入删除时间）
create table customer_contact
(
    customer_id uuid        not null references customer (id),
    sort_order  int         not null,
    name        varchar(50) not null,
    title       varchar(50),
    phone       varchar(30),
    email       varchar(254),
    deleted_at  timestamptz
);
create unique index uq_customer_contact on customer_contact (customer_id, sort_order) where deleted_at is null;
