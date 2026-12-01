import type { AppMessages } from './zh-CN'

const en = {
  app: {
    name: 'PMS',
    demoAccounts:
      'Development accounts: admin / admin123, hr / viewer123 (HR), viewer / viewer123 (read-only)',
  },
  menu: {
    personnel: 'Personnel',
    employees: 'Employees',
    depts: 'Departments',
    positions: 'Positions',
  },
  rules: {
    codeFormat: 'Use letters, digits, _ and - only',
    range: 'Enter an integer from 0 to 9999',
    kana: 'Enter in full-width katakana',
    romaji: "Use letters, spaces and . , ' - only",
    phone: 'Use digits, +, -, ( ) only',
    postalCode: 'Enter as 123-4567',
  },
  dept: {
    title: 'Departments',
    description:
      'Organization structure (can be nested). Searching employees by department includes sub-departments',
    create: 'New department',
    createChild: 'Add sub-department',
    edit: 'Edit department',
    deleteConfirm: 'Delete department "{{name}}"?',
    root: '(None — top level)',
    fields: { code: 'Code', name: 'Name', parent: 'Parent', sort: 'Order' },
  },
  position: {
    title: 'Positions',
    description: 'Job positions of employees. Smaller order first (usually highest rank first)',
    create: 'New position',
    edit: 'Edit position',
    deleteConfirm: 'Delete position "{{name}}"?',
    fields: { code: 'Code', name: 'Name', sort: 'Order' },
  },
  employee: {
    title: 'Employees',
    description:
      'Regular and contract employees, freelancers and partner staff (BP). Linking a sign-in account is optional',
    create: 'New employee',
    edit: 'Edit employee "{{name}}"',
    deleteConfirm: 'Delete employee "{{name}}"?',
    keyword: 'Keyword',
    keywordPlaceholder: 'Code, name, kana, romaji, email',
    retireBeforeHire: 'The leaving date cannot be earlier than the joining date',
    sections: {
      basic: 'Basic information',
      affiliation: 'Affiliation',
      contact: 'Contact',
      other: 'Other',
    },
    fields: {
      code: 'Employee code',
      type: 'Employee type',
      name: 'Name',
      nameKana: 'Name (kana)',
      nameRomaji: 'Name (romaji)',
      gender: 'Gender',
      birthDate: 'Date of birth',
      dept: 'Department',
      position: 'Position',
      company: 'Company',
      hireDate: 'Joined',
      retireDate: 'Left',
      status: 'Status',
      email: 'Work email',
      phone: 'Phone',
      postalCode: 'Postal code',
      address: 'Address',
      nearestStation: 'Nearest station',
      user: 'Sign-in account',
      note: 'Note',
    },
    hints: {
      nameKana: 'Hiragana and half-width katakana are converted automatically',
      company: 'Contracting company of partner staff and freelancers',
      retireDate: 'Treated as left from the day after',
    },
    account: {
      create: 'Create sign-in account',
      title: 'Create sign-in account for "{{name}}"',
      description:
        'Name, email and phone are taken from the employee. You can change or disable the account in Users later',
      username: 'Username',
      password: 'Initial password',
      roles: 'Roles',
      created: 'Sign-in account created',
    },
    types: {
      regular: 'Regular',
      contract: 'Contract',
      freelance: 'Freelance',
      partner: 'Partner (BP)',
    },
    genders: { male: 'Male', female: 'Female', other: 'Other' },
    statuses: { active: 'Active', retired: 'Left' },
  },
} satisfies AppMessages

export default en
