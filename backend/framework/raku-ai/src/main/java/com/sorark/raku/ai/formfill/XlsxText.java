package com.sorark.raku.ai.formfill;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.zip.ZipInputStream;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;

/**
 * Excel（.xlsx）转为文字：模型不能直接读取 Excel，按工作表把单元格写成制表符分隔的行交给模型。
 *
 * <p>只用 JDK（zip + StAX），不依赖第三方库。数值单元格按样式的显示格式转换日期（yyyy-MM-dd）、时刻（HH:mm）、
 * 经过时间（[h]:mm）；日文的读音（ふりがな）不输出。旧格式 .xls 不支持。解压后的大小、单元格数有上限（防止压缩炸弹）。
 */
public final class XlsxText {

    public static final String MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    /** 解压后的合计大小上限 */
    static final long MAX_UNZIPPED = 50L * 1024 * 1024;
    /** 输出的单元格数上限（超过的不输出） */
    static final int MAX_CELLS = 20_000;
    /** 输出的列数上限（更右边的单元格不输出） */
    static final int MAX_COLUMNS = 256;

    private static final DateTimeFormatter DATE_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
    /** 内置的日期 / 时刻格式（ECMA-376 18.8.30） */
    private static final Set<Integer> BUILTIN_DATE =
            Set.of(14, 15, 16, 17, 27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58);

    private static final Set<Integer> BUILTIN_TIME = Set.of(18, 19, 20, 21, 32, 33, 45, 47);
    private static final int BUILTIN_DATE_TIME = 22;
    private static final int BUILTIN_ELAPSED = 46;

    private enum Format {
        GENERAL,
        DATE,
        TIME,
        DATE_TIME,
        ELAPSED
    }

    private XlsxText() {}

    /** 内容是否为 xlsx（zip 中有 xl/workbook.xml） */
    public static boolean isXlsx(byte[] bytes) {
        if (bytes.length < 4 || bytes[0] != 'P' || bytes[1] != 'K' || bytes[2] != 3 || bytes[3] != 4) return false;
        try (var zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            for (var e = zip.getNextEntry(); e != null; e = zip.getNextEntry())
                if (e.getName().equals("xl/workbook.xml")) return true;
        } catch (IOException | IllegalArgumentException e) {
            return false;
        }
        return false;
    }

    /**
     * 转为文字：{@code ## <工作表名>} 后每行一行，单元格以制表符分隔（保留空单元格的位置，行尾的空单元格省略）。
     *
     * @throws IllegalArgumentException 不是有效的 xlsx
     */
    public static String toText(byte[] bytes) {
        var parts = unzip(bytes);
        try {
            var workbook = parts.get("xl/workbook.xml");
            if (workbook == null) throw new IllegalArgumentException("not an xlsx file");
            var shared = sharedStrings(parts.get("xl/sharedStrings.xml"));
            var formats = formats(parts.get("xl/styles.xml"));
            var rels = relationships(parts.get("xl/_rels/workbook.xml.rels"));
            var book = workbook(workbook);
            var out = new StringBuilder();
            int[] cells = {0};
            for (var sheet : book.sheets()) {
                var target = rels.get(sheet.relId());
                if (target == null) continue;
                var path = target.startsWith("/") ? target.substring(1) : "xl/" + target;
                var xml = parts.get(path);
                if (xml == null) continue;
                if (!out.isEmpty()) out.append('\n');
                out.append("## ").append(sheet.name()).append('\n');
                sheet(xml, shared, formats, book.date1904(), out, cells);
                if (cells[0] >= MAX_CELLS) break;
            }
            return out.toString();
        } catch (XMLStreamException | RuntimeException e) {
            if (e instanceof IllegalArgumentException iae) throw iae;
            throw new IllegalArgumentException("invalid xlsx", e);
        }
    }

    // ---------- zip ----------

