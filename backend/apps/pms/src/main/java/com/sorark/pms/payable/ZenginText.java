package com.sorark.pms.payable;

import java.text.Normalizer;
import java.util.Locale;

/**
 * 全銀フォーマットの文字への変換：半角カナ・英大文字・数字・空白と記号 ( ) - . / , ｢ ｣。
 * 全角カナ・平仮名・半角カナ・全角英数は変換し、濁点・半濁点は分ける（ガ → ｶﾞ）、小書き仮名は大きい仮名（ッ → ﾂ）、長音は「-」にする。
 */
final class ZenginText {

    private ZenginText() {}

    private static final String FULL = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンァィゥェォッャュョヮヰヱヵヶ";
    private static final String HALF = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜｦﾝｱｲｳｴｵﾂﾔﾕﾖﾜｲｴｶｹ";
    private static final String VOICED = "ガギグゲゴザジズゼゾダヂヅデドバビブベボ";
    private static final String VOICED_BASE = "カキクケコサシスセソタチツテトハヒフヘホ";
    private static final String SEMI = "パピプペポ";
    private static final String SEMI_BASE = "ハヒフヘホ";
    private static final String ALLOWED = " ()-./,";

    /**
     * 変換する。使えない文字があれば IllegalArgumentException（メッセージは元の文字列）。
     *
     * @param value 口座名義・依頼人名・金融機関名のカナなど
     */
    static String convert(String value) {
        var s = Normalizer.normalize(value == null ? "" : value.trim(), Normalizer.Form.NFKC)
                .toUpperCase(Locale.ROOT);
        var sb = new StringBuilder(s.length() + 8);
        for (var c : s.toCharArray()) {
            if (c >= 'ぁ' && c <= 'ゖ') c = (char) (c + 0x60); // 平仮名 → 片仮名
            if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || ALLOWED.indexOf(c) >= 0) {
                sb.append(c);
                continue;
            }
            switch (c) {
                case 'ー', '－', '‐', '−', '—', '～' -> sb.append('-');
                case '・', '。', '．' -> sb.append('.');
                case '、', '，' -> sb.append(',');
                case '「' -> sb.append('｢');
                case '」' -> sb.append('｣');
                case '　' -> sb.append(' ');
                case 'ヴ' -> sb.append("ｳﾞ");
                default -> {
                    int i;
                    if ((i = FULL.indexOf(c)) >= 0) sb.append(HALF.charAt(i));
                    else if ((i = VOICED.indexOf(c)) >= 0)
                        sb.append(HALF.charAt(FULL.indexOf(VOICED_BASE.charAt(i))))
                                .append('ﾞ');
                    else if ((i = SEMI.indexOf(c)) >= 0)
                        sb.append(HALF.charAt(FULL.indexOf(SEMI_BASE.charAt(i))))
                                .append('ﾟ');
                    else throw new IllegalArgumentException(value);
                }
            }
        }
        return sb.toString().replaceAll(" {2,}", " ");
    }

    /** 変換できないときは空（金融機関名など任意の項目） */
    static String convertOrBlank(String value) {
        try {
            return convert(value);
        } catch (IllegalArgumentException e) {
            return "";
        }
    }

    /** 左詰め・空白埋め（長いものは切る）。半角のみなので文字数 = バイト数 */
    static String text(String value, int length) {
        var v = value == null ? "" : value;
        if (v.length() > length) return v.substring(0, length);
        return v + " ".repeat(length - v.length());
    }

    /** 右詰め・0 埋め */
    static String number(long value, int length) {
        var v = Long.toString(value);
        if (v.length() > length) throw new IllegalArgumentException(v);
        return "0".repeat(length - v.length()) + v;
    }

    /** 数字の文字列を右詰め・0 埋め */
    static String digits(String value, int length) {
        var v = value == null ? "" : value;
        if (!v.matches("\\d*") || v.length() > length) throw new IllegalArgumentException(v);
        return "0".repeat(length - v.length()) + v;
    }
}
