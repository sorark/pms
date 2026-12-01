package com.sorark.sample.customer;

import com.sorark.raku.system.job.JobContext;
import java.util.List;

/** 客户 CSV 的列（导出与导入共用前 5 列：名称、邮箱、等级、状态、信用额度）。 */
final class CustomerCsv {

    private CustomerCsv() {}

    static List<String> headers(JobContext ctx) {
        return List.of(
                ctx.text("customer.csv.name"),
                ctx.text("customer.csv.email"),
                ctx.text("customer.csv.level"),
                ctx.text("customer.csv.status"),
                ctx.text("customer.csv.creditLimit"),
                ctx.text("customer.csv.currency"),
                ctx.text("customer.csv.updatedAt"),
                ctx.text("customer.csv.updatedBy"));
    }
}
