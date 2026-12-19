-- 年末調整 第 1 段階：本人の申告（扶養控除等・基礎控除・配偶者控除等・保険料控除・前職・住宅借入金等特別控除）。
-- 社員 × 年 1 件、本人（または人事の代理入力）が入力して提出し、人事が承認すると確定（変更不可、人事が差し戻すと入力中）。
-- 正社員・契約社員だけ（Service で検査）。金額は円（年末調整は日本の所得税なので通貨は JPY）

create table year_end_declaration
(
    id                    uuid primary key        default gen_random_uuid(),
    employee_id           uuid           not null references employee (id),
    year                  integer        not null check (year between 2000 and 2100),
    -- OPEN：入力中（未提出・承認中・差し戻しを含む） / CONFIRMED：人事が確認済み
    status                varchar(20)    not null check (status in ('OPEN', 'CONFIRMED')),
    currency              varchar(3)     not null default 'JPY',
    -- 本人：障害者（一般 / 特別）、寡婦・ひとり親、勤労学生、給与以外の所得の見積額
    self_disability       varchar(20)    not null default 'NONE'
        check (self_disability in ('NONE', 'GENERAL', 'SPECIAL')),
    widow                 varchar(20)    not null default 'NONE' check (widow in ('NONE', 'WIDOW', 'SINGLE_PARENT')),
    working_student       boolean        not null default false,
    other_income          numeric(15, 2) not null default 0 check (other_income >= 0),
    -- 保険料控除申告書：その年に支払った保険料・掛金
    life_new_general      numeric(15, 2) not null default 0 check (life_new_general >= 0),
    life_old_general      numeric(15, 2) not null default 0 check (life_old_general >= 0),
    life_care_medical     numeric(15, 2) not null default 0 check (life_care_medical >= 0),
    life_new_pension      numeric(15, 2) not null default 0 check (life_new_pension >= 0),
    life_old_pension      numeric(15, 2) not null default 0 check (life_old_pension >= 0),
    earthquake            numeric(15, 2) not null default 0 check (earthquake >= 0),
    old_long_term         numeric(15, 2) not null default 0 check (old_long_term >= 0),
    -- 本人が直接支払った社会保険料（国民年金・国民健康保険など）、小規模企業共済等掛金（iDeCo を含む）
    social_insurance      numeric(15, 2) not null default 0 check (social_insurance >= 0),
    small_business        numeric(15, 2) not null default 0 check (small_business >= 0),
    -- 前職（年の途中で入社した人）：支払者・支払金額・社会保険料・源泉徴収税額（前職の源泉徴収票）
    prev_company          varchar(100),
    prev_payment          numeric(15, 2) not null default 0 check (prev_payment >= 0),
    prev_social_insurance numeric(15, 2) not null default 0 check (prev_social_insurance >= 0),
    prev_tax              numeric(15, 2) not null default 0 check (prev_tax >= 0),
    -- 住宅借入金等特別控除額（2 年目以降、住宅借入金等特別控除申告書の控除額）
    housing_loan_credit   numeric(15, 2) not null default 0 check (housing_loan_credit >= 0),
    note                  varchar(500),
    confirmed_at          timestamptz,
    confirmed_by          uuid,
    version               bigint         not null default 0,
    created_at            timestamptz    not null default now(),
    created_by            uuid,
    updated_at            timestamptz    not null default now(),
    updated_by            uuid,
    deleted_at            timestamptz
);
create unique index uq_year_end_declaration on year_end_declaration (employee_id, year) where deleted_at is null;
create index idx_year_end_declaration_year on year_end_declaration (year);

-- 配偶者・扶養親族（16 歳未満を含む。住民税の申告にも使う）。所得は合計所得金額の見積額
create table year_end_dependent
(
    declaration_id  uuid           not null references year_end_declaration (id),
    sort_order      integer        not null,
    name            varchar(100)   not null,
    name_kana       varchar(100),
    relation        varchar(20)    not null check (relation in ('SPOUSE', 'CHILD', 'PARENT', 'OTHER')),
    birth_date      date           not null,
    income          numeric(15, 2) not null default 0 check (income >= 0),
    living_together boolean        not null default true,
    -- 障害者：一般 / 特別 / 同居特別
    disability      varchar(20)    not null default 'NONE'
        check (disability in ('NONE', 'GENERAL', 'SPECIAL', 'SPECIAL_COHABITING')),
    non_resident    boolean        not null default false,
    note            varchar(200),
    deleted_at      timestamptz
);
create unique index uq_year_end_dependent on year_end_dependent (declaration_id, sort_order) where deleted_at is null;

-- 添付（保険料控除証明書・前職の源泉徴収票など）
create table year_end_declaration_file
(
    declaration_id uuid not null references year_end_declaration (id),
    sort_order     int  not null,
    file_id        uuid not null,
    deleted_at     timestamptz
);
create unique index uq_year_end_declaration_file on year_end_declaration_file (declaration_id, sort_order) where deleted_at is null;
