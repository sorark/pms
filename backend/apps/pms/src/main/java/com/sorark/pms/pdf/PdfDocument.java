package com.sorark.pms.pdf;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.List;
import org.apache.fontbox.ttf.TTFParser;
import org.apache.fontbox.ttf.TrueTypeFont;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PDPageContentStream.AppendMode;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.graphics.state.PDExtendedGraphicsState;
import org.apache.pdfbox.util.Matrix;

/**
 * A4 縦の帳票を上から順に描く小さな版面ツール（PDFBox）。座標の単位は pt、y は下から。
 * 現在位置 {@link #y()} を下へ進めながら描き、収まらなければ {@link #ensure} で改ページする（改ページ時の見出しは
 * {@link #onNewPage}）。最後に {@link #finish} でページ番号・透かしを入れてバイト列にする。
 */
public final class PdfDocument implements AutoCloseable {

    public static final float MM = 72f / 25.4f;

    private final PDDocument doc = new PDDocument();
    private final TrueTypeFont regularTtf;
    private final TrueTypeFont boldTtf;
    private final PDType0Font regular;
    private final PDType0Font bold;
    private final float margin;
    /** 下余白にページ番号の分を足した、本文の下端 */
    private final float bottom;

    private PDPageContentStream cs;
    private float y;
    private Runnable onNewPage = () -> {};
    private boolean pageNumbers = true;
    /** ページ（0 始まり）ごとの透かし */
    private final java.util.Map<Integer, String> pageWatermarks = new java.util.HashMap<>();

