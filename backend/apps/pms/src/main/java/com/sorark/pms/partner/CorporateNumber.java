package com.sorark.pms.partner;

/** 法人番号（13 桁）のチェックデジット検査。前端 types/partner.ts の isCorporateNumber と同じ規則 */
final class CorporateNumber {

    private CorporateNumber() {}

    /**
     * 先頭 1 桁がチェックデジット：9 − (Σ Pn × Qn mod 9)。Pn は残り 12 桁の下位から n 桁目、Qn は n が奇数なら 1、偶数なら 2
     */
    static boolean isValid(String number) {
        if (number == null || !number.matches("\\d{13}")) return false;
        int sum = 0;
        for (int n = 1; n <= 12; n++) {
            int p = number.charAt(13 - n) - '0';
            sum += p * (n % 2 == 1 ? 1 : 2);
        }
        return number.charAt(0) - '0' == 9 - sum % 9;
    }
}
