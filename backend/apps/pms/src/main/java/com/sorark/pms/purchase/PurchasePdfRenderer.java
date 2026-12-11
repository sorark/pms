package com.sorark.pms.purchase;

import static com.sorark.pms.pdf.PdfDocument.MM;

import com.sorark.pms.company.CompanyDtos.CompanyResponse;
import com.sorark.pms.order.ContractType;
import com.sorark.pms.order.OrderUnit;
import com.sorark.pms.order.Settlement;
import com.sorark.pms.pdf.PdfDocument;
import com.sorark.pms.pdf.PdfFonts;
import com.sorark.pms.pdf.PdfTable;
import com.sorark.pms.pdf.PdfTable.Cell;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseLineResponse;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseResponse;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * 注文書の PDF（A4 縦、日本語）。協力会社に出すため、画面の言語によらず日本語。
 * 下請法の書面（3 条書面）の主な記載事項：発注者・受注者、発注日、給付の内容（明細）、期間、代金（税抜）、支払期日（支払条件）。
 */
@Component
class PurchasePdfRenderer {

    private static final float MARGIN = 15 * MM;
    private static final float BASE = PdfTable.BASE;

    private static final Map<OrderUnit, String> UNITS =
            Map.of(OrderUnit.MONTH, "人月", OrderUnit.HOUR, "時間", OrderUnit.LOT, "式");
    private static final Map<ContractType, String> CONTRACT_TYPES = Map.of(
            ContractType.QUASI_MANDATE, "準委任",
            ContractType.CONTRACT_WORK, "請負",
            ContractType.DISPATCH, "派遣",
            ContractType.OTHER, "その他");

    /** 宛名（発注先と先方担当者）。承認時の内容が PDF に残る */
    record Addressee(String name, String postalCode, String address, String contact) {}

    private final PdfFonts fonts;

    PurchasePdfRenderer(PdfFonts fonts) {
        this.fonts = fonts;
    }

    /**
     * @param company 発注者（自社情報）
     * @param draft 下書きのプレビュー（透かし「下書き」を入れる）
     */
    byte[] render(PurchaseResponse order, Addressee to, CompanyResponse company, boolean draft) {
        try (var pdf = new PdfDocument(fonts, MARGIN)) {
            new Page(pdf, order, to, company).draw(draft);
            return pdf.finish(draft ? "下書き" : null);
        }
    }

    /** PDF のファイル名：注文書_H2026-0001_株式会社〇〇.pdf（下書きは「下書き_番号」） */
    static String filename(PurchaseResponse p) {
        var name = p.status() == PurchaseStatus.DRAFT ? "下書き_" + p.number() : p.number();
        var partner = p.partner() == null ? "" : "_" + p.partner().name();
        return ("注文書_" + name + partner).replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_") + ".pdf";
    }

    /** 支払条件の表記：毎月末日締め 翌月末日払い。未設定は null */
    static String paymentTerms(Integer closingDay, Integer paymentMonth, Integer paymentDay) {
        if (closingDay == null || paymentMonth == null || paymentDay == null) return null;
        var month = switch (paymentMonth) {
            case 0 -> "当月";
            case 1 -> "翌月";
            case 2 -> "翌々月";
            default -> paymentMonth + "か月後の";
        };
        return "毎月" + day(closingDay) + "締め " + month + day(paymentDay) + "払い";
    }

    private static String day(int d) {
        return d >= 31 ? "末日" : d + "日";
    }

    /** 1 枚の注文書を描く */
    private static final class Page {

        private final PdfDocument pdf;
        private final PdfTable table;
        private final PurchaseResponse p;
        private final Addressee to;
        private final CompanyResponse company;
        private final NumberFormat money;

        Page(PdfDocument pdf, PurchaseResponse order, Addressee to, CompanyResponse company) {
            this.pdf = pdf;
            this.table = new PdfTable(pdf);
            this.p = order;
            this.to = to;
            this.company = company;
            this.money = PdfTable.moneyFormat(order.currency());
        }

        void draw(boolean draft) {
            if (draft) table.banner("下書き（未承認）");
            title();
            header();
            summary();
            lines();
            total();
            conditions();
            table.paragraph("備考", p.note());
        }

        private void title() {
            var size = 20f;
            pdf.textCenter("注　文　書", pdf.left() + pdf.width() / 2, pdf.y() - size, true, size);
            pdf.down(size + 10 * MM);
        }

        /** 宛名（左）と発注番号・発注日（右） */
        private void header() {
            var top = pdf.y();
            var leftWidth = pdf.width() * 0.58f;
            var y = top;
            var nameSize = 13f;
            for (var line : pdf.wrap(to.name() + "　御中", true, nameSize, leftWidth)) {
                y -= nameSize * 1.4f;
                pdf.text(line, pdf.left(), y, true, nameSize);
            }
            y -= 1.5f * MM;
            pdf.line(pdf.left(), y, pdf.left() + leftWidth, y, 0.6f);
            y -= 1 * MM;
            if (to.contact() != null) y = table.textLines(to.contact() + " 様", pdf.left(), y, leftWidth, BASE, false);
            if (to.postalCode() != null)
                y = table.textLines("〒" + to.postalCode(), pdf.left(), y - 1 * MM, leftWidth, BASE, false);
            if (to.address() != null) y = table.textLines(to.address(), pdf.left(), y, leftWidth, BASE, false);

            var labelX = pdf.right() - 60 * MM;
            var ry = top - BASE * 1.6f;
            pdf.text("発注番号", labelX, ry, false, BASE);
            pdf.textRight(p.number(), pdf.right(), ry, false, BASE);
            ry -= BASE * 1.6f;
            pdf.text("発注日", labelX, ry, false, BASE);
            pdf.textRight(date(p.orderDate()), pdf.right(), ry, false, BASE);
            pdf.down(top - Math.min(y, ry) + 8 * MM);
        }

