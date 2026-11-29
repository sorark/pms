-- 乐观锁版本号（JPA @Version）
alter table customer add column version bigint not null default 0;
