package com.sorark.pms.payroll;

import com.sorark.pms.salary.TaxColumn;
import com.sorark.raku.core.csv.CsvReader;
import com.sorark.raku.core.error.ApiException;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 源泉徴収税額表（月額表）。国税庁の月額表の Excel（{@link WithholdingTaxXlsx}）または CSV を年ごとに取り込む（取り込み直すと前の行は論理削除）。
 *
 * <p>CSV の列：以上, 未満（最後の行は空）, 甲 0 人〜7 人, 乙, 甲の加算率 %, 乙の加算率 %（加算率は省略可）。 税額 = 列の金額 +（社会保険料等控除後の金額 − 以上）×
 * 加算率（合計の円未満切り捨て）。甲欄で扶養親族等が 7 人を超えるときは 1 人ごとに 1,610 円を引く。
 */
@Component
public class WithholdingTaxTable {

    /** 扶養親族等が 7 人を超えるとき 1 人ごとに引く額 */
    static final BigDecimal PER_EXTRA_DEPENDENT = BigDecimal.valueOf(1610);

    public static final int MAX_BYTES = 1024 * 1024;

    private final JdbcClient jdbc;

    public WithholdingTaxTable(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 取り込み済みの年 */
    public record TableInfo(int year, int rowCount, String note, Instant importedAt) {}

    public record Row(
            BigDecimal lower,
            BigDecimal upper,
            List<BigDecimal> ko,
            BigDecimal otsu,
            BigDecimal koRate,
            BigDecimal otsuRate) {}

    public List<TableInfo> list() {
        return jdbc.sql("select year, row_count, note, imported_at from withholding_tax_table order by year desc")
                .query((rs, i) -> new TableInfo(
                        rs.getInt("year"),
                        rs.getInt("row_count"),
                        rs.getString("note"),
                        rs.getTimestamp("imported_at").toInstant()))
                .list();
    }

    public boolean exists(int year) {
        return jdbc.sql("select count(*) from withholding_tax_table where year = :y")
                        .param("y", year)
                        .query(Integer.class)
                        .single()
                > 0;
    }

    /**
     * 源泉所得税（円未満切り捨て）。その年の税額表がなければ空
     *
     * @param amount 社会保険料等控除後の給与等の金額
     */
    public Optional<BigDecimal> tax(int year, BigDecimal amount, TaxColumn column, int dependents) {
        if (amount.signum() <= 0) return exists(year) ? Optional.of(BigDecimal.ZERO) : Optional.empty();
        var row = jdbc.sql("""
                        select lower, upper, ko0, ko1, ko2, ko3, ko4, ko5, ko6, ko7, otsu, ko_rate, otsu_rate
                        from withholding_tax_row
                        where deleted_at is null and year = :y and lower <= :a and (upper is null or :a < upper)
                        order by lower desc limit 1
                        """)
                .param("y", year)
                .param("a", amount)
                .query((rs, i) -> new Row(
                        rs.getBigDecimal("lower"),
                        rs.getBigDecimal("upper"),
                        List.of(
                                rs.getBigDecimal("ko0"),
                                rs.getBigDecimal("ko1"),
                                rs.getBigDecimal("ko2"),
                                rs.getBigDecimal("ko3"),
                                rs.getBigDecimal("ko4"),
                                rs.getBigDecimal("ko5"),
                                rs.getBigDecimal("ko6"),
                                rs.getBigDecimal("ko7")),
                        rs.getBigDecimal("otsu"),
                        rs.getBigDecimal("ko_rate"),
                        rs.getBigDecimal("otsu_rate")))
                .optional();
        if (row.isEmpty()) return exists(year) ? Optional.of(BigDecimal.ZERO) : Optional.empty();
        return Optional.of(compute(row.get(), amount, column, dependents));
    }

    static BigDecimal compute(Row r, BigDecimal amount, TaxColumn column, int dependents) {
        var over = amount.subtract(r.lower());
        // 加算した後の合計を円未満切り捨て（高額の乙は列の金額に端数があることがある）
        if (column == TaxColumn.OTSU)
            return r.otsu().add(percent(over, r.otsuRate())).setScale(0, RoundingMode.DOWN);
        var tax = r.ko().get(Math.min(dependents, 7)).add(percent(over, r.koRate()));
        if (dependents > 7) tax = tax.subtract(PER_EXTRA_DEPENDENT.multiply(BigDecimal.valueOf(dependents - 7)));
        return tax.max(BigDecimal.ZERO).setScale(0, RoundingMode.DOWN);
    }

    private static BigDecimal percent(BigDecimal amount, BigDecimal rate) {
        return amount.multiply(rate).movePointLeft(2);
    }

    /** 月額表の Excel（.xlsx）または CSV を取り込んでその年の税額表を置き換える。戻り値は行数 */
    @Transactional
    public int importFile(int year, byte[] bytes, String note, UUID userId) {
        if (isLegacyExcel(bytes))
            throw ApiException.badRequest("error.taxTableXls").withField("file");
        var rows = WithholdingTaxXlsx.isXlsx(bytes) ? WithholdingTaxXlsx.parse(bytes, year) : parse(bytes);
        return replace(year, rows, note, userId);
    }

    @Transactional
    public int replace(int year, List<Row> rows, String note, UUID userId) {
        jdbc.sql("update withholding_tax_row set deleted_at = now() where year = :y and deleted_at is null")
                .param("y", year)
                .update();
        for (var r : rows)
            jdbc.sql("""
                            insert into withholding_tax_row
                              (year, lower, upper, ko0, ko1, ko2, ko3, ko4, ko5, ko6, ko7, otsu, ko_rate, otsu_rate)
                            values (:y, :lower, :upper, :k0, :k1, :k2, :k3, :k4, :k5, :k6, :k7, :otsu, :kr, :or)
                            """)
                    .param("y", year)
                    .param("lower", r.lower())
                    .param("upper", r.upper())
                    .param("k0", r.ko().get(0))
                    .param("k1", r.ko().get(1))
                    .param("k2", r.ko().get(2))
                    .param("k3", r.ko().get(3))
                    .param("k4", r.ko().get(4))
                    .param("k5", r.ko().get(5))
                    .param("k6", r.ko().get(6))
                    .param("k7", r.ko().get(7))
                    .param("otsu", r.otsu())
                    .param("kr", r.koRate())
                    .param("or", r.otsuRate())
                    .update();
        jdbc.sql("""
                        insert into withholding_tax_table (year, row_count, note, imported_at, imported_by)
                        values (:y, :n, :note, now(), :u)
                        on conflict (year) do update
                          set row_count = :n, note = :note, imported_at = now(), imported_by = :u
                        """)
                .param("y", year)
                .param("n", rows.size())
                .param("note", note)
                .param("u", userId)
                .update();
        return rows.size();
    }

    /** CSV を解析する。数値でない行（見出し）は読み飛ばす。誤りは行番号付きの 400 */
    static List<Row> parse(byte[] bytes) {
        var rows = new ArrayList<Row>();
        try (var reader = new CsvReader(new ByteArrayInputStream(decode(bytes).getBytes(StandardCharsets.UTF_8)))) {
            List<String> cells;
            while ((cells = reader.next()) != null) {
                if (cells.isEmpty() || cells.getFirst().isBlank() || !isNumber(cells.getFirst())) continue;
                var line = reader.lineNumber();
                if (cells.size() < 11) throw invalid(line);
                try {
                    var lower = number(cells.get(0));
                    var upper = cells.get(1).isBlank() ? null : number(cells.get(1));
                    if (upper != null && upper.compareTo(lower) <= 0) throw invalid(line);
                    var ko = new ArrayList<BigDecimal>();
                    for (int i = 2; i <= 9; i++) ko.add(number(cells.get(i)));
                    var otsu = number(cells.get(10));
                    var koRate =
                            cells.size() > 11 && !cells.get(11).isBlank() ? number(cells.get(11)) : BigDecimal.ZERO;
                    var otsuRate =
                            cells.size() > 12 && !cells.get(12).isBlank() ? number(cells.get(12)) : BigDecimal.ZERO;
                    rows.add(new Row(lower, upper, ko, otsu, koRate, otsuRate));
                } catch (NumberFormatException e) {
                    throw invalid(line);
                }
            }
        }
        if (rows.isEmpty()) throw ApiException.badRequest("error.taxTableEmpty").withField("file");
        return rows;
    }

    private static ApiException invalid(int line) {
        return new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "error.taxTableInvalid", line)
                .withField("file");
    }

    private static boolean isNumber(String s) {
        try {
            number(s);
            return true;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private static BigDecimal number(String s) {
        return new BigDecimal(s.strip().replace(",", "").replace("円", ""));
    }

    /** 旧形式の Excel（.xls、OLE2 複合ファイル）。読めないので .xlsx に保存し直してもらう */
    static boolean isLegacyExcel(byte[] b) {
        return b.length >= 4 && (b[0] & 0xff) == 0xD0 && (b[1] & 0xff) == 0xCF && b[2] == 0x11 && (b[3] & 0xff) == 0xE0;
    }

    /** UTF-8（BOM 可）として読めなければ Shift_JIS */
    static String decode(byte[] bytes) {
        try {
            var text = StandardCharsets.UTF_8
                    .newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes))
                    .toString();
            return text.startsWith("﻿") ? text.substring(1) : text;
        } catch (CharacterCodingException e) {
            return new String(bytes, Charset.forName("Shift_JIS"));
        }
    }
}