        /** 件名・発注金額・期間（左）と発注者（右） */
        private void summary() {
            var top = pdf.y();
            var leftWidth = pdf.width() * 0.55f;
            var y = table.textLines(p.title(), pdf.left(), top, leftWidth, BASE, false);
            y = table.textLines("下記の通り発注いたします。", pdf.left(), y - 1 * MM, leftWidth, BASE, false);
            y -= 4 * MM;
            var totalSize = 16f;
            y -= totalSize;
            pdf.text("発注金額（税抜）", pdf.left(), y, false, BASE);
            pdf.textRight(amount(p.amount()), pdf.left() + leftWidth, y, true, totalSize);
            y -= 1.5f * MM;
            pdf.line(pdf.left(), y, pdf.left() + leftWidth, y, 1.2f);
            y = table.textLines(
                    "期間：" + date(p.startDate()) + " 〜 " + date(p.endDate()),
                    pdf.left(),
                    y - 1 * MM,
                    leftWidth,
                    BASE,
                    false);
            y = table.textLines(
                    "契約形態：" + CONTRACT_TYPES.getOrDefault(p.contractType(), ""), pdf.left(), y, leftWidth, BASE, false);

            var x = pdf.left() + leftWidth + 10 * MM;
            var w = pdf.right() - x;
            var ry = top;
            if (company != null && company.name() != null && !company.name().isBlank()) {
                ry = table.textLines(company.name(), x, ry, w, 11f, true);
                if (company.postalCode() != null) ry = table.textLines("〒" + company.postalCode(), x, ry, w, 9f, false);
                if (company.address() != null) ry = table.textLines(company.address(), x, ry, w, 9f, false);
                if (company.phone() != null) ry = table.textLines("TEL " + company.phone(), x, ry, w, 9f, false);
            }
            pdf.down(top - Math.min(y, ry) + 8 * MM);
        }

        private static final float[] LINE_COLS = {0.46f, 0.18f, 0.18f, 0.18f};

        private void lines() {
            var head = new String[] {"品目", "数量", "単価", "金額"};
            Runnable header = () -> table.headerRow(head, LINE_COLS);
            pdf.ensure(PdfTable.rowHeight(1) * 2);
            header.run();
            pdf.onNewPage(header);
            for (var l : p.lines())
                table.row(
                        new Cell[] {
                            Cell.left(l.item(), detail(l)),
                            Cell.right(plain(l.quantity()) + " " + UNITS.getOrDefault(l.unit(), "")),
                            Cell.right(amount(l.unitPrice())),
                            Cell.right(amount(l.amount()))
                        },
                        LINE_COLS);
            pdf.onNewPage(null);
            pdf.down(4 * MM);
        }

        /** 明細の補足：要員・明細期間・精算条件・備考 */
        private String detail(PurchaseLineResponse l) {
            var parts = new java.util.ArrayList<String>();
            if (l.employee() != null) parts.add("要員：" + l.employee().name());
            if (l.startDate() != null || l.endDate() != null)
                parts.add("期間：" + date(l.startDate() != null ? l.startDate() : p.startDate()) + "〜"
                        + date(l.endDate() != null ? l.endDate() : p.endDate()));
            if (l.settlement() == Settlement.RANGE)
                parts.add("精算 %s〜%sh（超過 %s/h・控除 %s/h）"
                        .formatted(
                                plain(l.lowerHours()),
                                plain(l.upperHours()),
                                amount(l.excessRate()),
                                amount(l.deductionRate())));
            if (l.note() != null) parts.add(l.note());
            return parts.isEmpty() ? null : String.join("　", parts);
        }

        private void total() {
            var x = pdf.left() + pdf.width() * 0.58f + 6 * MM;
            var w = pdf.right() - x;
            pdf.ensure(PdfTable.rowHeight(1) + BASE * 2);
            table.row(
                    new Cell[] {Cell.head("合計（税抜）"), Cell.rightBold(amount(p.amount()))},
                    new float[] {0.45f, 0.55f},
                    x,
                    w);
            pdf.textRight("消費税は別途申し受けます。", pdf.right(), pdf.y() - BASE * 1.4f, false, PdfTable.SMALL);
            pdf.down(BASE * 1.6f + 4 * MM);
        }

        /** 支払条件 */
        private void conditions() {
            var terms = paymentTerms(p.closingDay(), p.paymentMonth(), p.paymentDay());
            table.paragraph("支払条件", terms == null ? "別途協議" : terms);
            pdf.down(2 * MM);
        }

        private String amount(BigDecimal v) {
            return v == null ? "" : money.format(v);
        }

        private static String date(LocalDate d) {
            return d == null ? "-" : PdfTable.DATE.format(d);
        }

        private static String plain(BigDecimal v) {
            return v == null ? "" : v.stripTrailingZeros().toPlainString();
        }
    }
}
