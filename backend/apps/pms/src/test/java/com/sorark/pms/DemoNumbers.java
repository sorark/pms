package com.sorark.pms;

/**
 * 演示データの番号。番号の年は業務日付（受注日・開始日・発注日…）の年なので、登録した日に関係なく決まる：
 * 受注は 3 件目（物流システム改修、受注日 2025-09-20）だけ J2025-0001、プロジェクトは 2 件目（同、開始 2025-10-01）だけ P2025-0001、
 * 発注は 3 件目（下書き、開始 2027-01-01）だけ H2027-0001。ほかは 2026 年の連番。
 */
public final class DemoNumbers {

    private DemoNumbers() {}

    /** 登録順 n 件目の受注番号 */
    public static String order(int n) {
        return n == 3 ? "J2025-0001" : "J2026-%04d".formatted(n < 3 ? n : n - 1);
    }

    /** 登録順 n 件目のプロジェクト番号 */
    public static String project(int n) {
        return n == 2 ? "P2025-0001" : "P2026-%04d".formatted(n < 2 ? n : n - 1);
    }

    /** 登録順 n 件目の発注番号 */
    public static String purchase(int n) {
        return n == 3 ? "H2027-0001" : "H2026-%04d".formatted(n);
    }

    /** 接頭辞（J / P / H）で選ぶ */
    public static String of(char prefix, int n) {
        return switch (prefix) {
            case 'J' -> order(n);
            case 'P' -> project(n);
            case 'H' -> purchase(n);
            default -> throw new IllegalArgumentException("prefix " + prefix);
        };
    }
}
