package com.sorark.pms.yearend;

import static com.sorark.pms.pdf.PdfDocument.MM;

import com.sorark.pms.pdf.PdfDocument;
import com.sorark.pms.pdf.PdfFonts;
import java.time.LocalDate;
import java.time.chrono.JapaneseDate;
import java.time.format.TextStyle;
import java.time.temporal.ChronoField;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * 給与所得の源泉徴収票（受給者交付用）の PDF。A4 縦に 1 人 1 ページ、国税庁の様式の欄の並びに沿って枠を描く（従たる給与の欄は使わないので省く）。
 * 給与計算の確定前のページには透かし「未確定」
 */
@Component
class WithholdingSlipPdfRenderer {

    private static final float MARGIN = 12 * MM;
    private static final float LABEL = 6f;
    private static final float LINE = 0.5f;
    private static final float BOLD_LINE = 1.1f;

    private final PdfFonts fonts;

    WithholdingSlipPdfRenderer(PdfFonts fonts) {
        this.fonts = fonts;
    }

    byte[] render(List<WithholdingSlip> slips) {
        try (var pdf = new PdfDocument(fonts, MARGIN)) {
            pdf.noPageNumbers();
            for (int i = 0; i < slips.size(); i++) {
                if (i > 0) pdf.pageBreak();
                var slip = slips.get(i);
                new Page(pdf, slip).draw();
                if (!slip.confirmed()) pdf.watermarkThisPage("未確定");
            }
            return pdf.finish(null);
        }
    }

    /** 和暦：令和8 */
    static String era(LocalDate date) {
        var jd = JapaneseDate.from(date);
        return jd.getEra().getDisplayName(TextStyle.FULL, Locale.JAPAN) + jd.get(ChronoField.YEAR_OF_ERA);
    }

    private static final class Page {

        private final PdfDocument pdf;
        private final WithholdingSlip s;
        private final float x0;
        /** 次の段の上端 */
        private float top;

        Page(PdfDocument pdf, WithholdingSlip slip) {
            this.pdf = pdf;
            this.s = slip;
            this.x0 = pdf.left();
            this.top = pdf.y();
        }

        void draw() {
            title();
            var frameTop = top;
            recipient();
            amounts();
            family();
            deductions();
            remarks();
            insurance();
            spouse();
            dependents();
            self();
            payer();
            pdf.box(x0, top, 186 * MM, frameTop - top, BOLD_LINE);
            footer();
        }

        // ---------------------------------------------------------------- 各段

        private void title() {
            var size = 14f;
            pdf.textCenter(era(LocalDate.of(s.year(), 12, 31)) + "年分　給与所得の源泉徴収票", x0 + 93 * MM, top - size, true, size);
            if (!s.confirmed()) pdf.text("未確定（給与計算の確定前の内容です）", x0, top - size - 5 * MM, false, 8f);
            top -= size + 8 * MM;
        }

        /** 支払を受ける者：住所又は居所・受給者番号・フリガナ・役職名・氏名 */
        private void recipient() {
            var h = 22 * MM;
            vertical("支払を受ける者", 0, 8, top, h);
            cell(8, 100, top, h);
            label("住所又は居所", 8, top);
            var addr = new StringBuilder();
            if (s.postalCode() != null && !s.postalCode().isBlank())
                addr.append("〒").append(s.postalCode());
            var y = top - 7 * MM;
            if (!addr.isEmpty()) {
                pdf.text(addr.toString(), at(10), y, false, 8.5f);
                y -= 4.5f * MM;
            }
            for (var line : pdf.wrap(s.address(), false, 9.5f, 96 * MM)) {
                if (y < top - h + 1.5f * MM) break;
                pdf.text(line, at(10), y, false, 9.5f);
                y -= 4.5f * MM;
            }
            cell(108, 78, top, h);
            label("（受給者番号）" + nz(s.employeeCode()), 108, top);
            pdf.text("（役職名）" + nz(s.position()), at(146), top - 2.6f * MM, false, LABEL);
            pdf.text("（フリガナ）" + nz(s.nameKana()), at(109), top - 7 * MM, false, 7.5f);
            pdf.text("氏名", at(109), top - 15 * MM, false, LABEL);
            fit(s.name(), 116, 66, top - 15.5f * MM, true, 13f);
            top -= h;
        }

