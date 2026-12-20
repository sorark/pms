package com.sorark.pms.worktime;

import static com.sorark.pms.pdf.PdfDocument.MM;

import com.sorark.pms.company.CompanyDtos.CompanyResponse;
import com.sorark.pms.pdf.PdfDocument;
import com.sorark.pms.pdf.PdfFonts;
import com.sorark.pms.pdf.PdfTable;
import com.sorark.pms.pdf.PdfTable.Cell;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * 作業報告書の PDF（A4 縦、日本語）。顧客に提出するため、画面の言語によらず日本語。
 * 受注明細を指定したときは顧客宛て（その明細の作業だけ）、指定しないときは社内用（その月の全作業）。
 * 承認前の作業表は透かし「未承認」を入れる。
 */
@Component
class WorkReportPdfRenderer {

    private static final float MARGIN = 15 * MM;
    private static final float BASE = PdfTable.BASE;
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("M/d");
    private static final String[] WEEKDAYS = {"月", "火", "水", "木", "金", "土", "日"};
    private static final Map<WorkCategory, String> CATEGORIES = Map.ofEntries(
            Map.entry(WorkCategory.ORDER, "受注作業"),
            Map.entry(WorkCategory.PROJECT, "プロジェクト作業"),
            Map.entry(WorkCategory.STANDBY, "待機"),
            Map.entry(WorkCategory.TRAINING, "研修"),
            Map.entry(WorkCategory.INTERNAL, "社内開発"),
            Map.entry(WorkCategory.PROPOSAL, "提案"),
            Map.entry(WorkCategory.OTHER, "その他"),
            Map.entry(WorkCategory.PAID_LEAVE, "年休"),
            Map.entry(WorkCategory.HALF_PAID_LEAVE, "半休"),
            Map.entry(WorkCategory.SPECIAL_LEAVE, "特別休暇"),
            Map.entry(WorkCategory.ABSENCE, "欠勤"));

    /** 顧客宛ての作業報告書の対象（受注明細）。社内用は null */
    record Target(
            String partnerName,
            String orderNumber,
            String orderTitle,
            String item,
            BigDecimal lowerHours,
            BigDecimal upperHours) {}

    /** 作業報告書の内容 */
    record Report(
            YearMonth month,
            String employeeName,
            Target target,
            List<ReportDay> days,
            BigDecimal totalHours,
            BigDecimal overtimeHours,
            BigDecimal holidayHours,
            boolean approved,
            String approvedByName,
            LocalDate approvedOn) {}

    /**
     * 1 日分（画面と同じく 1 日 1 行）：休暇（なければ null）と作業（通常 0〜1 件。以前のデータは複数のことがある）。
     * holidayName は会社カレンダーの休日名（土日だけの日は null）
     */
    record ReportDay(
            LocalDate date, String holidayName, WorkCategory leave, String leaveNote, List<ReportEntry> works) {}

    /** 作業 1 件（作業表の明細に受注番号・品目を付けたもの） */
    record ReportEntry(
            WorkCategory category,
            String orderNumber,
            String item,
            LocalTime startTime,
            LocalTime endTime,
            int breakMinutes,
            BigDecimal hours,
            BigDecimal overtimeHours,
            BigDecimal holidayHours,
            String note) {}

    private final PdfFonts fonts;

    WorkReportPdfRenderer(PdfFonts fonts) {
        this.fonts = fonts;
    }

    byte[] render(Report report, CompanyResponse company) {
        try (var pdf = new PdfDocument(fonts, MARGIN)) {
            new Page(pdf, report, company).draw();
            return pdf.finish(report.approved() ? null : "未承認");
        }
    }

    /** ファイル名：作業報告書_2026-11_田中 健太_J2026-0001.pdf（社内用は受注番号なし） */
    static String filename(Report r) {
        var name = "作業報告書_" + r.month() + "_" + r.employeeName()
                + (r.target() == null ? "" : "_" + r.target().orderNumber());
        return name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_") + ".pdf";
    }

    private static final class Page {

        /** 確認欄（1 枠）の大きさと、明細と合計の間隔 */
        private static final float SIGNATURE = 22 * MM;

        private static final float GAP = 4 * MM;

        private static final float[] COLS = {0.12f, 0.08f, 0.07f, 0.07f, 0.07f, 0.07f, 0.07f, 0.08f, 0.37f};

        private final PdfDocument pdf;
        private final PdfTable table;
        /** 明細と合計は行を詰めて、1 ヶ月を 1 ページに収める（行の高さは残りの高さと行数から entries() で決める） */
        private PdfTable rows;

        private final Report r;
        private final CompanyResponse company;

        Page(PdfDocument pdf, Report report, CompanyResponse company) {
            this.pdf = pdf;
            this.table = new PdfTable(pdf);
            this.r = report;
            this.company = company;
        }

