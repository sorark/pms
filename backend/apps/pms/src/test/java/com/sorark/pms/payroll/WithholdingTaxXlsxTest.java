package com.sorark.pms.payroll;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sorark.pms.salary.TaxColumn;
import com.sorark.raku.core.error.ApiException;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;

/** 国税庁の月額表の Excel と同じ並び（行を減らしたもの）を読む */
class WithholdingTaxXlsxTest {

    private static final String KO_740 = "71000,64540,58060,51600,45140,38670,32200,25740";
    private static final String KO_1720 = "377200,370740,364270,357800,351340,344870,338400,331940";
    private static final String KO_3500 = "1125240,1118780,1112310,1105850,1099380,1092910,1086450,1079980";

    @Test
    void readsMonthlyTable() {
        var rows = WithholdingTaxXlsx.parse(table("令和９年分"), 2027);
        assertThat(rows).hasSize(6);
        // 最初の行：111,000 円未満。甲は 0、乙は 3.063%
        assertThat(rows.get(0).lower()).isEqualByComparingTo("0");
        assertThat(rows.get(0).upper()).isEqualByComparingTo("111000");
        assertThat(rows.get(0).otsuRate()).isEqualByComparingTo("3.063");
        assertThat(rows.get(1).ko().getFirst()).isEqualByComparingTo("140");
        assertThat(rows.get(1).otsu()).isEqualByComparingTo("4000");
        // 高額：740,000 円の行 + 20.42%、乙は 259,000 円 + 40.84%
        var r740 = rows.get(3);
        assertThat(r740.lower()).isEqualByComparingTo("740000");
        assertThat(r740.upper()).isEqualByComparingTo("1720000");
        assertThat(r740.ko().getFirst()).isEqualByComparingTo("71000");
        assertThat(r740.koRate()).isEqualByComparingTo("20.42");
        assertThat(r740.otsu()).isEqualByComparingTo("259000");
        assertThat(r740.otsuRate()).isEqualByComparingTo("40.84");
        // 3,500,000 円超：上限なし。乙は 1,720,000 円からの算式の値
        var last = rows.getLast();
        assertThat(last.upper()).isNull();
        assertThat(last.koRate()).isEqualByComparingTo("45.945");
        assertThat(last.otsu()).isEqualByComparingTo("1477121");

        // 税額：甲 0 人 800,000 円 = 71,000 + 60,000 × 20.42% = 83,252
        assertThat(WithholdingTaxTable.compute(r740, new BigDecimal("800000"), TaxColumn.KO, 0))
                .isEqualByComparingTo("83252");
        // 乙 2,130,000 円 = 659,300 + 410,000 × 45.945% = 847,674.5 → 847,674（合計を切り捨て）
        assertThat(WithholdingTaxTable.compute(rows.get(4), new BigDecimal("2130000"), TaxColumn.OTSU, 0))
                .isEqualByComparingTo("847674");
        // 最初の行の乙：100,000 × 3.063% = 3,063
        assertThat(WithholdingTaxTable.compute(rows.get(0), new BigDecimal("100000"), TaxColumn.OTSU, 0))
                .isEqualByComparingTo("3063");
    }

    @Test
    void rejectsOtherYearAndBrokenFormat() {
        assertThatThrownBy(() -> WithholdingTaxXlsx.parse(table("令和９年分"), 2026))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("code", "error.taxTableYearMismatch");
        // 加算率の文章がない
        var broken = new ArrayList<>(lines("令和９年分"));
        broken.removeIf(l -> l.contains("20.42"));
        assertThatThrownBy(() -> WithholdingTaxXlsx.parse(xlsx(broken), 2027))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("code", "error.taxTableXlsxInvalid");
    }

    /** 国税庁の令和 8 年分の月額表は .xls だけ公開：そのまま読み、.xlsx に変換したものと同じ行になる */
    @Test
    void readsTheReiwa7XlsWhoseOtsuTextHasSpaces() throws IOException {
        // 令和 7 年分の乙の算式は文章の途中に空白がある（「給与等の 金額のうち 740,000円を 超える」）
        var rows = WithholdingTaxXlsx.parse(resource("r07-monthly.xls"), 2025);
        assertThat(rows).hasSize(254);
        assertThat(rows.getFirst().upper()).isEqualByComparingTo("88000");
        assertThat(rows.getLast().upper()).isNull();
        var r740 = rows.stream()
                .filter(r -> r.lower().compareTo(new BigDecimal("740000")) == 0)
                .findFirst()
                .orElseThrow();
        assertThat(r740.ko().getFirst()).isEqualByComparingTo("73390");
        assertThat(r740.koRate()).isEqualByComparingTo("20.42");
        assertThat(r740.otsu()).isEqualByComparingTo("259800");
        assertThat(r740.otsuRate()).isEqualByComparingTo("40.84");
    }