        /** 種別・支払金額・給与所得控除後の金額・所得控除の額の合計額・源泉徴収税額 */
        private void amounts() {
            var head = 7 * MM;
            var value = 10 * MM;
            String[] labels = {"種別", "支払金額", "給与所得控除後の金額\n（調整控除後）", "所得控除の額の合計額", "源泉徴収税額"};
            float[] w = {30, 39, 39, 39, 39};
            Long[] values = {null, s.payment(), s.adjustedIncome(), s.deductionTotal(), s.tax()};
            var x = 0f;
            for (int i = 0; i < labels.length; i++) {
                cell(x, w[i], top, head);
                centerLines(labels[i], x, w[i], top, head, LABEL);
                cell(x, w[i], top - head, value);
                if (i == 0) center("給料", x, w[i], top - head, value, 10f);
                else {
                    small("内", x, top - head);
                    smallRight("円", x + w[i], top - head);
                    moneyOrZero(values[i], x + w[i], top - head - value + 2.5f * MM, 11f);
                }
                x += w[i];
            }
            top -= head + value;
        }

        /** 控除対象配偶者の有無等・配偶者（特別）控除の額・扶養親族等の数・16 歳未満・障害者・非居住者の数 */
        private void family() {
            var h1 = 8 * MM;
            var h2 = 5 * MM;
            var hv = 8 * MM;
            var all = h1 + h2;
            // 列：有 老人 | 控除額 | 特定 老人内 老人 その他 特親 | 16歳未満 | 特別内 特別 その他 | 非居住者
            float[] w = {11, 9, 32, 14, 10, 10, 14, 14, 20, 11, 11, 11, 19};
            var xs = offsets(w);
            group("（源泉）控除\n対象配偶者\nの有無等", xs[0], w[0] + w[1], top, h1);
            sub("有", xs[0], w[0], top - h1, h2);
            sub("老人", xs[1], w[1], top - h1, h2);
            group("配偶者（特別）\n控除の額", xs[2], w[2], top, all);
            group("控除対象扶養親族の数\n（配偶者を除く。）", xs[3], w[3] + w[4] + w[5] + w[6] + w[7], top, h1);
            sub("特定", xs[3], w[3], top - h1, h2);
            sub("老人", xs[4], w[4] + w[5], top - h1, h2);
            sub("その他", xs[6], w[6], top - h1, h2);
            sub("特親", xs[7], w[7], top - h1, h2);
            group("16歳未満\n扶養親族\nの数", xs[8], w[8], top, all);
            group("障害者の数\n（本人を除く。）", xs[9], w[9] + w[10] + w[11], top, h1);
            sub("特別", xs[9], w[9] + w[10], top - h1, h2);
            sub("その他", xs[11], w[11], top - h1, h2);
            group("非居住者\nである\n親族の数", xs[12], w[12], top, all);

            var vt = top - all;
            for (int i = 0; i < w.length; i++) cell(xs[i], w[i], vt, hv);
            if (s.spouse()) center("○", xs[0], w[0], vt, hv, 10f);
            if (s.spouseElderly()) center("○", xs[1], w[1], vt, hv, 10f);
            smallRight("円", xs[2] + w[2], vt);
            money(s.spouseDeduction(), xs[2] + w[2], vt - hv + 2 * MM, 10f);
            count(s.specific(), xs[3], w[3], vt, hv, false);
            count(s.elderlyCohabiting(), xs[4], w[4], vt, hv, true);
            count(s.elderly(), xs[5], w[5], vt, hv, false);
            count(s.otherDependents(), xs[6], w[6], vt, hv, false);
            count(s.specificRelatives(), xs[7], w[7], vt, hv, false);
            count(s.under16(), xs[8], w[8], vt, hv, false);
            count(s.specialDisabledCohabiting(), xs[9], w[9], vt, hv, true);
            count(s.specialDisabled(), xs[10], w[10], vt, hv, false);
            count(s.otherDisabled(), xs[11], w[11], vt, hv, false);
            count(s.nonResidents(), xs[12], w[12], vt, hv, false);
            top -= all + hv;
        }

