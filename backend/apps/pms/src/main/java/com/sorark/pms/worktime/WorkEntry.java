package com.sorark.pms.worktime;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/**
 * 作業時間の明細（集合表 work_entry の一行）。時間は Service で計算した値：hours = 終了 − 開始 − 休憩、
 * overtimeHours = 適用するシフトの標準作業時間の外の作業（休日は 0）、holidayHours = 休日（土日・会社の休日）の作業。休暇の行は時刻なし・0。
 */
@Embeddable
public record WorkEntry(
        @Column(name = "work_date", nullable = false) LocalDate date,

        @Enumerated(EnumType.STRING) @Column(nullable = false, length = 20)
        WorkCategory category,
        /** 受注明細（sales_order_line.line_id）。区分が ORDER のときだけ */
        UUID orderLineId,
        /** プロジェクト。区分が INTERNAL（社内プロジェクト）・PROPOSAL（顧客のプロジェクト）のときだけ */
        UUID projectId,

        LocalTime startTime,
        LocalTime endTime,
        @Column(nullable = false) int breakMinutes,
        @Column(nullable = false, precision = 5, scale = 2) BigDecimal hours,
        @Column(nullable = false, precision = 5, scale = 2) BigDecimal overtimeHours,
        @Column(nullable = false, precision = 5, scale = 2) BigDecimal holidayHours,
        @Column(length = 200) String note,
        /** 適用するシフト（作業表のシフト表の番号、0 始まり）。残業・休憩はこのシフトで計算する */
        @Column(name = "shift_no", nullable = false) int shift) {}
