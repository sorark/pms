package com.sorark.pms.invoice;

import static com.sorark.pms.pdf.PdfDocument.MM;

import com.sorark.pms.company.CompanyDtos.CompanyBankAccountDto;
import com.sorark.pms.company.CompanyDtos.CompanyResponse;
import com.sorark.pms.employee.BankAccountType;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceLineResponse;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceResponse;
import com.sorark.pms.invoice.InvoiceDtos.TaxSummary;
import com.sorark.pms.order.OrderUnit;
import com.sorark.pms.pdf.PdfDocument;
import com.sorark.pms.pdf.PdfFonts;
import com.sorark.raku.core.money.Money;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * 請求書の PDF（A4 縦、日本語）。日本の取引先に出すため、画面の言語によらず日本語。
 * インボイス制度の記載事項：発行者名と登録番号、取引年月日（対象月・請求日）、取引内容、税率ごとの対象金額と消費税額、宛名。
 */
@Component
class InvoicePdfRenderer {

    private static final float MARGIN = 15 * MM;
    private static final float BASE = 10f;
    private static final float SMALL = 8f;
    private static final float PAD = 1.6f * MM;
    private static final float HEAD_GRAY = 0.93f;
    /** 日付の表記（2026年10月31日）。メール本文でも使う */
    static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyy年M月d日");

    private static final Map<OrderUnit, String> UNITS =
            Map.of(OrderUnit.MONTH, "人月", OrderUnit.HOUR, "時間", OrderUnit.LOT, "式");
    private static final Map<BankAccountType, String> ACCOUNT_TYPES =
            Map.of(BankAccountType.ORDINARY, "普通", BankAccountType.CHECKING, "当座", BankAccountType.SAVINGS, "貯蓄");

    private final PdfFonts fonts;

    InvoicePdfRenderer(PdfFonts fonts) {
        this.fonts = fonts;
    }

    /**
     * @param company 発行者（自社情報）。確定時の内容が PDF に残る
     * @param draft 下書きのプレビュー（透かし「下書き」を入れる）
     */
    byte[] render(InvoiceResponse invoice, CompanyResponse company, boolean draft) {
        try (var pdf = new PdfDocument(fonts, MARGIN)) {
            new Page(pdf, invoice, company).draw(draft);
            return pdf.finish(draft ? "下書き" : null);
        }
    }

    /** 金額の表記（￥1,622,500。小数位は通貨による）。メール本文でも使う */
    static NumberFormat moneyFormat(Currency currency) {
        var f = NumberFormat.getCurrencyInstance(Locale.JAPAN);
        f.setCurrency(currency);
        var digits = Money.digits(currency);
        f.setMinimumFractionDigits(digits);
        f.setMaximumFractionDigits(digits);
        return f;
    }

    /** PDF のファイル名：請求書_S2026-0001_株式会社〇〇.pdf（下書きは件名） */
    static String filename(InvoiceResponse i) {
        var name = i.number() != null ? i.number() : "下書き_" + i.title();
        var partner = i.billTo() == null ? "" : "_" + i.billTo().name();
        return ("請求書_" + name + partner).replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_") + ".pdf";
    }

    /** 1 枚の請求書を描く */
    private static final class Page {

        private final PdfDocument pdf;
        private final InvoiceResponse i;
        private final CompanyResponse company;
        private final NumberFormat money;

        Page(PdfDocument pdf, InvoiceResponse invoice, CompanyResponse company) {
            this.pdf = pdf;
            this.i = invoice;
            this.company = company;
            this.money = moneyFormat(invoice.currency());
        }

        void draw(boolean draft) {
            if (draft) banner("下書き（未確定）");
            title();
            header();
            summary();
            lines();
            taxes();
            bank();
            note();
        }

        // ------------------------------------------------------------ 上部

        private void banner(String text) {
            var h = BASE + 2 * PAD;
            pdf.box(pdf.left(), pdf.y() - h, pdf.width(), h, 0.8f);
            pdf.textCenter(text, pdf.left() + pdf.width() / 2, pdf.y() - PAD - BASE * 0.85f, true, BASE);
            pdf.down(h + 4 * MM);
        }

        private void title() {
            var size = 20f;
            pdf.textCenter("請　求　書", pdf.left() + pdf.width() / 2, pdf.y() - size, true, size);
            pdf.down(size + 10 * MM);
        }

