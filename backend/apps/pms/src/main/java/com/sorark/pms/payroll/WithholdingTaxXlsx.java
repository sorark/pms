package com.sorark.pms.payroll;

import com.sorark.pms.payroll.WithholdingTaxTable.Row;
import com.sorark.raku.ai.formfill.XlsxText;
import com.sorark.raku.core.error.ApiException;
import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;

/**
 * 国税庁が公開している月額表の Excel（.xlsx・旧形式の .xls、「給与所得の源泉徴収税額表（令和○年分） 月額表」）を税額表の行にする。
 *
 * <p>列は A 行番号・B 以上・C 未満・D〜K 甲（扶養親族等 0〜7 人）・L 乙。
 *
 * <ul>
 *   <li>通常の行：以上・未満・甲 8 列・乙がすべて数値
 *   <li>最初の行：「○円未満」で甲は 0、乙は文章（「…の 3.063％に相当する金額」）
 *   <li>高額の部分：「740,000円」のように金額 1 つの行（その金額の甲の税額）と、続く文章
 *       「740,000円を超える金額の20.42％に相当する金額を加算」（次の金額の行まで）。 乙は L 列の文章
 *       「259,000円に、…740,000円を超える金額の40.84％」がそれ以降の全部に適用される
 * </ul>
 *
 * .xls は {@link XlsText} で同じ文字形式にしてから読む（令和 8 年分は .xls だけ公開）。行が連続していない・加算率が読めないなど、形式が想定と違うときは 400
 */
final class WithholdingTaxXlsx {

    /** 甲・乙の列（A=0） */
    private static final int LOWER = 1;

    private static final int UPPER = 2;
    private static final int KO = 3;
    private static final int OTSU = 11;

    private static final Pattern NUMBER = Pattern.compile("[\\d,]+(\\.\\d+)?");
    /** 「740,000円を超える金額の20.42％」 */
    private static final Pattern OVER = Pattern.compile("([\\d,]+)円を超える金額の([\\d.]+)%");
    /** 乙：「259,000円に、…740,000円を超える金額の40.84％」 */
    private static final Pattern OTSU_FORMULA = Pattern.compile("([\\d,]+)円に、.*?([\\d,]+)円を超える金額の([\\d.]+)%");
    /** 最初の行の乙：「…の3.063％に相当する金額」 */
    private static final Pattern PLAIN_RATE = Pattern.compile("の([\\d.]+)%に相当");

    private static final Pattern YEAR = Pattern.compile("令和(\\d+)年分");

    private WithholdingTaxXlsx() {}

    /** 乙の算式：base +（金額 − from）× rate％ */
    private record OtsuFormula(BigDecimal from, BigDecimal base, BigDecimal rate) {
        BigDecimal at(BigDecimal amount) {
            return base.add(amount.subtract(from).multiply(rate).movePointLeft(2));
        }
    }

    /** 金額 1 つの行（その金額の甲の税額）と、次の金額の行までの甲の加算率 */
    private static final class Anchor {
        final BigDecimal amount;
        final List<BigDecimal> ko;
        BigDecimal koRate;

        Anchor(BigDecimal amount, List<BigDecimal> ko) {
            this.amount = amount;
            this.ko = ko;
        }
    }

    /** Excel（.xlsx または .xls）か */
    static boolean isExcel(byte[] bytes) {
        return XlsxText.isXlsx(bytes) || XlsText.isXls(bytes);
    }

    /** 見出しの「令和○年分」の西暦（読めなければ null） */
    static Integer year(String text) {
        var m = YEAR.matcher(text);
        return m.find() ? 2018 + Integer.parseInt(m.group(1)) : null;
    }

    /**
     * 解析する。year を指定したときは見出しの年分と一致しなければ 400
     *
     * @return 以上の昇順の行（未満が次の行の以上と一致する）
     */
    static List<Row> parse(byte[] bytes, int year) {
        String text;
        try {
            text = normalize(XlsText.isXls(bytes) ? XlsText.toText(bytes) : XlsxText.toText(bytes));
        } catch (IllegalArgumentException e) {
            throw invalid();
        }
        var sheetYear = year(text);
        if (sheetYear != null && sheetYear != year)
            throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "error.taxTableYearMismatch",
                            String.valueOf(sheetYear),
                            String.valueOf(year))
                    .withField("file");

