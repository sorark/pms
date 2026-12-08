-- 確定時に生成した請求書 PDF（文件模块 sys.file_object）。送付した原本として保存し、再生成しない（電子帳簿保存法）
alter table invoice add column pdf_file_id uuid references sys.file_object (id);
