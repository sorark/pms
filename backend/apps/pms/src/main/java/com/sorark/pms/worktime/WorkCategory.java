package com.sorark.pms.worktime;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.math.BigDecimal;
import java.util.Locale;

/**
 * 作業区分：受注明細の作業 / プロジェクト作業 / 待機 / 研修 / 社内開発 / 提案 / その他、と休暇（年休 / 半休 / 特別休暇 / 欠勤。時刻なし・作業時間 0）。
 * 数据库存大写，接口用小写。
 */
public enum WorkCategory {
    ORDER,
    /** 受注明細を選ばない顧客プロジェクトの作業（受注前の作業、受注に紐づかない作業など） */
    PROJECT,
    STANDBY,
    TRAINING,
    INTERNAL,
    /** 提案・見積・プリセールス（顧客のプロジェクトを指定） */
    PROPOSAL,
    OTHER,
    PAID_LEAVE,
    HALF_PAID_LEAVE,
    SPECIAL_LEAVE,
    ABSENCE;

    private static final BigDecimal HALF = new BigDecimal("0.5");

    /** プロジェクトを指定する区分（社内開発は社内プロジェクト、プロジェクト作業・提案は顧客のプロジェクト） */
    public boolean needsProject() {
        return this == PROJECT || this == INTERNAL || this == PROPOSAL;
    }

    /** 休暇（時刻を入力しない） */
    public boolean isLeave() {
        return ordinal() >= PAID_LEAVE.ordinal();
    }

    /** 一日を休む休暇（その日に作業・他の休暇と併用できない）。半休は半日なので作業と併用できる */
    public boolean isFullDayLeave() {
        return isLeave() && this != HALF_PAID_LEAVE;
    }

    /** 休暇の日数（半休は 0.5） */
    public BigDecimal leaveDays() {
        return !isLeave() ? BigDecimal.ZERO : this == HALF_PAID_LEAVE ? HALF : BigDecimal.ONE;
    }

    /** 年休から差し引く日数（年休 1・半休 0.5、他は 0） */
    public BigDecimal paidLeaveDays() {
        return this == PAID_LEAVE || this == HALF_PAID_LEAVE ? leaveDays() : BigDecimal.ZERO;
    }

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static WorkCategory from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
