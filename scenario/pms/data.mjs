// 测试用的组织・人员・取引先。尽量接近实际的中小 IT 公司
export const DEPTS = [
  // code, name, parent, sort
  ['HQ', '本社', null, 0],
  ['ADM', '管理本部', 'HQ', 1],
  ['FIN', '財務経理部', 'ADM', 1],
  ['GA', '総務部', 'ADM', 2],
  ['HR', '人事部', 'ADM', 3],
  ['BIZ', '事業本部', 'HQ', 2],
  ['SS', 'システムソリューション事業部', 'BIZ', 1],
  ['SS1', '第一開発部', 'SS', 1],
  ['SS2', '第二開発部', 'SS', 2],
  ['BD', '事業推進部', 'BIZ', 9],
];

export const POSITIONS = [
  ['P10', '代表取締役社長', 10],
  ['P20', '取締役', 20],
  ['P30', '本部長', 30],
  ['P40', '事業部長', 40],
  ['P50', '部長', 50],
  ['P60', '課長', 60],
  ['P70', '主任', 70],
  ['P80', '一般', 80],
];

// 角色按机能划分（与演示数据相同的思路）
export const ROLES = [
  ['basic', '基本利用', '取引先・プロジェクト・受注の参照', ['partner:view', 'project:view', 'order:view']],
  ['approver', '申請承認', '作業時間・経費精算・発注の承認', ['employee:view', 'worktime:view', 'worktime:approve', 'expense:view', 'expense:approve', 'purchase:view', 'purchase:approve']],
  ['analytics', '経営分析', '月度粗利・予算実績の参照', ['employee:view', 'profit:view']],
  ['personnel', '人事管理', '社員・部署・役職・年休・給与の管理', ['employee:view', 'employee:edit', 'dept:edit', 'position:edit', 'leave:view', 'leave:edit', 'employee:cost', 'payroll:view', 'payroll:edit', 'system:user:view']],
  ['billing', '請求・入金', '請求書の作成・確定・取消、入金・消込', ['invoice:view', 'invoice:edit', 'invoice:issue', 'payment:edit', 'worktime:view']],
  ['payment', '支払', '仕入の確定・支払・全銀、経費の確認・支払', ['purchase:view', 'payable:view', 'payable:edit', 'expense:view', 'expense:pay']],
  ['bank', '口座管理', '社員・取引先の口座、自社情報', ['employee:view', 'employee:bank', 'partner:bank', 'company:edit']],
  ['system_admin', 'システム管理', 'ユーザー・ロール・権限ルール・操作ログ・ジョブ', ['system:user:view', 'system:user:edit', 'system:role:view', 'system:role:edit', 'system:audit:view', 'system:job:view', 'system:job:edit', 'system:approval:view']],
  ['calendar', '会社カレンダー', '会社の休日の登録', ['calendar:edit']],
  ['partner_editor', '取引先管理', '取引先の登録・編集', ['partner:view', 'partner:edit']],
  ['order_editor', '受注管理', 'プロジェクト・受注・発注、請求書の作成・確定申請、作業時間の代理入力', ['project:view', 'project:edit', 'order:view', 'order:edit', 'invoice:view', 'invoice:edit', 'purchase:view', 'purchase:edit', 'worktime:view', 'worktime:edit']],
  ['viewer', '社員閲覧', '社員の参照のみ（手動で付与）', ['employee:view']],
];

// 权限规则：dept, includeChildren, position, andAbove, types, role
export const RULES = [
  [null, false, null, false, ['regular', 'contract'], 'basic', '全正社員・契約社員'],
  [null, false, 'P50', true, null, 'approver', '部長以上'],
  [null, false, 'P50', true, null, 'analytics', '部長以上'],
  ['HR', true, null, false, null, 'personnel'],
  ['HR', true, null, false, null, 'bank', '給与振込（全銀データ）'],
  ['FIN', true, null, false, null, 'billing'],
  ['FIN', true, null, false, null, 'payment'],
  ['FIN', true, null, false, null, 'bank'],
  ['FIN', true, null, false, null, 'analytics'],
  ['GA', true, null, false, null, 'system_admin'],
  ['GA', true, null, false, null, 'calendar'],
  ['BD', true, null, false, null, 'partner_editor'],
  ['FIN', true, null, false, null, 'partner_editor'],
  [null, false, 'P40', true, null, 'partner_editor'],
  ['BIZ', true, 'P60', true, null, 'order_editor', '事業本部の課長以上'],
  ['BD', true, null, false, null, 'order_editor'],
];