        void draw() {
            if (!r.approved()) table.banner("未承認（作業表の承認前の内容です）");
            title();
            header();
            entries();
            totalAndSignatures();
        }

        private void title() {
            var size = 20f;
            pdf.textCenter("作 業 報 告 書", pdf.left() + pdf.width() / 2, pdf.y() - size, true, size);
            pdf.down(size + 6 * MM);
        }

        /** 宛名・対象（左）と提出元（右） */
        private void header() {
            var top = pdf.y();
            var leftWidth = pdf.width() * 0.58f;
            var y = top;
            if (r.target() != null) {
                var nameSize = 13f;
                for (var line : pdf.wrap(r.target().partnerName() + "　御中", true, nameSize, leftWidth)) {
                    y -= nameSize * 1.4f;
                    pdf.text(line, pdf.left(), y, true, nameSize);
                }
                y -= 1.5f * MM;
                pdf.line(pdf.left(), y, pdf.left() + leftWidth, y, 0.6f);
                y -= 2 * MM;
            }
            y = item(y, leftWidth, "対象月", r.month().getYear() + "年" + r.month().getMonthValue() + "月");
            if (r.target() != null) {
                y = item(
                        y,
                        leftWidth,
                        "件名",
                        r.target().orderTitle() + "（" + r.target().orderNumber() + "）");
                y = item(y, leftWidth, "作業内容", r.target().item());
                if (r.target().lowerHours() != null && r.target().upperHours() != null)
                    y = item(
                            y,
                            leftWidth,
                            "精算幅",
                            plain(r.target().lowerHours()) + "〜"
                                    + plain(r.target().upperHours()) + " 時間");
            }
            y = item(y, leftWidth, "作業者", r.employeeName());

            var x = pdf.left() + leftWidth + 10 * MM;
            var w = pdf.right() - x;
            var ry = top;
            if (company != null && company.name() != null && !company.name().isBlank()) {
                ry = table.textLines(company.name(), x, ry, w, 11f, true);
                if (company.postalCode() != null) ry = table.textLines("〒" + company.postalCode(), x, ry, w, 9f, false);
                if (company.address() != null) ry = table.textLines(company.address(), x, ry, w, 9f, false);
                if (company.phone() != null) ry = table.textLines("TEL " + company.phone(), x, ry, w, 9f, false);
            }
            pdf.down(top - Math.min(y, ry) + 6 * MM);
        }

        private float item(float y, float width, String label, String value) {
            var labelWidth = 22 * MM;
            var lines = pdf.wrap(value, false, BASE, width - labelWidth);
            pdf.text(label, pdf.left(), y - BASE * 1.3f, false, BASE);
            for (var line : lines) {
                y -= BASE * 1.5f;
                pdf.text(line, pdf.left() + labelWidth, y + BASE * 0.2f, false, BASE);
            }
            return y - 1 * MM;
        }

        private void entries() {
            // 残業はその行のシフト（案件ごとの標準作業時間）の外、休日出勤は休日の作業（后台で計算した値）
            var head = new String[] {"日付", "休暇", "開始", "終了", "休憩", "時間", "残業", "休日出勤", "作業内容"};
            rows = PdfTable.fitting(pdf, fittingLineHeight());
            Runnable header = () -> rows.headerRow(head, COLS);
            pdf.ensure(rows.lineHeight() * 2);
            header.run();
            pdf.onNewPage(header);
            var contentWidth = pdf.width() * COLS[COLS.length - 1];
            for (var d : r.days()) {
                var date = DAY.format(d.date()) + "("
                        + WEEKDAYS[d.date().getDayOfWeek().getValue() - 1] + ")";
                var leave = d.leave() == null ? "" : CATEGORIES.get(d.leave());
                if (d.works().isEmpty()) {
                    // 作業のない日：休暇の備考、休日名
                    var note = d.leaveNote() != null && r.target() == null
                            ? d.leaveNote()
                            : d.holidayName() == null ? "" : d.holidayName();
                    rows.row(
                            new Cell[] {
                                Cell.left(date, null),
                                Cell.left(leave, null),
                                Cell.right(""),
                                Cell.right(""),
                                Cell.right(""),
                                Cell.right(""),
                                Cell.right(""),
                                Cell.right(""),
                                Cell.left(rows.oneLine(note, contentWidth), null)
                            },
                            COLS);
                    continue;
                }
                var first = true;
                for (var e : d.works()) {
                    rows.row(
                            new Cell[] {
                                Cell.left(first ? date : "", null),
                                Cell.left(first ? leave : "", null),
                                Cell.right(time(e.startTime())),
                                Cell.right(time(e.endTime())),
                                Cell.right(e.breakMinutes() == 0 ? "-" : e.breakMinutes() + "分"),
                                Cell.right(plain(e.hours())),
                                Cell.right(nonZero(e.overtimeHours())),
                                Cell.right(nonZero(e.holidayHours())),
                                Cell.left(rows.oneLine(content(e), contentWidth), null)
                            },
                            COLS);
                    first = false;
                }
            }
            pdf.onNewPage(null);
            pdf.down(GAP);
        }

