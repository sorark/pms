-- 创建人、最后更新时间、最后更新人（见 AuditableEntity）。操作人不加外键：系统处理时为空，用户删除后历史仍保留
alter table dept add column created_by uuid;
alter table dept add column updated_at timestamptz;
alter table dept add column updated_by uuid;
update dept set updated_at = created_at;
alter table dept alter column updated_at set not null;

alter table role add column created_by uuid;
alter table role add column updated_at timestamptz;
alter table role add column updated_by uuid;
update role set updated_at = created_at;
alter table role alter column updated_at set not null;

alter table app_user add column created_by uuid;
alter table app_user add column updated_at timestamptz;
alter table app_user add column updated_by uuid;
update app_user set updated_at = created_at;
alter table app_user alter column updated_at set not null;
create index idx_app_user_updated_at on app_user (updated_at);
