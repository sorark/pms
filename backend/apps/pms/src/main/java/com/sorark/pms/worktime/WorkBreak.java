package com.sorark.pms.worktime;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.time.LocalTime;

/** 作業表の休憩時間帯（集合表 work_month_break の一行）。この時間帯の作業は作業時間に含めない */
@Embeddable
public record WorkBreak(
        @Column(name = "start_time", nullable = false) LocalTime start,
        @Column(name = "end_time", nullable = false) LocalTime end) {}
