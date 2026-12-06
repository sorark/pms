-- 取引先（顧客・協力会社を一つのマスタで管理）と先方担当者
-- 共通列：乐观锁 version、创建 / 更新信息（AuditableEntity）、逻辑删除 deleted_at

-- 取引先コードの自動採番（T00001 形式）
create sequence partner_code_seq;

create table partner
(
    id               uuid primary key      default gen_random_uuid(),
    code             varchar(20)  not null,
    -- 正式名称・カナ（検索、並び順に使う）・略称
    name             varchar(100) not null,
    name_kana        varchar(200) not null,
    short_name       varchar(50),
    -- 英語名・英語略称
    name_en          varchar(200),
    short_name_en    varchar(50),
    -- 区分：顧客・協力会社（少なくとも一方）
    is_customer      boolean      not null default false,
    is_supplier      boolean      not null default false,
    representative   varchar(50),
    -- 法人番号（13 桁、チェックデジット付き）・適格請求書発行事業者登録番号（T + 13 桁）
    corporate_number varchar(13) check (corporate_number ~ '^[0-9]{13}$'),
    invoice_number   varchar(14) check (invoice_number ~ '^T[0-9]{13}$'),
    postal_code      varchar(8),
    address          varchar(200),
    phone            varchar(20),
    fax              varchar(20),
    url              varchar(200),
    -- 支払条件：締日（31 = 末日）、支払月（0 当月 / 1 翌月 / 2 翌々月 / 3 3ヶ月後）、支払日（31 = 末日）。3 項目とも指定するか、すべて未指定
    closing_day      int      check (closing_day between 1 and 31),
    payment_month    int      check (payment_month between 0 and 3),
    payment_day      int      check (payment_day between 1 and 31),
    -- 自社担当（社員）
    owner_id         uuid references employee (id),
    status           varchar(20)  not null check (status in ('ACTIVE', 'STOPPED')),
    note             varchar(1000),
    version          bigint       not null default 0,
    created_at       timestamptz  not null default now(),
    created_by       uuid,
    updated_at       timestamptz  not null default now(),
    updated_by       uuid,
    deleted_at       timestamptz,
    check (is_customer or is_supplier),
    check ((closing_day is null) = (payment_month is null) and (payment_month is null) = (payment_day is null))
);
create unique index uk_partner_code on partner (lower(code)) where deleted_at is null;
create unique index uk_partner_corporate_number on partner (corporate_number)
    where corporate_number is not null and deleted_at is null;
create index idx_partner_owner on partner (owner_id);
create index idx_partner_name_kana on partner (name_kana);
create index idx_partner_updated_at on partner (updated_at);

-- 先方担当者（主担当は取引先ごとに一人まで、Service で制御）
create table partner_contact
(
    id         uuid primary key      default gen_random_uuid(),
    partner_id uuid         not null references partner (id),
    name       varchar(50)  not null,
    name_kana  varchar(100),
    department varchar(100),
    title      varchar(50),
    email      varchar(254),
    phone      varchar(20),
    mobile     varchar(20),
    is_primary boolean      not null default false,
    note       varchar(500),
    version    bigint       not null default 0,
    created_at timestamptz  not null default now(),
    created_by uuid,
    updated_at timestamptz  not null default now(),
    updated_by uuid,
    deleted_at timestamptz
);
create index idx_partner_contact_partner on partner_contact (partner_id);