// 人员：code, username, 姓名, カナ, 种别, 部署, 役职, 生日, 性别, 入社日, 所属取引先（BP 等）, 退职日
export const PEOPLE = [
  ['E001', 'yamada', '山田 太郎', 'ヤマダ タロウ', 'regular', 'HQ', 'P10', '1965-04-12', 'male', '2010-04-01'],
  ['E002', 'sato', '佐藤 花子', 'サトウ ハナコ', 'regular', 'FIN', 'P50', '1975-08-03', 'female', '2012-04-01'],
  ['E003', 'suzuki', '鈴木 一郎', 'スズキ イチロウ', 'regular', 'FIN', 'P80', '1992-11-20', 'male', '2018-04-01'],
  ['E004', 'takahashi', '高橋 美咲', 'タカハシ ミサキ', 'regular', 'GA', 'P50', '1980-02-14', 'female', '2014-10-01'],
  ['E005', 'tanaka', '田中 健', 'タナカ ケン', 'regular', 'HR', 'P50', '1978-06-30', 'male', '2013-04-01'],
  ['E006', 'ito', '伊藤 由美', 'イトウ ユミ', 'regular', 'HR', 'P80', '1995-01-09', 'female', '2020-04-01'],
  ['E007', 'watanabe', '渡辺 浩', 'ワタナベ ヒロシ', 'regular', 'BIZ', 'P30', '1970-09-25', 'male', '2011-04-01'],
  ['E008', 'nakamura', '中村 誠', 'ナカムラ マコト', 'regular', 'SS1', 'P50', '1982-12-01', 'male', '2015-04-01'],
  ['E009', 'kobayashi', '小林 大輔', 'コバヤシ ダイスケ', 'regular', 'SS1', 'P60', '1987-03-18', 'male', '2016-04-01'],
  ['E010', 'kato', '加藤 翔', 'カトウ ショウ', 'regular', 'SS1', 'P80', '1998-07-07', 'male', '2021-04-01'],
  ['E011', 'yoshida', '吉田 愛', 'ヨシダ アイ', 'contract', 'SS1', 'P80', '1990-05-22', 'female', '2023-10-01', null, '2026-11-30'],
  ['E012', 'yamamoto', '山本 剛', 'ヤマモト ツヨシ', 'regular', 'SS2', 'P50', '1979-10-10', 'male', '2014-04-01'],
  ['E013', 'matsumoto', '松本 直樹', 'マツモト ナオキ', 'regular', 'SS2', 'P80', '2003-02-28', 'male', '2026-04-01'],
  ['E014', 'inoue', '井上 彩', 'イノウエ アヤ', 'regular', 'BD', 'P80', '1993-04-04', 'female', '2019-04-01'],
  ['B001', 'nguyen', 'グエン ヴァン アン', 'グエン ヴァン アン', 'partner', 'SS1', null, null, null, '2026-10-01', 'TECH'],
  ['B002', 'kimura', '木村 拓也', 'キムラ タクヤ', 'freelance', 'SS2', null, null, null, '2026-10-01', 'KIMURA'],
  ['B003', 'hayashi', '林 さくら', 'ハヤシ サクラ', 'partner', 'SS2', null, null, null, '2026-10-01', 'STAFF'],
];

// 取引先：key, 名称, カナ, 顾客, 协力会社, 締日, 支払月, 支払日, 振込手数料
export const PARTNERS = [
  ['SAKURA', '株式会社サクラ商事', 'サクラシヨウジ', true, false, 31, 1, 31],
  ['TOTO', '東都銀行システム株式会社', 'トウトギンコウシステム', true, false, 31, 2, 10],
  ['TECH', '株式会社テックパートナー', 'テックパートナー', false, true, 31, 1, 31, 'ours'],
  ['KIMURA', '木村 拓也', 'キムラ タクヤ', false, true, 31, 2, 31, 'theirs'],
  ['STAFF', '株式会社スタッフサービス東京', 'スタッフサービストウキョウ', false, true, 31, 1, 31, 'ours'],
];

export const MONTHS = ['2026-10', '2026-11', '2026-12'];