        /** 宛名（左）と請求番号・請求日（右） */
        private void header() {
            var top = pdf.y();
            var leftWidth = pdf.width() * 0.58f;
            var b = i.billTo();
            var y = top;
            var nameSize = 13f;
            for (var line : pdf.wrap(b.name() + "　御中", true, nameSize, leftWidth)) {
                y -= nameSize * 1.4f;
                pdf.text(line, pdf.left(), y, true, nameSize);
            }
            y -= 1.5f * MM;
            pdf.line(pdf.left(), y, pdf.left() + leftWidth, y, 0.6f);
            y -= 1 * MM;
            if (b.contact() != null) y = textLines(b.contact() + " 様", pdf.left(), y, leftWidth, BASE, false);
            if (b.postalCode() != null)
                y = textLines("〒" + b.postalCode(), pdf.left(), y - 1 * MM, leftWidth, BASE, false);
            if (b.address() != null) y = textLines(b.address(), pdf.left(), y, leftWidth, BASE, false);

            // 右：請求番号・請求日
            var labelX = pdf.right() - 60 * MM;
            var ry = top - BASE * 1.6f;
            pdf.text("請求番号", labelX, ry, false, BASE);
            pdf.textRight(i.number() == null ? "-" : i.number(), pdf.right(), ry, false, BASE);
            ry -= BASE * 1.6f;
            pdf.text("請求日", labelX, ry, false, BASE);
            pdf.textRight(date(i.invoiceDate()), pdf.right(), ry, false, BASE);
            pdf.down(top - Math.min(y, ry) + 8 * MM);
        }

        /** 件名・ご請求金額・お支払期限（左）と発行者（右） */
        private void summary() {
            var top = pdf.y();
            var leftWidth = pdf.width() * 0.55f;
            var y = textLines(i.title(), pdf.left(), top, leftWidth, BASE, false);
            y = textLines("下記の通りご請求申し上げます。", pdf.left(), y - 1 * MM, leftWidth, BASE, false);
            y -= 4 * MM;
            var totalSize = 16f;
            y -= totalSize;
            pdf.text("ご請求金額（税込）", pdf.left(), y, false, BASE);
            pdf.textRight(amount(i.total()), pdf.left() + leftWidth, y, true, totalSize);
            y -= 1.5f * MM;
            pdf.line(pdf.left(), y, pdf.left() + leftWidth, y, 1.2f);
            y = textLines("お支払期限：" + date(i.dueDate()), pdf.left(), y - 1 * MM, leftWidth, BASE, false);

            // 右：発行者（自社情報）
            var x = pdf.left() + leftWidth + 10 * MM;
            var w = pdf.right() - x;
            var ry = top;
            if (company != null && company.name() != null && !company.name().isBlank()) {
                ry = textLines(company.name(), x, ry, w, 11f, true);
                if (company.postalCode() != null) ry = textLines("〒" + company.postalCode(), x, ry, w, 9f, false);
                if (company.address() != null) ry = textLines(company.address(), x, ry, w, 9f, false);
                if (company.phone() != null) ry = textLines("TEL " + company.phone(), x, ry, w, 9f, false);
                if (company.invoiceNumber() != null)
                    ry = textLines("登録番号：" + company.invoiceNumber(), x, ry, w, 9f, false);
            }
            pdf.down(top - Math.min(y, ry) + 8 * MM);
        }

        // ------------------------------------------------------------ 明細

        private static final float[] LINE_COLS = {0.46f, 0.18f, 0.18f, 0.18f};

        private void lines() {
            var head = new String[] {"品目", "数量", "単価", "金額"};
            Runnable header = () -> headerRow(head, LINE_COLS);
            pdf.ensure(rowHeight(1) * 2);
            header.run();
            pdf.onNewPage(header);
            for (var l : i.lines()) {
                var mark = l.taxCategory() == TaxCategory.REDUCED ? " ※" : "";
                row(
                        new Cell[] {
                            Cell.left(l.item() + mark, l.note()),
                            Cell.right(plain(l.quantity()) + " " + UNITS.getOrDefault(l.unit(), "")),
                            Cell.right(amount(l.unitPrice())),
                            Cell.right(amount(l.amount()))
                        },
                        LINE_COLS);
                if (settled(l))
                    row(
                            new Cell[] {
                                Cell.left(
                                        (l.settlementAmount().signum() < 0 ? "控除精算" : "超過精算") + mark,
                                        "稼働 %sh（%s〜%sh）"
                                                .formatted(
                                                        plain(l.workHours()),
                                                        plain(l.lowerHours()),
                                                        plain(l.upperHours()))),
                                Cell.right(""),
                                Cell.right(""),
                                Cell.right(amount(l.settlementAmount()))
                            },
                            LINE_COLS);
            }
            pdf.onNewPage(null);
            pdf.down(4 * MM);
        }

