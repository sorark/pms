package com.sorark.pms.employee;

import java.util.UUID;

/** 社員を登録・変更した（同じ事務の中で同步に通知される。年休の自動付与など、入社日・区分・退職日に依存するデータの更新に使う） */
public record EmployeeChanged(UUID employeeId) {}
