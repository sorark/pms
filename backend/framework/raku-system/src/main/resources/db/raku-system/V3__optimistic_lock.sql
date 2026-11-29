-- 乐观锁版本号（JPA @Version）：每次修改加 1，用于检测并发编辑
alter table app_user add column version bigint not null default 0;
alter table role add column version bigint not null default 0;
alter table dept add column version bigint not null default 0;