    private static Map<String, byte[]> unzip(byte[] bytes) {
        var parts = new HashMap<String, byte[]>();
        long total = 0;
        try (var zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            var buf = new byte[8192];
            for (var e = zip.getNextEntry(); e != null; e = zip.getNextEntry()) {
                var name = e.getName();
                if (e.isDirectory() || !name.endsWith(".xml") && !name.endsWith(".rels")) continue;
                // 只需要工作簿、工作表、共享字符串、样式
                if (!name.startsWith("xl/")) continue;
                var out = new ByteArrayOutputStream();
                for (int n; (n = zip.read(buf)) > 0; ) {
                    total += n;
                    if (total > MAX_UNZIPPED) throw new IllegalArgumentException("xlsx too large");
                    out.write(buf, 0, n);
                }
                parts.put(name, out.toByteArray());
            }
        } catch (IOException e) {
            throw new IllegalArgumentException("invalid xlsx", e);
        }
        return parts;
    }

    private static XMLStreamReader reader(byte[] xml) throws XMLStreamException {
        var factory = XMLInputFactory.newFactory();
        // 不解析 DTD、外部实体（XXE）
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        factory.setProperty(XMLInputFactory.IS_NAMESPACE_AWARE, true);
        InputStream in = new ByteArrayInputStream(xml);
        return factory.createXMLStreamReader(in);
    }

    // ---------- 工作簿 ----------

    private record SheetRef(String name, String relId) {}

    private record Book(List<SheetRef> sheets, boolean date1904) {}

    private static Book workbook(byte[] xml) throws XMLStreamException {
        var sheets = new ArrayList<SheetRef>();
        boolean date1904 = false;
        var r = reader(xml);
        while (r.hasNext()) {
            if (r.next() != XMLStreamConstants.START_ELEMENT) continue;
            switch (r.getLocalName()) {
                case "workbookPr" -> {
                    var v = attr(r, "date1904");
                    date1904 = "1".equals(v) || "true".equals(v);
                }
                case "sheet" -> {
                    // 隐藏的工作表也输出（作业报告书等可能把数据放在隐藏的表中）
                    String relId = null;
                    for (int i = 0; i < r.getAttributeCount(); i++)
                        if (r.getAttributeLocalName(i).equals("id")) relId = r.getAttributeValue(i);
                    sheets.add(new SheetRef(attr(r, "name"), relId));
                }
                default -> {}
            }
        }
        return new Book(sheets, date1904);
    }

    private static Map<String, String> relationships(byte[] xml) throws XMLStreamException {
        var out = new HashMap<String, String>();
        if (xml == null) return out;
        var r = reader(xml);
        while (r.hasNext())
            if (r.next() == XMLStreamConstants.START_ELEMENT && r.getLocalName().equals("Relationship"))
                out.put(attr(r, "Id"), attr(r, "Target"));
        return out;
    }

    /** 共享字符串：{@code <si>} 中 {@code <t>} 的文字（读音 {@code <rPh>} 中的除外） */
    private static List<String> sharedStrings(byte[] xml) throws XMLStreamException {
        var out = new ArrayList<String>();
        if (xml == null) return out;
        var r = reader(xml);
        StringBuilder current = null;
        int phonetic = 0;
        while (r.hasNext()) {
            int event = r.next();
            if (event == XMLStreamConstants.START_ELEMENT) {
                switch (r.getLocalName()) {
                    case "si" -> current = new StringBuilder();
                    case "rPh" -> phonetic++;
                    case "t" -> {
                        var text = r.getElementText();
                        if (current != null && phonetic == 0) current.append(text);
                    }
                    default -> {}
                }
            } else if (event == XMLStreamConstants.END_ELEMENT) {
                switch (r.getLocalName()) {
                    case "si" -> {
                        out.add(current == null ? "" : current.toString());
                        current = null;
                    }
                    case "rPh" -> phonetic--;
                    default -> {}
                }
            }
        }
        return out;
    }

