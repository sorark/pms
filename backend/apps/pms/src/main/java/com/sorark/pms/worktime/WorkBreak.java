package com.sorark.pms.worktime;

import java.time.LocalTime;

/** 休憩時間帯（シフトごとに 2 つまで）。この時間帯の作業は作業時間に含めない */
public record WorkBreak(LocalTime start, LocalTime end) {}
