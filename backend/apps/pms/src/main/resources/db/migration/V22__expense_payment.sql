-- 経費精算 第 2 阶段：支払（経理確認済み → 支払済み、全銀データ）と明細の受注（関連付けた経費は月度粗利の原価に計上）

alter table expense_claim drop constraint expense_claim_status_check;
alter table expense_claim
    add constraint expense_claim_status_check check (status in ('OPEN', 'APPROVED', 'CONFIRMED', 'PAID'));

-- 支払日（全銀データの取組日）と支払を登録した日時・人
alter table expense_claim
    add column paid_on date,
    add column paid_at timestamptz,
    add column paid_by uuid;
create index idx_expense_claim_paid_on on expense_claim (paid_on);

-- 明細の受注（任意）。受注の部署・受注別の原価に計上する
alter table expense_line
    add column order_id uuid references sales_order (id);
create index idx_expense_line_order on expense_line (order_id);