        /** 社会保険料等・生命保険料・地震保険料・住宅借入金等特別控除の額 */
        private void deductions() {
            var head = 6 * MM;
            var value = 9 * MM;
            String[] labels = {"社会保険料等の金額", "生命保険料の控除額", "地震保険料の控除額", "住宅借入金等特別控除の額"};
            Long[] values = {s.socialInsurance(), s.lifeInsurance(), s.earthquakeInsurance(), s.housingLoanCredit()};
            var w = 46.5f;
            for (int i = 0; i < labels.length; i++) {
                var x = i * w;
                cell(x, w, top, head);
                centerLines(labels[i], x, w, top, head, LABEL);
                cell(x, w, top - head, value);
                smallRight("円", x + w, top - head);
                if (i == 0) {
                    var inner = s.smallBusiness() == null || s.smallBusiness() == 0
                            ? "内"
                            : "内 " + String.format("%,d", s.smallBusiness());
                    small(inner, x, top - head);
                }
                money(values[i], x + w, top - head - value + 2.2f * MM, 10.5f);
            }
            top -= head + value;
        }

        /** 摘要 */
        private void remarks() {
            var h = 22 * MM;
            cell(0, 186, top, h);
            label("（摘要）", 0, top);
            var y = top - 7 * MM;
            for (var r : s.remarks())
                for (var line : pdf.wrap(r, false, 8.5f, 180 * MM)) {
                    if (y < top - h + 1.5f * MM) break;
                    pdf.text(line, at(3), y, false, 8.5f);
                    y -= 4 * MM;
                }
            top -= h;
        }

        /** 生命保険料の金額の内訳・国民年金保険料等・旧長期損害保険料・基礎控除・所得金額調整控除・特定親族特別控除・住宅借入金等特別控除可能額 */
        private void insurance() {
            var h = 9 * MM;
            group("生命保険料の\n金額の内訳", 0, 18, top, h);
            String[] l1 = {"新生命保険料\nの金額", "旧生命保険料\nの金額", "介護医療保険料\nの金額", "新個人年金保険料\nの金額", "旧個人年金保険料\nの金額"};
            Long[] v1 = {
                s.lifeNewGeneral(), s.lifeOldGeneral(), s.lifeCareMedical(), s.lifeNewPension(), s.lifeOldPension()
            };
            labeled(l1, v1, 18, 33.6f, top, h);
            top -= h;
            String[] l2 = {"国民年金保険料等\nの金額", "旧長期損害保険料\nの金額", "基礎控除の額", "所得金額\n調整控除額", "特定親族\n特別控除の額", "住宅借入金等\n特別控除可能額"
            };
            Long[] v2 = {
                null,
                s.oldLongTerm(),
                s.basic(),
                s.incomeAdjustment(),
                s.specificRelativeDeduction(),
                s.housingLoanAvailable()
            };
            labeled(l2, v2, 0, 31, top, h);
            top -= h;
        }

        /** （源泉・特別）控除対象配偶者・配偶者の合計所得 */
        private void spouse() {
            var h = 10 * MM;
            group("（源泉・特別）\n控除対象配偶者", 0, 18, top, h);
            person(s.spouseName(), 18, 100, 14, top, h);
            cell(132, 24, top, h);
            centerLines("配偶者の\n合計所得", 132, 24, top, h, LABEL);
            cell(156, 30, top, h);
            smallRight("円", 186, top);
            moneyOrZero(s.spouseIncome(), 186, top - h + 2.5f * MM, 10f);
            top -= h;
        }

