package com.sorark.pms.worktime;

import java.time.LocalTime;
import java.util.List;

/**
 * 作業時間の区分の計算（分）。標準作業時間 [S, E] と休憩時間帯から、一行の作業（開始〜終了、休憩 b 分）の残業を求める：
 * 残業 = 標準作業時間の外の時間 − そのうち休憩時間帯の部分（作業時間を超えない）。手入力で休憩を変えた差は標準作業時間内（勤務）に寄せる。
 * 休日は全部が休日出勤なので、ここでは平日だけを扱う。
 */
final class WorkHours {

    private WorkHours() {}

    /** 休憩時間帯のうち開始〜終了にかかる分（画面の休憩の初期値） */
    static int breakMinutes(LocalTime start, LocalTime end, List<WorkBreak> breaks) {
        return breaks.stream()
                .mapToInt(b -> overlap(start, end, b.start(), b.end()))
                .sum();
    }

    /** 平日の残業（分）。workMinutes は終了 − 開始 − 休憩 */
    static int overtimeMinutes(
            LocalTime start,
            LocalTime end,
            int workMinutes,
            LocalTime standardStart,
            LocalTime standardEnd,
            List<WorkBreak> breaks) {
        var outside = minutes(start, end) - overlap(start, end, standardStart, standardEnd);
        var outsideBreaks = 0;
        for (var b : breaks) {
            var s = max(start, b.start());
            var e = min(end, b.end());
            if (!e.isAfter(s)) continue;
            outsideBreaks += minutes(s, e) - overlap(s, e, standardStart, standardEnd);
        }
        return Math.clamp(outside - outsideBreaks, 0, Math.max(workMinutes, 0));
    }

    static int overlap(LocalTime s1, LocalTime e1, LocalTime s2, LocalTime e2) {
        var s = max(s1, s2);
        var e = min(e1, e2);
        return e.isAfter(s) ? minutes(s, e) : 0;
    }

    private static int minutes(LocalTime s, LocalTime e) {
        return (e.toSecondOfDay() - s.toSecondOfDay()) / 60;
    }

    private static LocalTime max(LocalTime a, LocalTime b) {
        return a.isAfter(b) ? a : b;
    }

    private static LocalTime min(LocalTime a, LocalTime b) {
        return a.isBefore(b) ? a : b;
    }
}
