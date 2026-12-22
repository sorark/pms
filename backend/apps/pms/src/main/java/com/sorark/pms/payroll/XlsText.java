package com.sorark.pms.payroll;

import java.math.BigDecimal;
import java.nio.BufferUnderflowException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.TreeMap;

/**
 * 旧形式の Excel（.xls：OLE2 複合ファイルの中の BIFF8）を、raku-ai の {@code XlsxText} と同じ文字形式にする（JDK だけで読む）。
 *
 * <p>{@code ## <シート名>} の後に 1 行 1 行、セルはタブ区切り（空のセルの位置は残し、行末の空セルと空行は出さない）。値だけを読む： 数値は書式に関係なくそのまま（日付の変換はしない）、数式は計算済みの結果、真偽値は
 * TRUE / FALSE、エラー値は出さない。国税庁の源泉徴収税額表（令和 8 年分は .xls だけ公開）の取り込みに使う。
 */
final class XlsText {

    /** 出力するセル数の上限（超えた分は出さない） */
    static final int MAX_CELLS = 20_000;
    /** 出力する列数の上限 */
    static final int MAX_COLUMNS = 256;

    private static final byte[] SIGNATURE = {
        (byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1
    };
    private static final int END_OF_CHAIN = -2;

    // BIFF8 のレコード
    private static final int BOF = 0x0809;
    private static final int EOF = 0x000A;
    private static final int CONTINUE = 0x003C;
    private static final int BOUNDSHEET = 0x0085;
    private static final int SST = 0x00FC;
    private static final int LABELSST = 0x00FD;
    private static final int LABEL = 0x0204;
    private static final int NUMBER = 0x0203;
    private static final int RK = 0x027E;
    private static final int MULRK = 0x00BD;
    private static final int FORMULA = 0x0006;
    private static final int STRING = 0x0207;
    private static final int BOOLERR = 0x0205;
    private static final int WORKSHEET = 0x0010;

    private XlsText() {}

    /** 内容が OLE2 複合ファイル（.xls など）か */
    static boolean isXls(byte[] bytes) {
        if (bytes.length < SIGNATURE.length) return false;
        for (int i = 0; i < SIGNATURE.length; i++) if (bytes[i] != SIGNATURE[i]) return false;
        return true;
    }

    /**
     * 文字にする。
     *
     * @throws IllegalArgumentException 読める .xls でない
     */
    static String toText(byte[] bytes) {
        if (!isXls(bytes)) throw new IllegalArgumentException("not an xls file");
        try {
            return biff(workbookStream(bytes));
        } catch (IndexOutOfBoundsException | BufferUnderflowException | IllegalStateException e) {
            throw new IllegalArgumentException("invalid xls", e);
        }
    }

    // ---------------------------------------------------------------- OLE2 複合ファイル

    /** 複合ファイルから Workbook（古い形式は Book）ストリームを取り出す */
    private static byte[] workbookStream(byte[] file) {
        var bb = ByteBuffer.wrap(file).order(ByteOrder.LITTLE_ENDIAN);
        int sectorShift = bb.getShort(0x1E) & 0xffff;
        int miniShift = bb.getShort(0x20) & 0xffff;
        if (sectorShift != 9 && sectorShift != 12 || miniShift != 6) throw new IllegalStateException("sector size");
        int sectorSize = 1 << sectorShift;
        int numFat = bb.getInt(0x2C);
        int dirStart = bb.getInt(0x30);
        long cutoff = bb.getInt(0x38) & 0xffffffffL;
        int miniFatStart = bb.getInt(0x3C);
        int difatStart = bb.getInt(0x44);
        int numDifat = bb.getInt(0x48);
        if (numFat < 0 || numFat > file.length / sectorSize) throw new IllegalStateException("fat");

        // FAT のセクター：ヘッダーの 109 個 + DIFAT セクターの続き
        var fatSectors = new ArrayList<Integer>();
        for (int i = 0; i < 109 && fatSectors.size() < numFat; i++) fatSectors.add(bb.getInt(0x4C + i * 4));
        for (int k = 0, d = difatStart; k < numDifat && d >= 0 && fatSectors.size() < numFat; k++) {
            int off = offset(d, sectorShift);
            for (int i = 0; i < sectorSize / 4 - 1 && fatSectors.size() < numFat; i++)
                fatSectors.add(bb.getInt(off + i * 4));
            d = bb.getInt(off + sectorSize - 4);
        }
        var fat = new int[fatSectors.size() * (sectorSize / 4)];
        for (int s = 0; s < fatSectors.size(); s++) {
            int off = offset(fatSectors.get(s), sectorShift);
            for (int i = 0; i < sectorSize / 4; i++) fat[s * (sectorSize / 4) + i] = bb.getInt(off + i * 4);
        }

        var dir = read(file, fat, dirStart, sectorShift, -1);
        var dbb = ByteBuffer.wrap(dir).order(ByteOrder.LITTLE_ENDIAN);
        int rootStart = -1;
        long rootSize = 0;
        for (int e = 0; e + 128 <= dir.length; e += 128) {
            int nameLength = dbb.getShort(e + 0x40) & 0xffff;
            int type = dir[e + 0x42];
            int start = dbb.getInt(e + 0x74);
            long size = dbb.getInt(e + 0x78) & 0xffffffffL;
            if (type == 5) {
                rootStart = start;
                rootSize = size;
                continue;
            }
            if (type != 2 || nameLength < 2 || nameLength > 64) continue;
            var name = new String(dir, e, nameLength - 2, StandardCharsets.UTF_16LE);
            if (!name.equals("Workbook") && !name.equals("Book")) continue;
            if (size > file.length) throw new IllegalStateException("stream size");
            if (size >= cutoff) return read(file, fat, start, sectorShift, (int) size);
            // 小さいストリームはミニストリーム（ルートのストリーム）の中に 64 バイト単位で入っている
            var mini = read(file, fat, rootStart, sectorShift, (int) Math.min(rootSize, file.length));
            var miniFatBytes = read(file, fat, miniFatStart, sectorShift, -1);
            var miniFat = new int[miniFatBytes.length / 4];
            ByteBuffer.wrap(miniFatBytes)
                    .order(ByteOrder.LITTLE_ENDIAN)
                    .asIntBuffer()
                    .get(miniFat);
            var out = new byte[(int) size];
            int pos = 0;
            for (int s = start, n = 0; pos < size && s != END_OF_CHAIN; s = miniFat[s], n++) {
                if (n > miniFat.length) throw new IllegalStateException("mini chain loop");
                int len = (int) Math.min(64, size - pos);
                System.arraycopy(mini, s * 64, out, pos, len);
                pos += len;
            }
            return out;
        }
        throw new IllegalStateException("no workbook stream");
    }

    private static int offset(int sector, int shift) {
        if (sector < 0) throw new IllegalStateException("sector");
        return (sector + 1) << shift;
    }

    /** セクターの鎖をたどって読む（size が負のときは鎖の全部） */
    private static byte[] read(byte[] file, int[] fat, int start, int shift, int size) {
        int sectorSize = 1 << shift;
        var out = new java.io.ByteArrayOutputStream();
        for (int s = start, n = 0; s != END_OF_CHAIN && (size < 0 || out.size() < size); s = fat[s], n++) {
            if (n > fat.length) throw new IllegalStateException("chain loop");
            int off = offset(s, shift);
            int len = size < 0 ? sectorSize : Math.min(sectorSize, size - out.size());
            out.write(file, off, Math.min(len, file.length - off));
        }
        return out.toByteArray();
    }

    // ---------------------------------------------------------------- BIFF8

    private record Sheet(String name, int offset) {}

    private static String biff(byte[] stream) {
        var bb = ByteBuffer.wrap(stream).order(ByteOrder.LITTLE_ENDIAN);
        var sheets = new ArrayList<Sheet>();
        List<String> sst = List.of();
        // シートの BOF の位置 → 行 → 列 → 値
        var cells = new HashMap<Integer, TreeMap<Integer, TreeMap<Integer, String>>>();
        int depth = 0;
        Integer current = null; // 読んでいるワークシートの BOF の位置
        int[] pendingString = null; // 文字列の結果を持つ数式（次の STRING レコード）
        int count = 0;
        int pos = 0;
        while (pos + 4 <= stream.length) {
            int start = pos;
            int type = bb.getShort(pos) & 0xffff;
            int len = bb.getShort(pos + 2) & 0xffff;
            pos += 4;
            if (pos + len > stream.length) break;
            var data = new byte[len];
            System.arraycopy(stream, pos, data, 0, len);
            pos += len;
            // 続きの CONTINUE レコード
            var parts = new ArrayList<byte[]>();
            parts.add(data);
            while (pos + 4 <= stream.length && (bb.getShort(pos) & 0xffff) == CONTINUE) {
                int clen = bb.getShort(pos + 2) & 0xffff;
                if (pos + 4 + clen > stream.length) break;
                var c = new byte[clen];
                System.arraycopy(stream, pos + 4, c, 0, clen);
                parts.add(c);
                pos += 4 + clen;
            }
            var d = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN);
            switch (type) {
                case BOF -> {
                    depth++;
                    // ワークシートだけ読む（ブック全体・グラフ・マクロのシートは読まない。シート内に埋め込まれたグラフは depth が 2 以上）
                    if (depth == 1) current = (d.getShort(2) & 0xffff) == WORKSHEET ? start : null;
                }
                case EOF -> {
                    depth--;
                    if (depth <= 0) {
                        depth = 0;
                        current = null;
                    }
                }
                case BOUNDSHEET -> {
                    var r = new Segments(parts);
                    int offset = r.i32();
                    r.u8(); // 表示状態
                    int kind = r.u8();
                    int cch = r.u8();
                    var name = r.chars(cch, (r.u8() & 1) != 0);
                    if (kind == 0) sheets.add(new Sheet(name, offset));
                }
                case SST -> sst = sst(new Segments(parts));
                default -> {
                    if (current == null || depth != 1 || count >= MAX_CELLS) break;
                    var sheet = cells.computeIfAbsent(current, k -> new TreeMap<>());
                    switch (type) {
                        case LABELSST -> {
                            int i = d.getInt(6);
                            count += put(sheet, d, i >= 0 && i < sst.size() ? sst.get(i) : "");
                        }
                        case LABEL -> {
                            var r = new Segments(parts);
                            r.skip(6);
                            int cch = r.u16();
                            count += put(sheet, d, r.chars(cch, (r.u8() & 1) != 0));
                        }
                        case NUMBER -> count += put(sheet, d, number(BigDecimal.valueOf(d.getDouble(6))));
                        case RK -> count += put(sheet, d, number(rk(d.getInt(6))));
                        case MULRK -> {
                            int row = d.getShort(0) & 0xffff;
                            int first = d.getShort(2) & 0xffff;
                            int n = (len - 6) / 6;
                            for (int k = 0; k < n; k++)
                                count += put(sheet, row, first + k, number(rk(d.getInt(4 + k * 6 + 2))));
                        }
                        case FORMULA -> {
                            boolean special = (d.getShort(12) & 0xffff) == 0xFFFF;
                            if (!special) count += put(sheet, d, number(BigDecimal.valueOf(d.getDouble(6))));
                            else if (data[6] == 0)
                                pendingString = new int[] {d.getShort(0) & 0xffff, d.getShort(2) & 0xffff};
                            else if (data[6] == 1) count += put(sheet, d, data[8] != 0 ? "TRUE" : "FALSE");
                        }
                        case STRING -> {
                            if (pendingString != null) {
                                var r = new Segments(parts);
                                int cch = r.u16();
                                count +=
                                        put(sheet, pendingString[0], pendingString[1], r.chars(cch, (r.u8() & 1) != 0));
                                pendingString = null;
                            }
                        }
                        case BOOLERR -> {
                            if (data[7] == 0) count += put(sheet, d, data[6] != 0 ? "TRUE" : "FALSE");
                        }
                        default -> {}
                    }
                }
            }
        }

        var out = new StringBuilder();
        for (var sheet : sheets) {
            if (!out.isEmpty()) out.append('\n');
            out.append("## ").append(sheet.name()).append('\n');
            var rows = cells.get(sheet.offset());
            if (rows == null) continue;
            for (var row : rows.values()) {
                int last = row.lastKey();
                for (int col = 0; col <= last; col++) {
                    if (col > 0) out.append('\t');
                    var v = row.get(col);
                    if (v != null) out.append(v);
                }
                out.append('\n');
            }
        }
        return out.toString();
    }