        private static boolean settled(InvoiceLineResponse l) {
            return l.settlementAmount() != null && l.settlementAmount().signum() != 0;
        }

        /** 税率別内訳（左）と小計・消費税・合計（右） */
        private void taxes() {
            var leftWidth = pdf.width() * 0.58f;
            var rows = i.taxes().size() + 2;
            var reduced = i.taxes().stream().anyMatch(t -> t.taxCategory() == TaxCategory.REDUCED);
            pdf.ensure(BASE * 1.6f + rowHeight(1) * (rows + 1) + (reduced ? SMALL * 1.5f : 0));
            var top = pdf.y();

            pdf.text("税率別内訳", pdf.left(), top - BASE, true, BASE);
            pdf.down(BASE * 1.6f);
            var cols = new float[] {0.34f, 0.33f, 0.33f};
            var x0 = pdf.left();
            headerRow(new String[] {"税率", "対象金額（税抜）", "消費税額"}, cols, x0, leftWidth);
            for (var t : i.taxes())
                row(
                        new Cell[] {
                            Cell.left(rateLabel(t), null),
                            Cell.right(amount(t.base())),
                            Cell.right(t.taxCategory() == TaxCategory.EXEMPT ? "—" : amount(t.tax()))
                        },
                        cols,
                        x0,
                        leftWidth);
            if (reduced) {
                pdf.text("※ は軽減税率対象", x0, pdf.y() - SMALL * 1.2f, false, SMALL);
                pdf.down(SMALL * 1.5f);
            }
            var leftBottom = pdf.y();

            // 右：合計
            var x = pdf.left() + leftWidth + 6 * MM;
            var w = pdf.right() - x;
            pdf.moveTo(top - BASE * 1.6f); // 右側は内訳の表と同じ高さから（ensure 済みなので同じページ）
            var totals = new float[] {0.45f, 0.55f};
            row(new Cell[] {Cell.head("小計"), Cell.right(amount(i.subtotal()))}, totals, x, w);
            row(new Cell[] {Cell.head("消費税"), Cell.right(amount(i.tax()))}, totals, x, w);
            row(new Cell[] {Cell.head("合計"), Cell.rightBold(amount(i.total()))}, totals, x, w);
            pdf.moveTo(Math.min(pdf.y(), leftBottom) - 6 * MM);
        }

        private static String rateLabel(TaxSummary t) {
            return switch (t.taxCategory()) {
                case EXEMPT -> "対象外";
                case REDUCED -> t.rate() + "%対象 ※";
                default -> t.rate() + "%対象";
            };
        }

        // ------------------------------------------------------------ 振込先・備考

        private void bank() {
            if (company == null || company.bankAccounts().isEmpty()) return;
            var cols = new float[] {0.24f, 0.2f, 0.12f, 0.16f, 0.28f};
            pdf.ensure(BASE * 1.6f + rowHeight(1) * (company.bankAccounts().size() + 1));
            pdf.text("お振込先", pdf.left(), pdf.y() - BASE, true, BASE);
            pdf.down(BASE * 1.6f);
            headerRow(new String[] {"金融機関", "支店", "種目", "口座番号", "口座名義"}, cols);
            for (CompanyBankAccountDto a : company.bankAccounts())
                row(
                        new Cell[] {
                            Cell.left(a.bankName(), null),
                            Cell.left(a.branchName(), null),
                            Cell.left(ACCOUNT_TYPES.getOrDefault(a.accountType(), ""), null),
                            Cell.left(a.accountNumber(), null),
                            Cell.left(a.accountHolder(), null)
                        },
                        cols);
            pdf.down(6 * MM);
        }

