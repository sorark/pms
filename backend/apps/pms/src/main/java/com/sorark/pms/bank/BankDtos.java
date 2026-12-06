package com.sorark.pms.bank;

/** 金融機関・支店マスタの選択肢（振込口座の入力で使う）。 */
public final class BankDtos {

    private BankDtos() {}

    /**
     * @param code 金融機関コード（4 桁）
     * @param name 名称（銀行は「〇〇銀行」）
     * @param kana カナ（全銀協の表記）
     */
    public record BankOption(String code, String name, String kana) {}

    /**
     * @param code 店番（3 桁）。ゆうちょ銀行は振込用の店番
     * @param name 支店名（「支店」は付かない）
     * @param kana カナ（全銀協の表記）
     */
    public record BranchOption(String code, String name, String kana) {}

    /** 口座登録時にマスタから取った名称 */
    public record BankNames(String bankName, String branchName) {}
}