    private static int put(TreeMap<Integer, TreeMap<Integer, String>> sheet, ByteBuffer d, String value) {
        return put(sheet, d.getShort(0) & 0xffff, d.getShort(2) & 0xffff, value);
    }

    /** 空でない値を入れる（入れたら 1） */
    private static int put(TreeMap<Integer, TreeMap<Integer, String>> sheet, int row, int col, String value) {
        if (col >= MAX_COLUMNS || value == null) return 0;
        var text = value.replaceAll("[\\t\\r\\n]+", " ").strip();
        if (text.isEmpty()) return 0;
        sheet.computeIfAbsent(row, k -> new TreeMap<>()).put(col, text);
        return 1;
    }

    /** 共有文字列表（SST）：文字が CONTINUE レコードにまたがるときは、続きの先頭に 1 バイトの書式（圧縮 / UTF-16）がある */
    private static List<String> sst(Segments r) {
        r.i32(); // 合計
        int unique = r.i32();
        var list = new ArrayList<String>(Math.max(0, Math.min(unique, 100_000)));
        for (int i = 0; i < unique && r.hasMore(); i++) {
            int cch = r.u16();
            int flags = r.u8();
            int runs = (flags & 0x08) != 0 ? r.u16() : 0;
            int ext = (flags & 0x04) != 0 ? r.i32() : 0;
            list.add(r.chars(cch, (flags & 0x01) != 0));
            r.skip(runs * 4L + ext);
        }
        return list;
    }

