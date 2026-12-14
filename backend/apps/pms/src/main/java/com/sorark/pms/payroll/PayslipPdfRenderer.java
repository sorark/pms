package com.sorark.pms.payroll;

import static com.sorark.pms.pdf.PdfDocument.MM;

import com.sorark.pms.company.CompanyDtos.CompanyResponse;
import com.sorark.pms.pdf.PdfDocument;
import com.sorark.pms.pdf.PdfFonts;
import com.sorark.pms.pdf.PdfTable;
import com.sorark.pms.pdf.PdfTable.Cell;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * 給与明細書の PDF（A4 縦、日本語）。勤怠・支給（左）と控除（右）・差引支給額。確定前は透かし「未確定」。
 * 明細行の名称は計算時に保存した日本語名（手当は給与設定の名称）をそのまま使う
 */
@Component
class PayslipPdfRenderer {

    private static final float MARGIN = 18 * MM;
    private static final float BASE = PdfTable.BASE;

    /** 明細書の内容 */
    record Slip(
            YearMonth month,
            LocalDate payDate,
            String employeeCode,
            String employeeName,
            String deptName,
            Currency currency,
            int scheduledDays,
            BigDecimal absenceDays,
            BigDecimal workHours,
            BigDecimal overtimeHours,
            BigDecimal holidayHours,
            List<PayslipLine> earnings,
            List<PayslipLine> deductions,
            BigDecimal gross,
            BigDecimal taxable,
            BigDecimal totalDeductions,
            BigDecimal net,
            boolean confirmed) {}

    private final PdfFonts fonts;

    PayslipPdfRenderer(PdfFonts fonts) {
        this.fonts = fonts;
    }

    byte[] render(Slip slip, CompanyResponse company) {
        try (var pdf = new PdfDocument(fonts, MARGIN)) {
            new Page(pdf, slip, company).draw();
            return pdf.finish(slip.confirmed() ? null : "未確定");
        }
    }

    /** ファイル名：給与明細_2026-11_E0005_田中 健太.pdf */
    static String filename(Slip s) {
        var name = "給与明細_" + s.month() + "_" + s.employeeCode() + "_" + s.employeeName();
        return name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_") + ".pdf";
    }

    private static final class Page {

        private static final float GAP = 6 * MM;
        private static final float[] AMOUNT_COLS = {0.6f, 0.4f};

        private final PdfDocument pdf;
        private final PdfTable table;
        private final Slip s;
        private final CompanyResponse company;
        private final NumberFormat money;

        Page(PdfDocument pdf, Slip slip, CompanyResponse company) {
            this.pdf = pdf;
            this.table = new PdfTable(pdf);
            this.s = slip;
            this.company = company;
            this.money = PdfTable.moneyFormat(slip.currency());
        }

        void draw() {
            if (!s.confirmed()) table.banner("未確定（給与計算の確定前の内容です）");
            title();
            header();
            attendance();
            amounts();
            net();
        }

        private void title() {
            var size = 20f;
            pdf.textCenter("給 与 明 細 書", pdf.left() + pdf.width() / 2, pdf.y() - size, true, size);
            pdf.down(size + 6 * MM);
        }

        /** 対象月・支給日・社員（左）と会社名（右） */
        private void header() {
            var top = pdf.y();
            var leftWidth = pdf.width() * 0.58f;
            var y = top;
            var nameSize = 13f;
            for (var line : pdf.wrap(s.employeeName() + "　様", true, nameSize, leftWidth)) {
                y -= nameSize * 1.4f;
                pdf.text(line, pdf.left(), y, true, nameSize);
            }
            y -= 1.5f * MM;
            pdf.line(pdf.left(), y, pdf.left() + leftWidth, y, 0.6f);
            y -= 2 * MM;
            y = item(y, leftWidth, "対象月", s.month().getYear() + "年" + s.month().getMonthValue() + "月勤務分");
            y = item(y, leftWidth, "支給日", s.payDate().format(PdfTable.DATE));
            y = item(y, leftWidth, "社員コード", s.employeeCode());
            if (s.deptName() != null) y = item(y, leftWidth, "部署", s.deptName());

            var x = pdf.left() + leftWidth + 10 * MM;
            var w = pdf.right() - x;
            var ry = top;
            if (company != null && company.name() != null && !company.name().isBlank()) {
                ry = table.textLines(company.name(), x, ry, w, 11f, true);
                if (company.postalCode() != null) ry = table.textLines("〒" + company.postalCode(), x, ry, w, 9f, false);
                if (company.address() != null) ry = table.textLines(company.address(), x, ry, w, 9f, false);
            }
            pdf.down(top - Math.min(y, ry) + 6 * MM);
        }

