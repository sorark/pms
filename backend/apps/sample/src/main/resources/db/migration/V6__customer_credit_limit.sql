-- 示例：金额 + 币种（金额约定见 raku-core 的 Money）
-- 信用额度：可为空（未设定）；币种：ISO 4217 代码，小数位由币种决定（JPY 0 位，USD / CNY 2 位）
alter table customer add column credit_limit numeric(15, 2) check (credit_limit >= 0);
alter table customer add column currency varchar(3) not null default 'JPY';
