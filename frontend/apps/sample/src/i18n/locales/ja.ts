import type { AppMessages } from './zh-CN'

const ja = {
  app: {
    name: 'Raku Admin',
    demoAccounts: 'デモアカウント：admin / admin123 または viewer / viewer123',
  },
  menu: {
    dashboard: 'ダッシュボード',
    business: '業務サンプル',
    customers: '顧客管理',
    examples: 'コンポーネント例',
    formExample: 'フォーム部品',
  },
  dashboard: {
    title: 'ダッシュボード',
    description: '業務データの概要',
    vsYesterday: '前日比',
    trendTitle: '直近 14 日間の推移',
    trendDescription: 'アクセス数と注文数',
    visits: 'アクセス数',
    orders: '注文数',
    cards: {
      users: 'ユーザー総数',
      visits: '本日のアクセス',
      orders: '本日の注文',
      revenue: '本日の売上',
    },
  },
  customer: {
    title: '顧客管理',
    description:
      'サンプル業務モジュール：顧客の登録・編集・削除（crud-module の標準的な書き方の例）',
    create: '顧客を追加',
    edit: '顧客を編集',
    deleteConfirm: '顧客「{{name}}」を削除しますか？',
    selected: '{{count}} 件選択中',
    keyword: 'キーワード',
    keywordPlaceholder: '名称 / メール',
    fields: {
      name: '名称',
      email: 'メールアドレス',
      level: 'ランク',
      status: 'ステータス',
      createdAt: '作成日時',
      creditLimit: '与信限度額',
      currency: '通貨',
    },
    levels: {
      key: '重点顧客',
      normal: '一般顧客',
      potential: '見込み顧客',
    },
    statuses: {
      active: '取引中',
      inactive: '取引停止',
    },
  },
  examples: {
    title: 'フォーム部品',
    description:
      'SchemaForm 設定駆動フォーム：zod バリデーション + 多様なフィールド + カスタム描画',
    drawer: 'ドロワーフォーム',
    drawerDescription: '項目が多い場合は DrawerForm を使用します',
    openDrawer: 'ドロワーフォームを開く',
    submitted: '送信しました：{{name}}',
    validated: 'バリデーション成功',
    newProject: 'プロジェクト作成',
    allFieldTypes: 'すべてのフィールドタイプの例',
    result: '送信結果',
    resultDescription: 'Descriptions による詳細表示',
    resultEmpty: '送信後にここに表示されます',
    others: 'その他の部品',
    fields: {
      name: '名称',
      note: 'メモ',
      title: 'タイトル',
      titlePlaceholder: 'プロジェクト名',
      category: 'カテゴリ',
      budget: '予算（円）',
      publishAt: '公開日',
      priority: '優先度',
      public: '公開',
      publicHint: '公開すると全員が閲覧できます',
      remark: '備考',
      files: '添付ファイル',
      agree: '利用規約を読み、同意します',
    },
    categories: {
      product: 'プロダクト',
      ops: '運用',
      tech: '技術',
    },
    priorities: {
      low: '低',
      medium: '中',
      high: '高',
    },
    tags: {
      default: 'デフォルト',
      processing: '処理中',
      success: '成功',
      warning: '警告',
      error: '失敗',
    },
  },
} satisfies AppMessages

export default ja
