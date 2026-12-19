/**
 * 明細行（SchemaForm の list）の金額欄の幅：9 桁（999,999,999 = 10 億円未満）と右側の通貨コードが収まる。
 * 金額の入力欄は右側に通貨の分（56px）を空けるので、9rem では 7 桁までしか見えない
 */
export const LIST_AMOUNT_WIDTH = '11.5rem'
