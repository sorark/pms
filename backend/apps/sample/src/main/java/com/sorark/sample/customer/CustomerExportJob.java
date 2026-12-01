package com.sorark.sample.customer;

import com.sorark.raku.core.csv.CsvWriter;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import com.sorark.sample.customer.CustomerDtos.CustomerExportRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerQuery;
import java.time.Clock;
import java.time.format.DateTimeFormatter;
import org.springframework.stereotype.Component;

/** 客户导出（CSV）：按列表的筛选条件，分页读取后写入结果文件。 */
@Component
class CustomerExportJob implements JobHandler<CustomerExportRequest> {

    static final String TYPE = "customer.export";
    private static final int BATCH = 100;

    private final CustomerService service;
    private final RakuSystemProperties properties;
    private final Clock clock;

    CustomerExportJob(CustomerService service, RakuSystemProperties properties, Clock clock) {
        this.service = service;
        this.properties = properties;
        this.clock = clock;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<CustomerExportRequest> paramsType() {
        return CustomerExportRequest.class;
    }

    @Override
    public void run(CustomerExportRequest query, JobContext ctx) {
        var zone = properties.zone();
        var time = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss").withZone(zone);
        var fileName = "customers-"
                + DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss").withZone(zone).format(clock.instant()) + ".csv";
        var exported = new long[1];
        ctx.writeResult(fileName, out -> {
            try (var csv = new CsvWriter(out)) {
                csv.row(CustomerCsv.headers(ctx));
                var done = 0L;
                for (var page = 1; ; page++) {
                    var result = service.list(new CustomerQuery(
                            page, BATCH, query.keyword(), query.level(), query.status(), "createdAt.asc"));
                    for (var c : result.list()) {
                        csv.row(
                                c.name(),
                                c.email(),
                                c.level().value(),
                                c.status().value(),
                                c.creditLimit() == null
                                        ? null
                                        : Money.scaled(c.creditLimit(), c.currency())
                                                .toPlainString(),
                                c.currency().getCurrencyCode(),
                                time.format(c.updatedAt()),
                                c.updatedByName());
                    }
                    done += result.list().size();
                    exported[0] = done;
                    ctx.progress(done, result.total());
                    if (result.list().size() < BATCH) break;
                }
            }
        });
        ctx.message("job.customerExport.done", exported[0]);
    }
}