    @Test
    void readsTheOfficialXls() throws IOException {
        var xls = resource("r08-monthly.xls");
        assertThat(XlsText.isXls(xls)).isTrue();
        assertThat(WithholdingTaxXlsx.isExcel(xls)).isTrue();
        var rows = WithholdingTaxXlsx.parse(xls, 2026);
        assertThat(rows).isEqualTo(WithholdingTaxXlsx.parse(resource("r08-monthly.xlsx"), 2026));
        assertThat(rows).hasSize(241);
        assertThat(rows.getFirst().upper()).isEqualByComparingTo("105000");
        assertThat(rows.getLast().upper()).isNull();
        // 甲 0 人 300,000 円の行（299,000 以上 302,000 未満）
        var r300 = rows.stream()
                .filter(r -> r.lower().compareTo(new BigDecimal("299000")) == 0)
                .findFirst()
                .orElseThrow();
        assertThat(r300.ko().getFirst()).isEqualByComparingTo("7930");
        assertThat(r300.otsu()).isEqualByComparingTo("53600");
        // 年分が違えば 400、壊れた .xls は形式エラー
        assertThatThrownBy(() -> WithholdingTaxXlsx.parse(xls, 2027))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("code", "error.taxTableYearMismatch");
        var broken = java.util.Arrays.copyOf(xls, 600);
        assertThatThrownBy(() -> WithholdingTaxXlsx.parse(broken, 2026))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("code", "error.taxTableXlsxInvalid");
        assertThat(XlsText.isXls(table("令和９年分"))).isFalse();
    }

    private static byte[] resource(String name) throws IOException {
        try (var in = WithholdingTaxXlsxTest.class.getResourceAsStream("/payroll/" + name)) {
            return java.util.Objects.requireNonNull(in, name).readAllBytes();
        }
    }

    /** 1 行 = 「列:値」をタブ区切り（列は A〜L） */
    private static List<String> lines(String year) {
        return List.of(
                "B:給与所得の源泉徴収税額表（" + year + "）",
                "B:以  上\tC:未  満",
                "A:1\tB:111000\tC:円未満\t" + ko("0,0,0,0,0,0,0,0") + "\tL:その月の社会保険料等控除後の給与等の金額の3.063％に相当する金額",
                "A:6\tB:111000\tC:113000\t" + ko("140,0,0,0,0,0,0,0") + "\tL:4000",
                "A:7\tB:113000\tC:740000\t" + ko("250,0,0,0,0,0,0,0") + "\tL:4100",
                "B:740,000円\t" + ko(KO_740) + "\tL:259000",
                "L:259,000円に、その月の社会保険料等控除後の給与等の金額のうち740,000円を超える金額の40.84％に相当する金額を加算した金額",
                "B: 740,000円を超え\tD: 740,000円の場合の税額に、その月の社会保険料等控除後の給与等の金額のう",
                "B: 1,720,000円に満た\tD: ち740,000円を超える金額の20.42％に相当する金額を加算した金額",
                "D:円\tE:円",
                "B:1,720,000円\t" + ko(KO_1720) + "\tL:659300",
                "L:659,300円に、その月の社会保険料等控除後の給与等の金額のうち1,720,000円を超える金額の45.945％に相当する金額を加算した金額",
                "D: 1,720,000円の場合の税額に、その月の社会保険料等控除後の給与等の金額のう",
                "D: ち1,720,000円を超える金額の40.84％に相当する金額を加算した金額",
                "B:3,500,000円\t" + ko(KO_3500),
                "B: 3,500,000円を超え\tD: 3,500,000円の場合の税額に、その月の社会保険料等控除後の給与等の金額のうち",
                "D: 3,500,000円を超える金額の45.945％に相当する金額を加算した金額",
                "B:扶養親族等の数が７人を超える場合には、１人ごとに1,610円を控除した金額");
    }

    private static String ko(String values) {
        var v = values.split(",");
        var out = new ArrayList<String>();
        for (int i = 0; i < 8; i++) out.add((char) ('D' + i) + ":" + v[i]);
        return String.join("\t", out);
    }

    private static byte[] table(String year) {
        return xlsx(lines(year));
    }

    /** 文字列の単元格（inlineStr）だけの最小 xlsx */
    private static byte[] xlsx(List<String> lines) {
        var sheet = new StringBuilder(
                "<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>");
        for (int r = 0; r < lines.size(); r++) {
            sheet.append("<row r=\"").append(r + 1).append("\">");
            for (var cell : lines.get(r).split("\t")) {
                var col = cell.substring(0, cell.indexOf(':'));
                var value = cell.substring(cell.indexOf(':') + 1);
                sheet.append("<c r=\"")
                        .append(col)
                        .append(r + 1)
                        .append("\" t=\"inlineStr\"><is><t xml:space=\"preserve\">")
                        .append(value)
                        .append("</t></is></c>");
            }
            sheet.append("</row>");
        }
        sheet.append("</sheetData></worksheet>");
        var parts = new LinkedHashMap<String, String>();
        parts.put(
                "[Content_Types].xml",
                "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"/>");
        parts.put("xl/workbook.xml", """
                <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" \
                xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
                <sheets><sheet name="月額表" sheetId="1" r:id="rId1"/></sheets></workbook>""");
        parts.put("xl/_rels/workbook.xml.rels", """
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                <Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>""");
        parts.put("xl/worksheets/sheet1.xml", sheet.toString());
        return zip(parts);
    }

    private static byte[] zip(Map<String, String> parts) {
        var out = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(out)) {
            for (var e : parts.entrySet()) {
                zip.putNextEntry(new ZipEntry(e.getKey()));
                zip.write(e.getValue().getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        return out.toByteArray();
    }
}