        var rows = new ArrayList<Row>();
        var anchors = new ArrayList<Anchor>();
        var otsuFormulas = new TreeMap<BigDecimal, OtsuFormula>();
        var pending = new StringBuilder();
        for (var line : text.split("\n")) {
            if (line.startsWith("## ")) {
                // 最初のシートだけ
                if (!rows.isEmpty() || !anchors.isEmpty()) break;
                continue;
            }
            var cells = Arrays.asList(line.split("\t", -1));
            var otsuText = cell(cells, OTSU);
            // 年分によって文章の途中に空白がある（令和 7 年分：「給与等の 金額のうち 740,000円を 超える」）
            var f = OTSU_FORMULA.matcher(otsuText.replace(" ", ""));
            if (f.find()) {
                var formula = new OtsuFormula(number(f.group(2)), number(f.group(1)), number(f.group(3)));
                otsuFormulas.put(formula.from(), formula);
            }
            var lower = cell(cells, LOWER);
            var upper = cell(cells, UPPER);
            var ko = numbers(cells, KO, 8);
            if (isNumber(lower) && upper.contains("未満") && ko != null) {
                // 最初の行：○円未満
                var rate = PLAIN_RATE.matcher(otsuText);
                if (!rate.find()) throw invalid();
                rows.add(new Row(
                        BigDecimal.ZERO, number(lower), ko, BigDecimal.ZERO, BigDecimal.ZERO, number(rate.group(1))));
            } else if (isNumber(lower) && isNumber(upper) && ko != null && isNumber(otsuText)) {
                rows.add(new Row(number(lower), number(upper), ko, number(otsuText), BigDecimal.ZERO, BigDecimal.ZERO));
            } else if (lower.endsWith("円") && isNumber(lower) && upper.isEmpty() && ko != null) {
                attachRate(anchors, pending);
                anchors.add(new Anchor(number(lower), ko));
            } else {
                pending.append(cell(cells, KO));
            }
        }
        attachRate(anchors, pending);
        if (rows.isEmpty()) throw ApiException.badRequest("error.taxTableEmpty").withField("file");

        // 高額の部分：金額の行ごとに 1 行（未満は次の金額、最後は上限なし）。乙はその金額以前で最後の算式
        for (int i = 0; i < anchors.size(); i++) {
            var a = anchors.get(i);
            if (a.koRate == null) throw invalid();
            var upper = i + 1 < anchors.size() ? anchors.get(i + 1).amount : null;
            Map.Entry<BigDecimal, OtsuFormula> entry = otsuFormulas.floorEntry(a.amount);
            if (entry == null) throw invalid();
            var otsu = entry.getValue();
            rows.add(new Row(a.amount, upper, a.ko, otsu.at(a.amount), a.koRate, otsu.rate()));
        }
        // 連続していること（未満 = 次の以上）、最後だけ上限なし
        for (int i = 0; i < rows.size(); i++) {
            var r = rows.get(i);
            var last = i == rows.size() - 1;
            if (last ? r.upper() != null && !anchors.isEmpty() : r.upper() == null) throw invalid();
            if (!last && r.upper().compareTo(rows.get(i + 1).lower()) != 0) throw invalid();
        }
        return rows;
    }

    /** 金額の行の後に続く文章から甲の加算率を読む（「その金額を超える金額の○％」） */
    private static void attachRate(List<Anchor> anchors, StringBuilder pending) {
        if (!anchors.isEmpty()) {
            var a = anchors.getLast();
            var m = OVER.matcher(pending.toString().replace(" ", ""));
            while (m.find())
                if (number(m.group(1)).compareTo(a.amount) == 0) {
                    a.koRate = number(m.group(2));
                    break;
                }
        }
        pending.setLength(0);
    }

    private static List<BigDecimal> numbers(List<String> cells, int from, int count) {
        var list = new ArrayList<BigDecimal>();
        for (int i = from; i < from + count; i++) {
            var c = cell(cells, i);
            if (!isNumber(c)) return null;
            list.add(number(c));
        }
        return list;
    }

    private static String cell(List<String> cells, int i) {
        return i < cells.size() ? cells.get(i).strip() : "";
    }

    private static boolean isNumber(String s) {
        return NUMBER.matcher(s.replace("円", "").strip()).matches();
    }

    private static BigDecimal number(String s) {
        return new BigDecimal(s.replace("円", "").replace(",", "").strip());
    }

    /** 全角の数字・記号（％、，）を半角に、全角空白を半角に */
    private static String normalize(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFKC);
    }

    private static ApiException invalid() {
        return ApiException.badRequest("error.taxTableXlsxInvalid").withField("file");
    }
}