    /** 样式编号（cellXfs 的顺序）→ 显示格式的种类 */
    private static List<Format> formats(byte[] xml) throws XMLStreamException {
        var out = new ArrayList<Format>();
        if (xml == null) return out;
        var custom = new HashMap<Integer, String>();
        var r = reader(xml);
        boolean inCellXfs = false;
        var ids = new ArrayList<Integer>();
        while (r.hasNext()) {
            int event = r.next();
            if (event == XMLStreamConstants.START_ELEMENT) {
                switch (r.getLocalName()) {
                    case "numFmt" -> custom.put(intAttr(r, "numFmtId"), attr(r, "formatCode"));
                    case "cellXfs" -> inCellXfs = true;
                    case "xf" -> {
                        if (inCellXfs) ids.add(intAttr(r, "numFmtId"));
                    }
                    default -> {}
                }
            } else if (event == XMLStreamConstants.END_ELEMENT
                    && r.getLocalName().equals("cellXfs")) {
                inCellXfs = false;
            }
        }
        for (var id : ids) out.add(format(id, custom.get(id)));
        return out;
    }

    static Format format(int id, String code) {
        if (code != null) return format(code);
        if (id == BUILTIN_DATE_TIME) return Format.DATE_TIME;
        if (id == BUILTIN_ELAPSED) return Format.ELAPSED;
        if (BUILTIN_DATE.contains(id)) return Format.DATE;
        if (BUILTIN_TIME.contains(id)) return Format.TIME;
        return Format.GENERAL;
    }

    /** 自定义格式：去掉引号中的文字、转义字符、颜色等 [..]（[h] 等经过时间除外）后判断 */
    static Format format(String code) {
        var section = code.split(";", -1)[0];
        if (section.strip().equalsIgnoreCase("general")) return Format.GENERAL;
        boolean elapsed = section.matches("(?s).*\\[(h+|m+|s+)].*");
        var s = section.replaceAll("\"[^\"]*\"", "")
                .replaceAll("\\\\.", "")
                .replaceAll("\\[[^]]*]", "")
                // 指数表示（0.00E+00）
                .replaceAll("[eE][+-]", "")
                .toLowerCase();
        if (elapsed) return Format.ELAPSED;
        boolean date = s.contains("y") || s.contains("d") || s.contains("g") || s.contains("e");
        boolean time = s.contains("h") || s.contains("s");
        if (date && time) return Format.DATE_TIME;
        if (date) return Format.DATE;
        if (time) return Format.TIME;
        return Format.GENERAL;
    }

    // ---------- 工作表 ----------

    private static void sheet(
            byte[] xml, List<String> shared, List<Format> formats, boolean date1904, StringBuilder out, int[] cells)
            throws XMLStreamException {
        var r = reader(xml);
        TreeMap<Integer, String> row = null;
        int nextCol = 0;
        String type = null;
        int style = 0;
        int col = 0;
        String value = null;
        boolean inline = false;
        while (r.hasNext()) {
            int event = r.next();
            if (event == XMLStreamConstants.START_ELEMENT) {
                switch (r.getLocalName()) {
                    case "row" -> {
                        row = new TreeMap<>();
                        nextCol = 0;
                    }
                    case "c" -> {
                        var ref = attr(r, "r");
                        col = ref == null ? nextCol : column(ref);
                        nextCol = col + 1;
                        type = attr(r, "t");
                        var s = attr(r, "s");
                        style = s == null ? 0 : Integer.parseInt(s);
                        value = null;
                        inline = false;
                    }
                    case "v" -> value = r.getElementText();
                    case "is" -> inline = true;
                    case "t" -> {
                        if (inline) value = (value == null ? "" : value) + r.getElementText();
                    }
                    case "rPh" -> skip(r);
                    default -> {}
                }
            } else if (event == XMLStreamConstants.END_ELEMENT) {
                switch (r.getLocalName()) {
                    case "c" -> {
                        if (row != null && value != null && col < MAX_COLUMNS && cells[0] < MAX_CELLS) {
                            var text = cell(value, type, style, shared, formats, date1904);
                            if (!text.isBlank()) {
                                row.put(col, text);
                                cells[0]++;
                            }
                        }
                        inline = false;
                    }
                    case "row" -> {
                        if (row != null && !row.isEmpty()) appendRow(row, out);
                        row = null;
                    }
                    default -> {}
                }
            }
        }
    }