        /** 控除対象扶養親族（左）と 16 歳未満の扶養親族（右）、各 4 人 */
        private void dependents() {
            var h = 9 * MM;
            vertical("控除対象扶養親族", 0, 10, top, 4 * h);
            vertical("16歳未満の扶養親族", 93, 10, top, 4 * h);
            for (int i = 0; i < 4; i++) {
                var t = top - i * h;
                cell(10, 6, t, h);
                center(String.valueOf(i + 1), 10, 6, t, h, 8f);
                person(i < s.dependents().size() ? s.dependents().get(i) : null, 16, 63, 14, t, h);
                cell(103, 6, t, h);
                center(String.valueOf(i + 1), 103, 6, t, h, 8f);
                person(i < s.children().size() ? s.children().get(i) : null, 109, 63, 14, t, h);
            }
            top -= 4 * h;
        }

        /** 未成年者〜勤労学生・中途就・退職・受給者生年月日 */
        private void self() {
            var h1 = 5 * MM;
            var h2 = 5 * MM;
            var hv = 7 * MM;
            var all = h1 + h2;
            float[] w = {10, 10, 10, 10, 10, 10, 10, 10, 10, 11, 10, 10, 9, 8, 8, 12, 10, 9, 9};
            var xs = offsets(w);
            String[] single = {"未成年者", "外国人", "死亡\n退職", "災害者", "乙欄"};
            for (int i = 0; i < single.length; i++) group(single[i], xs[i], w[i], top, all);
            group("本人が障害者", xs[5], w[5] + w[6], top, h1);
            sub("特別", xs[5], w[5], top - h1, h2);
            sub("その他", xs[6], w[6], top - h1, h2);
            group("寡婦", xs[7], w[7], top, all);
            group("ひとり親", xs[8], w[8], top, all);
            group("勤労学生", xs[9], w[9], top, all);
            group("中途就・退職", xs[10], w[10] + w[11] + w[12] + w[13] + w[14], top, h1);
            String[] mid = {"就職", "退職", "年", "月", "日"};
            for (int i = 0; i < mid.length; i++) sub(mid[i], xs[10 + i], w[10 + i], top - h1, h2);
            group("受給者生年月日", xs[15], w[15] + w[16] + w[17] + w[18], top, h1);
            String[] birth = {"元号", "年", "月", "日"};
            for (int i = 0; i < birth.length; i++) sub(birth[i], xs[15 + i], w[15 + i], top - h1, h2);

            var vt = top - all;
            for (int i = 0; i < w.length; i++) cell(xs[i], w[i], vt, hv);
            mark(s.minor(), xs[0], w[0], vt, hv);
            mark(s.otsu(), xs[4], w[4], vt, hv);
            var disability = s.selfDisability();
            mark(disability == Disability.SPECIAL || disability == Disability.SPECIAL_COHABITING, xs[5], w[5], vt, hv);
            mark(disability == Disability.GENERAL, xs[6], w[6], vt, hv);
            mark(s.widow() == WidowStatus.WIDOW, xs[7], w[7], vt, hv);
            mark(s.widow() == WidowStatus.SINGLE_PARENT, xs[8], w[8], vt, hv);
            mark(s.workingStudent(), xs[9], w[9], vt, hv);
            var date = s.retired() != null ? s.retired() : s.hired();
            if (date != null) {
                mark(s.retired() == null, xs[10], w[10], vt, hv);
                mark(s.retired() != null, xs[11], w[11], vt, hv);
                var jd = JapaneseDate.from(date);
                center(String.valueOf(jd.get(ChronoField.YEAR_OF_ERA)), xs[12], w[12], vt, hv, 9f);
                center(String.valueOf(date.getMonthValue()), xs[13], w[13], vt, hv, 9f);
                center(String.valueOf(date.getDayOfMonth()), xs[14], w[14], vt, hv, 9f);
            }
            if (s.birthDate() != null) {
                var jd = JapaneseDate.from(s.birthDate());
                center(jd.getEra().getDisplayName(TextStyle.FULL, Locale.JAPAN), xs[15], w[15], vt, hv, 9f);
                center(String.valueOf(jd.get(ChronoField.YEAR_OF_ERA)), xs[16], w[16], vt, hv, 9f);
                center(String.valueOf(s.birthDate().getMonthValue()), xs[17], w[17], vt, hv, 9f);
                center(String.valueOf(s.birthDate().getDayOfMonth()), xs[18], w[18], vt, hv, 9f);
            }
            top -= all + hv;
        }