        private float item(float y, float width, String label, String value) {
            var labelWidth = 24 * MM;
            pdf.text(label, pdf.left(), y - BASE * 1.3f, false, BASE);
            for (var line : pdf.wrap(value, false, BASE, width - labelWidth)) {
                y -= BASE * 1.5f;
                pdf.text(line, pdf.left() + labelWidth, y + BASE * 0.2f, false, BASE);
            }
            return y - 1 * MM;
        }

        /** 勤怠：所定日数・欠勤・作業時間・残業・休日出勤 */
        private void attendance() {
            section("勤怠");
            var cols = new float[] {0.2f, 0.2f, 0.2f, 0.2f, 0.2f};
            table.headerRow(new String[] {"所定日数", "欠勤日数", "作業時間", "残業時間", "休日出勤"}, cols);
            table.row(
                    new Cell[] {
                        Cell.right(s.scheduledDays() + " 日"),
                        Cell.right(plain(s.absenceDays()) + " 日"),
                        Cell.right(plain(s.workHours()) + " h"),
                        Cell.right(plain(s.overtimeHours()) + " h"),
                        Cell.right(plain(s.holidayHours()) + " h")
                    },
                    cols);
            pdf.down(GAP);
        }

        /** 支給（左）と控除（右）を並べる。行数の少ない方は空行で揃える */
        private void amounts() {
            var half = (pdf.width() - GAP) / 2;
            var leftX = pdf.left();
            var rightX = pdf.left() + half + GAP;
            var top = pdf.y();
            pdf.text("支給", leftX, top - BASE, true, BASE + 1);
            pdf.text("控除", rightX, top - BASE, true, BASE + 1);
            pdf.down(BASE + 3 * MM);
            pair(
                    () -> table.headerRow(new String[] {"項目", "金額"}, AMOUNT_COLS, leftX, half),
                    () -> table.headerRow(new String[] {"項目", "金額"}, AMOUNT_COLS, rightX, half));
            var rows = Math.max(s.earnings().size(), s.deductions().size());
            for (int n = 0; n < rows; n++) {
                var earning = n < s.earnings().size() ? s.earnings().get(n) : null;
                var deduction = n < s.deductions().size() ? s.deductions().get(n) : null;
                pair(
                        () -> table.row(line(earning, true), AMOUNT_COLS, leftX, half),
                        () -> table.row(line(deduction, false), AMOUNT_COLS, rightX, half));
            }
            pair(
                    () -> table.row(
                            new Cell[] {Cell.head("総支給額"), Cell.rightBold(money.format(s.gross()))},
                            AMOUNT_COLS,
                            leftX,
                            half),
                    () -> table.row(
                            new Cell[] {Cell.head("控除合計"), Cell.rightBold(money.format(s.totalDeductions()))},
                            AMOUNT_COLS,
                            rightX,
                            half));
            var note = new ArrayList<String>();
            note.add("課税対象額 " + money.format(s.taxable()));
            if (s.earnings().stream().anyMatch(l -> !l.taxable())) note.add("（非課税）は所得税の対象外");
            pdf.text(String.join("　", note), leftX, pdf.y() - BASE * 1.4f, false, PdfTable.SMALL);
            pdf.down(BASE * 1.4f + GAP);
        }

        private Cell[] line(PayslipLine l, boolean earning) {
            if (l == null) return new Cell[] {Cell.left("", null), Cell.right("")};
            var name = earning && !l.taxable() ? l.name() + "（非課税）" : l.name();
            return new Cell[] {Cell.left(name, null), Cell.right(money.format(l.amount()))};
        }

        /** 左右の行を同じ高さから描き、低い方の下端まで進める */
        private void pair(Runnable left, Runnable right) {
            pdf.ensure(PdfTable.rowHeight(2));
            var top = pdf.y();
            left.run();
            var leftBottom = pdf.y();
            pdf.moveTo(top);
            right.run();
            pdf.moveTo(Math.min(leftBottom, pdf.y()));
        }

        /** 差引支給額 */
        private void net() {
            var h = 14 * MM;
            var w = pdf.width() * 0.5f;
            var x = pdf.right() - w;
            pdf.ensure(h);
            var top = pdf.y();
            pdf.fill(x, top - h, w, h, 0.95f);
            pdf.box(x, top - h, w, h, 0.8f);
            var size = 14f;
            var baseline = top - h / 2 - size * 0.35f;
            pdf.text("差引支給額", x + 4 * MM, baseline, true, size);
            pdf.textRight(money.format(s.net()), x + w - 4 * MM, baseline, true, size);
            pdf.down(h);
        }

        private void section(String title) {
            pdf.text(title, pdf.left(), pdf.y() - BASE, true, BASE + 1);
            pdf.down(BASE + 3 * MM);
        }

        private static String plain(BigDecimal v) {
            return v == null ? "0" : v.stripTrailingZeros().toPlainString();
        }
    }
}