    /** RK 値：下位 2 ビットが「100 で割る」と「整数」 */
    private static BigDecimal rk(int rk) {
        boolean div100 = (rk & 1) != 0;
        BigDecimal v = (rk & 2) != 0
                ? BigDecimal.valueOf(rk >> 2)
                : BigDecimal.valueOf(Double.longBitsToDouble(((long) (rk & 0xFFFFFFFC)) << 32));
        return div100 ? v.movePointLeft(2) : v;
    }

    private static String number(BigDecimal n) {
        return n.signum() == 0 ? "0" : n.stripTrailingZeros().toPlainString();
    }

    /** レコード本体と続きの CONTINUE を 1 つの流れとして読む */
    private static final class Segments {
        private final List<byte[]> parts;
        private int part;
        private int pos;

        Segments(List<byte[]> parts) {
            this.parts = parts;
        }

        boolean hasMore() {
            while (part < parts.size() && pos >= parts.get(part).length) {
                part++;
                pos = 0;
            }
            return part < parts.size();
        }

        int u8() {
            if (!hasMore()) throw new IllegalStateException("record too short");
            return parts.get(part)[pos++] & 0xff;
        }

        int u16() {
            return u8() | u8() << 8;
        }

        int i32() {
            return u16() | u16() << 16;
        }

        void skip(long n) {
            for (long k = 0; k < n && hasMore(); k++) pos++;
        }

        /** 文字：途中で CONTINUE に移るときは、その先頭の書式バイトを読み直す */
        String chars(int cch, boolean wide) {
            var sb = new StringBuilder(cch);
            boolean utf16 = wide;
            while (sb.length() < cch) {
                if (pos >= parts.get(part).length) {
                    if (part + 1 >= parts.size()) throw new IllegalStateException("string too short");
                    part++;
                    pos = 0;
                    utf16 = (u8() & 1) != 0;
                }
                sb.append(utf16 ? (char) u16() : (char) u8());
            }
            return sb.toString();
        }
    }
}
