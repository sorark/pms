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
  ['B001', 'nguyen', 'グエン ヴァン アン', 'グエン ヴァン アン', 'partner', 'SS1', null, null, null, '2025-01-01', 'TECH'],
  ['B002', 'kimura', '木村 拓也', 'キムラ タクヤ', 'freelance', 'SS2', null, null, null, '2025-01-01', 'KIMURA'],
  ['B003', 'hayashi', '林 さくら', 'ハヤシ サクラ', 'partner', 'SS2', null, null, null, '2025-01-01', 'STAFF'],
];

// 取引先：key, 名称, カナ, 顾客, 协力会社, 締日, 支払月, 支払日, 振込手数料
export const PARTNERS = [
  ['SAKURA', '株式会社サクラ商事', 'サクラシヨウジ', true, false, 31, 1, 31],
  ['TOTO', '東都銀行システム株式会社', 'トウトギンコウシステム', true, false, 31, 2, 10],
  ['TECH', '株式会社テックパートナー', 'テックパートナー', false, true, 31, 1, 31, 'ours'],
  ['KIMURA', '木村 拓也', 'キムラ タクヤ', false, true, 31, 2, 31, 'theirs'],
  ['STAFF', '株式会社スタッフサービス東京', 'スタッフサービストウキョウ', false, true, 31, 1, 31, 'ours'],
];

// 测试期间：2025-01〜2026-12 的 24 个月（工资从 2025-03 勤务月（4 月支给）开始用系统计算，之前的支付实绩录入为「导入前的给与支付」）
export const MONTHS = Array.from({ length: 24 }, (_, i) => `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
export const PAYROLL_START = '2025-03';
/** 导入前已支付的工资（支给日）：2024-12・2025-01・2025-02 勤务月 */
export const PRIOR_PAY_DATES = ['2025-01-24', '2025-02-25', '2025-03-25'];

/** 管理监督者（部长以上）：不支付残业・休日割增 */
export const MANAGERIAL = ['E001', 'E002', 'E004', 'E005', 'E007', 'E008', 'E012'];

export const quarterOf = (month) => `${month.slice(0, 4)}Q${Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1}`;
export function quarterRange(q) {
  const y = Number(q.slice(0, 4)), n = Number(q.slice(5));
  const start = `${y}-${String(n * 3 - 2).padStart(2, '0')}-01`;
  const endMonth = n * 3;
  const end = new Date(Date.UTC(y, endMonth, 0)).toISOString().slice(0, 10);
  return [start, end];
}
/** 日本时间的今天（服务器的「今天」：未来的日期不能用于发注日・送付日等） */
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());
export const notAfterToday = (date) => (date > today() ? today() : date);
export function addDays(date, days) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
/** 社员在该月是否在籍 */
export function employedIn(person, month) {
  const hire = person[9], retire = person[11];
  const start = `${month}-01`, end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  return (!hire || hire <= end) && (!retire || retire >= start);
}

// 2025 年的国民祝日（系统只预置 2026 年以后、祝日导入也只登记今年以后，过去的年份由管理员登记）
export const HOLIDAYS_2025 = [
  ['2025-01-01', '元日'], ['2025-01-02', '年始休業'], ['2025-01-03', '年始休業'], ['2025-01-13', '成人の日'],
  ['2025-02-11', '建国記念の日'], ['2025-02-23', '天皇誕生日'], ['2025-02-24', '休日'], ['2025-03-20', '春分の日'],
  ['2025-04-29', '昭和の日'], ['2025-05-03', '憲法記念日'], ['2025-05-04', 'みどりの日'], ['2025-05-05', 'こどもの日'],
  ['2025-05-06', '休日'], ['2025-07-21', '海の日'], ['2025-08-11', '山の日'], ['2025-09-15', '敬老の日'],
  ['2025-09-23', '秋分の日'], ['2025-10-13', 'スポーツの日'], ['2025-11-03', '文化の日'], ['2025-11-23', '勤労感謝の日'],
  ['2025-11-24', '休日'],
];

/**
 * 每个季度的受注・发注（一期契约一个受注、到期后更新）。
 * 吉田 2026-11-30 退职、松本 2026-04 入社后加入東都的时间精算明细；一式明细在 2025Q2 与 2026Q4
 */
export function contracts(q) {
  const [start, end] = quarterRange(q);
  const months = (s, e) => {
    const a = new Date(s + 'T00:00:00Z'), b = new Date(e + 'T00:00:00Z');
    return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() + 1;
  };
  const O1 = [
    ['保守リーダー 小林', 'E009', 900000, true],
    ['保守担当 加藤', 'E010', q >= '2026Q2' ? 850000 : 800000, true],
    ['保守担当 グエン', 'B001', 750000, true],
    ['保守担当 吉田', 'E011', 700000, true, q === '2026Q4' ? '2026-11-30' : null],
  ];
  const lots = { '2025Q2': ['機能追加（月次帳票）一式', 1200000, start, end], '2026Q4': ['追加開発（帳票改修）一式', 1500000, start, '2026-11-30'] };
  const O2 = [
    ...(q >= '2026Q2' ? [['開発支援 松本（時間精算）', 'E013', 5000, 'hour']] : []),
    ['PMO支援 木村', 'B002', 850000, true],
    ['技術リーダー 山本', 'E012', 950000, true],
  ];
  return {
    start, end, months,
    O1, lot: lots[q] ?? null, O2,
    O3: [['テスト要員 林', 'B003', 600000, false]],
    PO1: [['保守担当 グエン', 'B001', 650000, true]],
    PO2: [['PMO支援 木村', 'B002', 700000, true]],
    PO3: [['テスト要員 林', 'B003', 480000, false]],
  };
}