        /** 支払者：住所（居所）又は所在地・氏名又は名称・電話 */
        private void payer() {
            var h = 9 * MM;
            vertical("支払者", 0, 8, top, 2 * h);
            cell(8, 30, top, h);
            centerLines("住所（居所）\n又は所在地", 8, 30, top, h, LABEL);
            cell(38, 148, top, h);
            fit(s.payerAddress(), 40, 144, top - h + 3 * MM, false, 9.5f);
            var t = top - h;
            cell(8, 30, t, h);
            centerLines("氏名又は名称", 8, 30, t, h, LABEL);
            cell(38, 100, t, h);
            fit(s.payerName(), 40, 96, t - h + 3 * MM, false, 10.5f);
            cell(138, 12, t, h);
            centerLines("（電話）", 138, 12, t, h, LABEL);
            cell(150, 36, t, h);
            fit(s.payerPhone(), 152, 32, t - h + 3 * MM, false, 9.5f);
            top -= 2 * h;
        }

        private void footer() {
            pdf.text("（受給者交付用）", x0, top - 4 * MM, false, 8f);
            pdf.textRight("マイナンバー・法人番号は記載していません", x0 + 186 * MM, top - 4 * MM, false, 7f);
        }

        // ---------------------------------------------------------------- 描画の部品（x・幅は mm、上端 t は pt）

        private float at(float xmm) {
            return x0 + xmm * MM;
        }

        private static float[] offsets(float[] w) {
            var xs = new float[w.length];
            var x = 0f;
            for (int i = 0; i < w.length; i++) {
                xs[i] = x;
                x += w[i];
            }
            return xs;
        }

        private void cell(float x, float w, float t, float h) {
            pdf.box(at(x), t - h, w * MM, h, LINE);
        }

        /** 欄名（左上の小さな文字） */
        private void label(String text, float x, float t) {
            pdf.text(text, at(x + 1), t - 2.6f * MM, false, LABEL);
        }

        private void small(String text, float x, float t) {
            pdf.text(text, at(x + 0.8f), t - 2.4f * MM, false, 5.5f);
        }

        private void smallRight(String text, float xRight, float t) {
            pdf.textRight(text, at(xRight - 0.8f), t - 2.4f * MM, false, 5.5f);
        }

        /** 枠の中央に（改行で複数行） */
        private void centerLines(String text, float x, float w, float t, float h, float size) {
            var lines = text.split("\n");
            var lh = size * 1.25f;
            var y = t - h / 2 + lh * lines.length / 2 - size * 0.95f;
            for (var line : lines) {
                pdf.textCenter(line, at(x + w / 2), y, false, size);
                y -= lh;
            }
        }

        private void center(String text, float x, float w, float t, float h, float size) {
            pdf.textCenter(text, at(x + w / 2), t - h / 2 - size * 0.35f, false, size);
        }

        /** 見出しの枠（薄い灰色） */
        private void group(String text, float x, float w, float t, float h) {
            pdf.fill(at(x), t - h, w * MM, h, 0.94f);
            cell(x, w, t, h);
            centerLines(text, x, w, t, h, LABEL);
        }