        /**
         * 明細の 1 行の高さ：見出し + 毎日の行 + 合計・確認欄が残りの高さに収まるように（作業内容は 1 行に省略するので行は折り返さない）。
         * 合計と確認欄は並べるので、高い方（合計の行数 × 行の高さ、確認欄 SIGNATURE）
         */
        private float fittingLineHeight() {
            var lines = 1
                    + r.days().stream()
                            .mapToInt(d -> Math.max(1, d.works().size()))
                            .sum();
            var available = pdf.remaining() - GAP - 1f;
            var totals = totalRows();
            return Math.min((available - SIGNATURE) / lines, available / (lines + totals));
        }

        /** 合計の行数 */
        private int totalRows() {
            return 3 + (leaveDays().signum() > 0 ? 1 : 0) + (r.holidayHours().signum() > 0 ? 1 : 0);
        }

        /** 休暇の日数（半休 0.5） */
        private BigDecimal leaveDays() {
            return r.days().stream()
                    .filter(d -> d.leave() != null)
                    .map(d -> d.leave() == WorkCategory.HALF_PAID_LEAVE ? new BigDecimal("0.5") : BigDecimal.ONE)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
        }

        /** 作業内容：社内用は区分（受注作業は受注番号・品目）と備考、顧客宛ては備考だけ */
        private String content(ReportEntry e) {
            if (r.target() != null) return e.note() == null ? "" : e.note();
            var what = e.category() == WorkCategory.ORDER && e.orderNumber() != null
                    ? e.orderNumber() + " " + (e.item() == null ? "" : e.item())
                    : CATEGORIES.get(e.category());
            return e.note() == null ? what : what + "　" + e.note();
        }

        /** 合計（左）と確認欄（右）を同じ高さに並べる（1 ヶ月を 1 ページに収めるため） */
        private void totalAndSignatures() {
            var top = pdf.y();
            signatures(top, SIGNATURE);
            total();
            pdf.moveTo(Math.min(pdf.y(), top - SIGNATURE));
        }

        private void total() {
            var x = pdf.left();
            var w = pdf.width() * 0.4f;
            var days = r.days().stream().filter(d -> !d.works().isEmpty()).count();
            var leaveDays = leaveDays();
            var cols = new float[] {0.45f, 0.55f};
            rows.row(new Cell[] {Cell.head("作業日数"), Cell.right(days + " 日")}, cols, x, w);
            if (leaveDays.signum() > 0)
                rows.row(new Cell[] {Cell.head("休暇"), Cell.right(plain(leaveDays) + " 日")}, cols, x, w);
            rows.row(new Cell[] {Cell.head("合計時間"), Cell.rightBold(plain(r.totalHours()) + " 時間")}, cols, x, w);
            rows.row(new Cell[] {Cell.head("うち残業"), Cell.right(plain(r.overtimeHours()) + " 時間")}, cols, x, w);
            if (r.holidayHours().signum() > 0)
                rows.row(new Cell[] {Cell.head("うち休日出勤"), Cell.right(plain(r.holidayHours()) + " 時間")}, cols, x, w);
        }

        /** 確認欄（右寄せ、top から下に描くだけで位置は進めない）：顧客宛ては「お客様確認」と「承認」、社内用は「承認」だけ */
        private void signatures(float top, float size) {
            var labels = r.target() == null ? List.of("承認") : List.of("お客様確認", "承認");
            var x = pdf.right() - labels.size() * size;
            for (var label : labels) {
                pdf.box(x, top - size, size, size, 0.6f);
                pdf.line(x, top - BASE * 1.6f, x + size, top - BASE * 1.6f, 0.4f);
                pdf.textCenter(label, x + size / 2, top - BASE * 1.2f, false, PdfTable.SMALL);
                if (label.equals("承認") && r.approved() && r.approvedByName() != null) {
                    pdf.textCenter(
                            r.approvedByName(), x + size / 2, top - size / 2 - BASE * 0.3f, false, PdfTable.SMALL);
                    if (r.approvedOn() != null)
                        pdf.textCenter(
                                PdfTable.DATE.format(r.approvedOn()),
                                x + size / 2,
                                top - size + BASE * 0.6f,
                                false,
                                6.5f);
                }
                x += size;
            }
        }

        private static String time(LocalTime t) {
            return t == null ? "-" : t.toString().substring(0, 5);
        }

        /** 0 は空欄 */
        private static String nonZero(BigDecimal v) {
            return v == null || v.signum() == 0 ? "" : plain(v);
        }

        private static String plain(BigDecimal v) {
            return v == null ? "" : v.stripTrailingZeros().toPlainString();
        }
    }
}
