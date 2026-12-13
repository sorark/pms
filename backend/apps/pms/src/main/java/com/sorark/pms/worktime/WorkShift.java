package com.sorark.pms.worktime;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;

/**
 * 作業表のシフト（集合表 work_month_shift の一行）：標準作業時間（この時間外の作業が残業）と休憩時間帯（2 つまで）。
 * シフト出勤の案件では作業表に 3 つまで登録し、明細ごとに適用するシフトを選ぶ
 */
@Embeddable
public record WorkShift(
        @Column(length = 20) String name,
        @Column(name = "start_time", nullable = false) LocalTime start,
        @Column(name = "end_time", nullable = false) LocalTime end,
        LocalTime break1Start,
        LocalTime break1End,
        LocalTime break2Start,
        LocalTime break2End) {

    /** 1 シフトの休憩時間帯の上限 */
    public static final int MAX_BREAKS = 2;

    public static WorkShift of(String name, LocalTime start, LocalTime end, List<WorkBreak> breaks) {
        var b1 = breaks.size() > 0 ? breaks.get(0) : null;
        var b2 = breaks.size() > 1 ? breaks.get(1) : null;
        return new WorkShift(
                name,
                start,
                end,
                b1 == null ? null : b1.start(),
                b1 == null ? null : b1.end(),
                b2 == null ? null : b2.start(),
                b2 == null ? null : b2.end());
    }

    /** 休憩時間帯（開始の順） */
    public List<WorkBreak> breakList() {
        var list = new ArrayList<WorkBreak>();
        if (break1Start != null) list.add(new WorkBreak(break1Start, break1End));
        if (break2Start != null) list.add(new WorkBreak(break2Start, break2End));
        return list;
    }
}