        private void note() {
            if (i.note() == null || i.note().isBlank()) return;
            var lines = pdf.wrap(i.note(), false, BASE, pdf.width());
            pdf.ensure(BASE * 1.6f + BASE * 1.5f * Math.min(lines.size(), 3));
            pdf.text("備考", pdf.left(), pdf.y() - BASE, true, BASE);
            pdf.down(BASE * 1.6f);
            for (var line : lines) {
                pdf.ensure(BASE * 1.5f);
                pdf.text(line, pdf.left(), pdf.y() - BASE, false, BASE);
                pdf.down(BASE * 1.5f);
            }
        }

        // ------------------------------------------------------------ 表

        private record Cell(String text, String sub, boolean alignRight, boolean bold, boolean head) {
            static Cell left(String text, String sub) {
                return new Cell(text, sub, false, false, false);
            }

            static Cell right(String text) {
                return new Cell(text, null, true, false, false);
            }

            static Cell rightBold(String text) {
                return new Cell(text, null, true, true, false);
            }

            static Cell head(String text) {
                return new Cell(text, null, false, false, true);
            }
        }

        private static float rowHeight(int textLines) {
            return textLines * BASE * 1.4f + 2 * PAD;
        }

        private void headerRow(String[] labels, float[] cols) {
            headerRow(labels, cols, pdf.left(), pdf.width());
        }

        private void headerRow(String[] labels, float[] cols, float x0, float width) {
            var cells = new Cell[labels.length];
            for (int n = 0; n < labels.length; n++) cells[n] = new Cell(labels[n], null, false, false, true);
            row(cells, cols, x0, width, true);
        }

        private void row(Cell[] cells, float[] cols) {
            row(cells, cols, pdf.left(), pdf.width());
        }

        private void row(Cell[] cells, float[] cols, float x0, float width) {
            row(cells, cols, x0, width, false);
        }

        /** 1 行：セルごとに折り返し、最も高いセルに揃える。ページに収まらなければ改ページ（見出しは onNewPage で再描画） */
        private void row(Cell[] cells, float[] cols, float x0, float width, boolean centered) {
            var wrapped = new ArrayList<List<String>>();
            var subs = new ArrayList<List<String>>();
            var height = 0f;
            for (int n = 0; n < cells.length; n++) {
                var inner = width * cols[n] - 2 * PAD;
                var c = cells[n];
                var main = pdf.wrap(c.text(), c.bold(), BASE, inner);
                if (main.isEmpty()) main = List.of("");
                var sub = c.sub() == null || c.sub().isBlank()
                        ? List.<String>of()
                        : pdf.wrap(c.sub(), false, SMALL, inner);
                wrapped.add(main);
                subs.add(sub);
                height = Math.max(height, main.size() * BASE * 1.4f + sub.size() * SMALL * 1.4f + 2 * PAD);
            }
            pdf.ensure(height);
            var top = pdf.y();
            var x = x0;
            for (int n = 0; n < cells.length; n++) {
                var w = width * cols[n];
                var c = cells[n];
                if (c.head()) pdf.fill(x, top - height, w, height, HEAD_GRAY);
                var y = top - PAD;
                for (var line : wrapped.get(n)) {
                    y -= BASE * 1.4f;
                    var baseline = y + BASE * 0.3f;
                    if (centered) pdf.textCenter(line, x + w / 2, baseline, c.bold(), BASE);
                    else if (c.alignRight()) pdf.textRight(line, x + w - PAD, baseline, c.bold(), BASE);
                    else pdf.text(line, x + PAD, baseline, c.bold(), BASE);
                }
                for (var line : subs.get(n)) {
                    y -= SMALL * 1.4f;
                    pdf.text(line, x + PAD, y + SMALL * 0.3f, false, SMALL);
                }
                pdf.box(x, top - height, w, height, 0.5f);
                x += w;
            }
            pdf.down(height);
        }

        // ------------------------------------------------------------ 書式

        /** 折り返して描き、次の行の上端を返す */
        private float textLines(String s, float x, float top, float w, float size, boolean bold) {
            var y = top;
            for (var line : pdf.wrap(s, bold, size, w)) {
                y -= size * 1.5f;
                pdf.text(line, x, y + size * 0.3f, bold, size);
            }
            return y;
        }

        private String amount(BigDecimal v) {
            return v == null ? "" : money.format(v);
        }

        private static String date(LocalDate d) {
            return d == null ? "-" : DATE.format(d);
        }

        private static String plain(BigDecimal v) {
            return v == null ? "" : v.stripTrailingZeros().toPlainString();
        }
    }
}
