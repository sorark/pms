-- 逻辑删除：删除时只写入 deleted_at，查询时自动排除（Hibernate @SoftDelete），历史数据与引用保持完整
alter table app_user add column deleted_at timestamptz;
alter table role add column deleted_at timestamptz;
alter table dept add column deleted_at timestamptz;

-- 唯一约束只针对未删除的数据：删除后同名的用户名、角色编码可以再次使用
alter table app_user drop constraint app_user_username_key;
create unique index uq_app_user_username on app_user (lower(username)) where deleted_at is null;
alter table role drop constraint role_code_key;
create unique index uq_role_code on role (code) where deleted_at is null;

-- 逻辑删除实体的集合表（角色的权限、用户的角色）也由 Hibernate 按逻辑删除处理：
-- 移除的行保留并写入 deleted_at，主键改为只约束未删除的行（重新加回同一权限/角色不冲突）
alter table role_permission add column deleted_at timestamptz;
alter table role_permission drop constraint role_permission_pkey;
create unique index uq_role_permission on role_permission (role_id, permission) where deleted_at is null;

alter table user_role add column deleted_at timestamptz;
alter table user_role drop constraint user_role_pkey;
create unique index uq_user_role on user_role (user_id, role_id) where deleted_at is null;
