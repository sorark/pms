-- プロジェクトへの関連付け（第 2 段階）：作業時間の社内開発・提案、経費精算の明細

-- 作業区分に「提案」を追加。社内開発・提案の行はプロジェクトを指定する（必須の検査は Service。既存の社内開発の行があっても失敗しないように、ここでは他の区分にプロジェクトがないことだけを検査）
alter table work_entry
    drop constraint work_entry_category_check,
    add column project_id uuid references project (id),
    add constraint work_entry_category_check check (category in
                                                    ('ORDER', 'STANDBY', 'TRAINING', 'INTERNAL', 'PROPOSAL', 'OTHER',
                                                     'PAID_LEAVE', 'HALF_PAID_LEAVE', 'SPECIAL_LEAVE', 'ABSENCE')),
    add constraint work_entry_project_check check (project_id is null or category in ('INTERNAL', 'PROPOSAL'));
create index idx_work_entry_project on work_entry (project_id);

-- 経費精算の明細のプロジェクト（任意）。受注を指定した明細は受注のプロジェクト
alter table expense_line
    add column project_id uuid references project (id);
create index idx_expense_line_project on expense_line (project_id);
