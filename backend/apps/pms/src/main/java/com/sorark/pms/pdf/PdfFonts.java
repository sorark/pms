package com.sorark.pms.pdf;

import java.io.IOException;
import java.io.UncheckedIOException;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/**
 * PDF 用の日本語フォント（Noto Sans JP、SIL Open Font License、resources/fonts）。
 * フォントファイルは最初に使うときに一度だけ読み込み、文書ごとに使う文字だけを埋め込む。
 */
@Component
public class PdfFonts {

    private volatile byte[] regular;
    private volatile byte[] bold;

    byte[] regular() {
        if (regular == null) regular = read("fonts/NotoSansJP-Regular.ttf");
        return regular;
    }

    byte[] bold() {
        if (bold == null) bold = read("fonts/NotoSansJP-Bold.ttf");
        return bold;
    }

    private static byte[] read(String path) {
        try (var in = new ClassPathResource(path).getInputStream()) {
            return in.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("font not found: " + path, e);
        }
    }
}