    private static void appendRow(TreeMap<Integer, String> row, StringBuilder out) {
        int last = row.lastKey();
        for (int col = 0; col <= last; col++) {
            if (col > 0) out.append('\t');
            var v = row.get(col);
            if (v != null) out.append(clean(v));
        }
        out.append('\n');
    }

    /** 单元格中的换行、制表符换成空格（保持一行一条） */
    private static String clean(String s) {
        return s.replaceAll("[\\t\\r\\n]+", " ").strip();
    }

    private static void skip(XMLStreamReader r) throws XMLStreamException {
        int depth = 1;
        while (depth > 0 && r.hasNext()) {
            int event = r.next();
            if (event == XMLStreamConstants.START_ELEMENT) depth++;
            else if (event == XMLStreamConstants.END_ELEMENT) depth--;
        }
    }

    private static String cell(
            String value, String type, int style, List<String> shared, List<Format> formats, boolean date1904) {
        if (type == null || type.equals("n")) {
            var format = style < formats.size() ? formats.get(style) : Format.GENERAL;
            return number(value.strip(), format, date1904);
        }
        return switch (type) {
            case "s" -> {
                try {
                    int i = Integer.parseInt(value.strip());
                    yield i >= 0 && i < shared.size() ? shared.get(i) : "";
                } catch (NumberFormatException e) {
                    yield "";
                }
            }
            case "b" -> "1".equals(value.strip()) ? "TRUE" : "FALSE";
            // 公式的文字结果、直接输入的文字；错误值（#N/A 等）原样
            default -> value;
        };
    }

    static String number(String raw, Format format, boolean date1904) {
        BigDecimal n;
        try {
            n = new BigDecimal(raw);
        } catch (NumberFormatException e) {
            return raw;
        }
        if (format == Format.GENERAL) return n.stripTrailingZeros().toPlainString();
        // 日期的序列值：1900 年系统的 0 为 1899-12-30（含 Excel 的 1900 年闰年错误），1904 年系统为 1904-01-01
        var epoch = date1904 ? LocalDate.of(1904, 1, 1) : LocalDate.of(1899, 12, 30);
        long minutes = n.multiply(BigDecimal.valueOf(24 * 60))
                .setScale(0, RoundingMode.HALF_UP)
                .longValue();
        return switch (format) {
            case ELAPSED -> {
                var sign = minutes < 0 ? "-" : "";
                long abs = Math.abs(minutes);
                yield "%s%d:%02d".formatted(sign, abs / 60, abs % 60);
            }
            case TIME -> "%02d:%02d".formatted(Math.floorMod(minutes, 24 * 60) / 60, Math.floorMod(minutes, 60));
            case DATE -> epoch.plusDays(Math.floorDiv(minutes, 24 * 60)).toString();
            case DATE_TIME ->
                LocalDateTime.of(epoch, java.time.LocalTime.MIDNIGHT)
                        .plusMinutes(minutes)
                        .format(DATE_TIME);
            case GENERAL -> n.toPlainString();
        };
    }

    /** "AB12" → 27 */
    static int column(String ref) {
        int col = 0;
        for (int i = 0; i < ref.length(); i++) {
            char c = ref.charAt(i);
            if (c < 'A' || c > 'Z') break;
            col = col * 26 + (c - 'A' + 1);
        }
        return Math.max(col - 1, 0);
    }

    private static String attr(XMLStreamReader r, String name) {
        for (int i = 0; i < r.getAttributeCount(); i++)
            if (r.getAttributeLocalName(i).equals(name)) return r.getAttributeValue(i);
        return null;
    }

    private static int intAttr(XMLStreamReader r, String name) {
        var v = attr(r, name);
        try {
            return v == null ? 0 : Integer.parseInt(v);
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
