import {
  INSURANCE_FIELDS,
  PREV_AMOUNT_FIELDS,
  type YearEnd,
  type YearEndFormInput,
} from '@/types/year-end'

/** 申告の初期値（金額は后台の値、0 は空欄にして入力しやすくする） */
export function toYearEndValues(y: YearEnd): YearEndFormInput {
  const amount = (v: string) => (Number(v) === 0 ? '' : v)
  return {
    version: y.id ? y.version : null,
    selfDisability: y.selfDisability,
    widow: y.widow,
    workingStudent: y.workingStudent,
    otherIncome: amount(y.otherIncome),
    ...Object.fromEntries(INSURANCE_FIELDS.map((k) => [k, amount(y[k])])),
    ...Object.fromEntries(PREV_AMOUNT_FIELDS.map((k) => [k, amount(y[k])])),
    housingLoanCredit: amount(y.housingLoanCredit),
    prevCompany: y.prevCompany ?? '',
    note: y.note ?? '',
    dependents: y.dependents.map((d) => ({
      ...d,
      nameKana: d.nameKana ?? '',
      income: amount(d.income),
      note: d.note ?? '',
    })),
    files: y.files as never,
  }
}