        private void sub(String text, float x, float w, float t, float h) {
            group(text, x, w, t, h);
        }

        /** 縦書きの欄名（1 文字ずつ縦に並べる） */
        private void vertical(String text, float x, float w, float t, float h) {
            pdf.fill(at(x), t - h, w * MM, h, 0.94f);
            cell(x, w, t, h);
            // 1 文字ずつ（数字の続きは 1 つにまとめる：「16」）
            var chars = new java.util.ArrayList<String>();
            var m = java.util.regex.Pattern.compile("\\d+|.").matcher(text);
            while (m.find()) chars.add(m.group());
            var size = Math.min(7f, (h - 2 * MM) / chars.size() / 1.15f);
            var lh = size * 1.15f;
            var y = t - h / 2 + lh * chars.size() / 2 - size * 0.9f;
            for (var c : chars) {
                pdf.textCenter(c, at(x + w / 2), y, false, size);
                y -= lh;
            }
        }

        /** 欄名つきの金額欄を横に並べる */
        private void labeled(String[] labels, Long[] values, float x, float w, float t, float h) {
            for (int i = 0; i < labels.length; i++) {
                var cx = x + i * w;
                cell(cx, w, t, h);
                var lines = labels[i].split("\n");
                for (int j = 0; j < lines.length; j++)
                    pdf.text(lines[j], at(cx + 0.8f), t - (2.3f + j * 2.2f) * MM, false, 5.5f);
                smallRight("円", cx + w, t);
                money(values[i], cx + w, t - h + 1.8f * MM, 9.5f);
            }
        }

        /** 氏名欄：フリガナ（上）・氏名・区分 */
        private void person(WithholdingSlip.Person p, float x, float w, float catW, float t, float h) {
            cell(x, w, t, h);
            cell(x + w, catW, t, h);
            pdf.text("（フリガナ）", at(x + 0.8f), t - 2.3f * MM, false, 5f);
            pdf.text("氏名", at(x + 0.8f), t - h + 1.8f * MM, false, 5f);
            pdf.text("区分", at(x + w + 0.8f), t - 2.3f * MM, false, 5f);
            if (p == null) return;
            if (p.nameKana() != null) fit(p.nameKana(), x + 10, w - 11, t - 2.6f * MM, false, 7f);
            fit(p.name(), x + 6, w - 7, t - h + 1.8f * MM, false, 10f);
            if (p.category() != null) center(p.category(), x + w, catW, t - 1.5f * MM, h - 1.5f * MM, 9f);
        }

        private void count(int n, float x, float w, float t, float h, boolean inner) {
            if (inner) small("内", x, t);
            smallRight("人", x + w, t);
            if (n > 0) pdf.textRight(String.valueOf(n), at(x + w - 1.5f), t - h + 2 * MM, false, 10f);
        }

        private void mark(boolean on, float x, float w, float t, float h) {
            if (on) center("○", x, w, t, h, 10f);
        }

        /** 金額（0 は空欄。支払金額・源泉徴収税額など 0 も記載する欄は {@link #moneyOrZero}） */
        private void money(Long value, float xRight, float baseline, float size) {
            if (value == null || value == 0) return;
            moneyOrZero(value, xRight, baseline, size);
        }

        private void moneyOrZero(Long value, float xRight, float baseline, float size) {
            if (value == null) return;
            pdf.textRight(String.format("%,d", value), at(xRight - 1.5f), baseline, false, size);
        }

        /** 幅に収まるよう文字を小さくする（最小 5pt） */
        private void fit(String text, float x, float w, float baseline, boolean bold, float size) {
            if (text == null || text.isBlank()) return;
            var sz = size;
            while (sz > 5f && pdf.textWidth(text, bold, sz) > w * MM) sz -= 0.5f;
            pdf.text(text, at(x), baseline, bold, sz);
        }

        private static String nz(String s) {
            return s == null ? "" : s;
        }
    }
}
