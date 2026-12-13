package com.sorark.pms.calendar;

/** 祝日 CSV の取得元（既定は内閣府の公開 CSV。テストでは差し替える） */
public interface HolidaySource {

    /** CSV の内容（文字コードはそのまま） */
    byte[] fetch();
}
