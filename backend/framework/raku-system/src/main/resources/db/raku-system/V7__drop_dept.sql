-- 部门不再属于框架：由各业务系统按自己的需要管理（如 pms 的部署）。
-- 删除用户的所属部门、部门表，以及角色中已不存在的部门权限。
-- 部门的操作日志、修改历史（sys.audit_log / sys.audit_change）作为历史记录保留。
alter table app_user drop column dept_id;
drop table dept;
delete from role_permission where permission like 'system:dept:%';