    public PdfDocument(PdfFonts fonts, float margin) {
        try {
            this.regularTtf = new TTFParser().parse(new RandomAccessReadBuffer(fonts.regular()));
            this.boldTtf = new TTFParser().parse(new RandomAccessReadBuffer(fonts.bold()));
            this.regular = PDType0Font.load(doc, regularTtf, true);
            this.bold = PDType0Font.load(doc, boldTtf, true);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        this.margin = margin;
        this.bottom = margin + 8 * MM;
        newPage();
    }

    // ---------------------------------------------------------------- ページ

    public float left() {
        return margin;
    }

    public float right() {
        return PDRectangle.A4.getWidth() - margin;
    }

    public float width() {
        return right() - left();
    }

    /** 現在位置（次に描く内容の上端） */
    public float y() {
        return y;
    }

    /** このページの残りの高さ（本文の下端まで） */
    public float remaining() {
        return y - bottom;
    }

    public void down(float height) {
        y -= height;
    }

    /** 同じページ内で現在位置を移す（左右に並べて描くとき） */
    public void moveTo(float newY) {
        y = newY;
    }

    /** 改ページ直後に呼ぶ処理（表の見出しの再描画など）。null で解除 */
    public void onNewPage(Runnable action) {
        this.onNewPage = action == null ? () -> {} : action;
    }

    /** 残りの高さに height が収まらなければ改ページ */
    public void ensure(float height) {
        if (y - height < bottom) {
            newPage();
            onNewPage.run();
        }
    }

    /** 改ページする（1 ページ 1 件の帳票を続けて描くとき） */
    public void pageBreak() {
        newPage();
    }

    /** ページ番号を入れない（1 ページで完結する帳票を何件も続けるとき） */
    public void noPageNumbers() {
        this.pageNumbers = false;
    }

    /** 今のページだけに透かしを入れる（{@link #finish} の透かしが null のとき有効） */
    public void watermarkThisPage(String text) {
        pageWatermarks.put(doc.getNumberOfPages() - 1, text);
    }

    private void newPage() {
        try {
            if (cs != null) cs.close();
            var page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            cs = new PDPageContentStream(doc, page);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        y = PDRectangle.A4.getHeight() - margin;
    }

    // ---------------------------------------------------------------- 文字

    /** フォントにない文字（絵文字など）は 〓 に、制御文字は空白にする */
    public String printable(String s, boolean useBold) {
        if (s == null) return "";
        var ttf = useBold ? boldTtf : regularTtf;
        var sb = new StringBuilder();
        s.codePoints().forEach(cp -> {
            if (Character.isISOControl(cp)) sb.append(' ');
            else if (glyph(ttf, cp)) sb.appendCodePoint(cp);
            else sb.append('〓');
        });
        return sb.toString();
    }

    private static boolean glyph(TrueTypeFont ttf, int cp) {
        try {
            return ttf.getUnicodeCmapLookup().getGlyphId(cp) > 0;
        } catch (IOException e) {
            return false;
        }
    }

    public float textWidth(String s, boolean useBold, float size) {
        try {
            return (useBold ? bold : regular).getStringWidth(printable(s, useBold)) / 1000f * size;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** baseline に左寄せで描く */
    public void text(String s, float x, float baseline, boolean useBold, float size) {
        if (s == null || s.isEmpty()) return;
        try {
            cs.beginText();
            cs.setFont(useBold ? bold : regular, size);
            cs.newLineAtOffset(x, baseline);
            cs.showText(printable(s, useBold));
            cs.endText();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public void textRight(String s, float xRight, float baseline, boolean useBold, float size) {
        text(s, xRight - textWidth(s, useBold, size), baseline, useBold, size);
    }

    public void textCenter(String s, float xCenter, float baseline, boolean useBold, float size) {
        text(s, xCenter - textWidth(s, useBold, size) / 2, baseline, useBold, size);
    }

    /** 幅に収まるよう 1 文字単位で折り返す（日本語は単語の区切りがないため）。改行文字でも改行 */
    public List<String> wrap(String s, boolean useBold, float size, float maxWidth) {
        var lines = new ArrayList<String>();
        if (s == null || s.isEmpty()) return lines;
        for (var para : s.split("\\R", -1)) {
            var line = new StringBuilder();
            for (var cp : para.codePoints().toArray()) {
                var next = line + new String(Character.toChars(cp));
                if (!line.isEmpty() && textWidth(next, useBold, size) > maxWidth) {
                    lines.add(line.toString());
                    line.setLength(0);
                }
                line.appendCodePoint(cp);
            }
            lines.add(line.toString());
        }
        return lines;
    }

    // ---------------------------------------------------------------- 線・塗り

    public void line(float x1, float y1, float x2, float y2, float lineWidth) {
        try {
            cs.setLineWidth(lineWidth);
            cs.moveTo(x1, y1);
            cs.lineTo(x2, y2);
            cs.stroke();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** 枠線（x, y は左下） */
    public void box(float x, float yBottom, float w, float h, float lineWidth) {
        try {
            cs.setLineWidth(lineWidth);
            cs.addRect(x, yBottom, w, h);
            cs.stroke();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** 灰色の塗り（gray 0 = 黒 〜 1 = 白） */
    public void fill(float x, float yBottom, float w, float h, float gray) {
        try {
            cs.setNonStrokingColor(gray);
            cs.addRect(x, yBottom, w, h);
            cs.fill();
            cs.setNonStrokingColor(0f);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    // ---------------------------------------------------------------- 仕上げ

    /**
     * ページ番号（「1 / 2」、下中央）と、必要なら透かし（斜めの薄い文字）を全ページに入れて PDF のバイト列にする
     *
     * @param watermark 全ページの透かしの文字。null なら入れない（{@link #watermarkThisPage} で指定したページだけ入れる）
     */
    public byte[] finish(String watermark) {
        try {
            cs.close();
            cs = null;
            var total = doc.getNumberOfPages();
            for (int i = 0; i < total; i++) {
                var page = doc.getPage(i);
                try (var s = new PDPageContentStream(doc, page, AppendMode.APPEND, true, true)) {
                    if (pageNumbers) {
                        var label = (i + 1) + " / " + total;
                        var size = 8f;
                        s.beginText();
                        s.setFont(regular, size);
                        s.newLineAtOffset(
                                (PDRectangle.A4.getWidth() - regular.getStringWidth(label) / 1000f * size) / 2,
                                margin / 2);
                        s.showText(label);
                        s.endText();
                    }
                    var mark = watermark != null ? watermark : pageWatermarks.get(i);
                    if (mark != null) watermark(s, mark);
                }
            }
            var out = new ByteArrayOutputStream();
            doc.save(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private void watermark(PDPageContentStream s, String text) throws IOException {
        var state = new PDExtendedGraphicsState();
        state.setNonStrokingAlphaConstant(0.12f);
        s.saveGraphicsState();
        s.setGraphicsStateParameters(state);
        s.setNonStrokingColor(0.5f);
        var size = 96f;
        var w = bold.getStringWidth(printable(text, true)) / 1000f * size;
        var cx = PDRectangle.A4.getWidth() / 2;
        var cy = PDRectangle.A4.getHeight() / 2;
        s.beginText();
        s.setFont(bold, size);
        s.setTextMatrix(Matrix.getRotateInstance(
                Math.toRadians(45), cx - w / 2 * 0.707f + size * 0.35f, cy - w / 2 * 0.707f - size * 0.35f));
        s.showText(printable(text, true));
        s.endText();
        s.restoreGraphicsState();
    }

    @Override
    public void close() {
        try {
            if (cs != null) cs.close();
            doc.close();
            regularTtf.close();
            boldTtf.close();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
