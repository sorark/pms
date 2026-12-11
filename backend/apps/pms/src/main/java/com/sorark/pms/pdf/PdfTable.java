package com.sorark.pms.pdf;

import static com.sorark.pms.pdf.PdfDocument.MM;

import com.sorark.raku.core.money.Money;
import java.text.NumberFormat;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.Locale;

/** 帳票（請求書・注文書）共通の表と折り返し文字。罫線つきのセルを行ごとに描き、ページに収まらなければ改ページする */
public final class PdfTable {

    public static final float BASE = 10f;
    public static final float SMALL = 8f;
    public static final float PAD = 1.6f * MM;
    private static final float HEAD_GRAY = 0.93f;

    /** 日付の表記（2026年10月31日） */
    public static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyy年M月d日");

    private final PdfDocument pdf;

    public PdfTable(PdfDocument pdf) {
        this.pdf = pdf;
    }

    public record Cell(String text, String sub, boolean alignRight, boolean bold, boolean head) {
        public static Cell left(String text, String sub) {
            return new Cell(text, sub, false, false, false);
        }

        public static Cell right(String text) {
            return new Cell(text, null, true, false, false);
        }

        public static Cell rightBold(String text) {
            return new Cell(text, null, true, true, false);
        }

        public static Cell head(String text) {
            return new Cell(text, null, false, false, true);
        }
    }

    /** 金額の表記（￥1,622,500。小数位は通貨による） */
    public static NumberFormat moneyFormat(Currency currency) {
        var f = NumberFormat.getCurrencyInstance(Locale.JAPAN);
        f.setCurrency(currency);
        var digits = Money.digits(currency);
        f.setMinimumFractionDigits(digits);
        f.setMaximumFractionDigits(digits);
        return f;
    }

    public static float rowHeight(int textLines) {
        return textLines * BASE * 1.4f + 2 * PAD;
    }

    public void headerRow(String[] labels, float[] cols) {
        headerRow(labels, cols, pdf.left(), pdf.width());
    }

    public void headerRow(String[] labels, float[] cols, float x0, float width) {
        var cells = new Cell[labels.length];
        for (int n = 0; n < labels.length; n++) cells[n] = new Cell(labels[n], null, false, false, true);
        row(cells, cols, x0, width, true);
    }

    public void row(Cell[] cells, float[] cols) {
        row(cells, cols, pdf.left(), pdf.width());
    }

    public void row(Cell[] cells, float[] cols, float x0, float width) {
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
            var sub = c.sub() == null || c.sub().isBlank() ? List.<String>of() : pdf.wrap(c.sub(), false, SMALL, inner);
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

    /** 折り返して描き、次の行の上端を返す */
    public float textLines(String s, float x, float top, float w, float size, boolean bold) {
        var y = top;
        for (var line : pdf.wrap(s, bold, size, w)) {
            y -= size * 1.5f;
            pdf.text(line, x, y + size * 0.3f, bold, size);
        }
        return y;
    }

    /** 見出しつきの複数行の文章（備考など）。空なら何も描かない */
    public void paragraph(String title, String text) {
        if (text == null || text.isBlank()) return;
        var lines = pdf.wrap(text, false, BASE, pdf.width());
        pdf.ensure(BASE * 1.6f + BASE * 1.5f * Math.min(lines.size(), 3));
        pdf.text(title, pdf.left(), pdf.y() - BASE, true, BASE);
        pdf.down(BASE * 1.6f);
        for (var line : lines) {
            pdf.ensure(BASE * 1.5f);
            pdf.text(line, pdf.left(), pdf.y() - BASE, false, BASE);
            pdf.down(BASE * 1.5f);
        }
    }

    /** 上部の枠つき注意書き（下書きなど） */
    public void banner(String text) {
        var h = BASE + 2 * PAD;
        pdf.box(pdf.left(), pdf.y() - h, pdf.width(), h, 0.8f);
        pdf.textCenter(text, pdf.left() + pdf.width() / 2, pdf.y() - PAD - BASE * 0.85f, true, BASE);
        pdf.down(h + 4 * MM);
    }
}
