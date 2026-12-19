-- 作業区分に「プロジェクト作業」（PROJECT）を追加：受注明細を選ばず、顧客のプロジェクトだけを指定する作業
alter table work_entry
    drop constraint work_entry_category_check,
    drop constraint work_entry_project_check,
    add constraint work_entry_category_check check (category in
                                                    ('ORDER', 'PROJECT', 'STANDBY', 'TRAINING', 'INTERNAL', 'PROPOSAL',
                                                     'OTHER', 'PAID_LEAVE', 'HALF_PAID_LEAVE', 'SPECIAL_LEAVE',
                                                     'ABSENCE')),
    add constraint work_entry_project_check check (project_id is null or category in ('PROJECT', 'INTERNAL', 'PROPOSAL'));
