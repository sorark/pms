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
    private static final Map<WorkCategory, String> CATEGORIES = Map.of(
            WorkCategory.ORDER, "受注作業",
            WorkCategory.STANDBY, "待機",
            WorkCategory.TRAINING, "研修",
            WorkCategory.INTERNAL, "社内開発",
            WorkCategory.OTHER, "その他",
            WorkCategory.PAID_LEAVE, "年休",
            WorkCategory.HALF_PAID_LEAVE, "半休",
            WorkCategory.SPECIAL_LEAVE, "特別休暇",
            WorkCategory.ABSENCE, "欠勤");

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
            List<ReportEntry> entries,
            BigDecimal totalHours,
            boolean approved,
            String approvedByName,
            LocalDate approvedOn) {}

    /** 明細 1 行（作業表の明細に受注番号・品目を付けたもの） */
    record ReportEntry(
            LocalDate date,
            WorkCategory category,
            String orderNumber,
            String item,
            LocalTime startTime,
            LocalTime endTime,
            int breakMinutes,
            BigDecimal hours,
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

        private static final float[] COLS = {0.15f, 0.09f, 0.09f, 0.08f, 0.08f, 0.51f};

        private final PdfDocument pdf;
        private final PdfTable table;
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
            total();
            signatures();
        }

        private void title() {
            var size = 20f;
            pdf.textCenter("作 業 報 告 書", pdf.left() + pdf.width() / 2, pdf.y() - size, true, size);
            pdf.down(size + 10 * MM);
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
            var head = new String[] {"日付", "開始", "終了", "休憩", "時間", "作業内容"};
            Runnable header = () -> table.headerRow(head, COLS);
            pdf.ensure(PdfTable.rowHeight(1) * 2);
            header.run();
            pdf.onNewPage(header);
            for (var e : r.entries())
                table.row(
                        new Cell[] {
                            Cell.left(
                                    DAY.format(e.date()) + "("
                                            + WEEKDAYS[e.date().getDayOfWeek().getValue() - 1] + ")",
                                    null),
                            Cell.right(time(e.startTime())),
                            Cell.right(time(e.endTime())),
                            Cell.right(e.breakMinutes() == 0 ? "-" : e.breakMinutes() + "分"),
                            Cell.right(plain(e.hours())),
                            Cell.left(content(e), null)
                        },
                        COLS);
            if (r.entries().isEmpty()) table.row(new Cell[] {Cell.left("作業時間の入力はありません", null)}, new float[] {1f});
            pdf.onNewPage(null);
            pdf.down(4 * MM);
        }

        /** 作業内容：社内用は区分（受注作業は受注番号・品目）と備考、顧客宛ては備考だけ */
        private String content(ReportEntry e) {
            if (r.target() != null) return e.note() == null ? "" : e.note();
            var what = e.category() == WorkCategory.ORDER && e.orderNumber() != null
                    ? e.orderNumber() + " " + (e.item() == null ? "" : e.item())
                    : CATEGORIES.get(e.category());
            return e.note() == null ? what : what + "　" + e.note();
        }

        private void total() {
            var x = pdf.left() + pdf.width() * 0.5f;
            var w = pdf.right() - x;
            var days = r.entries().stream().map(ReportEntry::date).distinct().count();
            pdf.ensure(PdfTable.rowHeight(1) * 2);
            table.row(new Cell[] {Cell.head("作業日数"), Cell.right(days + " 日")}, new float[] {0.45f, 0.55f}, x, w);
            table.row(
                    new Cell[] {Cell.head("合計時間"), Cell.rightBold(plain(r.totalHours()) + " 時間")},
                    new float[] {0.45f, 0.55f},
                    x,
                    w);
            pdf.down(6 * MM);
        }

        /** 確認欄：顧客宛ては「お客様確認」と「承認」、社内用は「承認」だけ */
        private void signatures() {
            var size = 22 * MM;
            var labels = r.target() == null ? List.of("承認") : List.of("お客様確認", "承認");
            pdf.ensure(size + BASE * 2);
            var top = pdf.y();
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
            pdf.down(size + 4 * MM);
        }

        private static String time(LocalTime t) {
            return t == null ? "-" : t.toString().substring(0, 5);
        }

        private static String plain(BigDecimal v) {
            return v == null ? "" : v.stripTrailingZeros().toPlainString();
        }
    }
}
