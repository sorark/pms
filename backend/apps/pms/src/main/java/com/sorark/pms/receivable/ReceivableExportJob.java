package com.sorark.pms.receivable;

import com.sorark.raku.core.csv.CsvWriter;
import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import java.math.BigDecimal;
import org.springframework.stereotype.Component;

/** 売掛金残高の CSV（取引先・通貨ごと、最後に通貨ごとの合計行）。基準日は実行した日 */
@Component
class ReceivableExportJob implements JobHandler<Void> {

    static final String TYPE = "receivable.export";

    private final ReceivableService service;

    ReceivableExportJob(ReceivableService service) {
        this.service = service;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<Void> paramsType() {
        return Void.class;
    }

    @Override
    public void run(Void params, JobContext ctx) {
        var summary = service.summary();
        var fileName = "receivables-" + summary.asOf().toString().replace("-", "") + ".csv";
        ctx.writeResult(fileName, out -> {
            try (var csv = new CsvWriter(out)) {
                csv.row(
                        ctx.text("receivable.csv.partnerCode"),
                        ctx.text("receivable.csv.partnerName"),
                        ctx.text("receivable.csv.currency"),
                        ctx.text("receivable.csv.invoiceCount"),
                        ctx.text("receivable.csv.oldestDueDate"),
                        ctx.text("receivable.csv.notDue"),
                        ctx.text("receivable.csv.overdue30"),
                        ctx.text("receivable.csv.overdue60"),
                        ctx.text("receivable.csv.overdueOver60"),
                        ctx.text("receivable.csv.total"));
                for (var r : summary.rows()) {
                    var a = r.aging();
                    csv.row(
                            r.partnerCode(),
                            r.partnerName(),
                            r.currency().getCurrencyCode(),
                            String.valueOf(r.invoiceCount()),
                            r.oldestDueDate().toString(),
                            plain(a.notDue()),
                            plain(a.overdue30()),
                            plain(a.overdue60()),
                            plain(a.overdueOver60()),
                            plain(a.total()));
                }
                for (var t : summary.totals()) {
                    var a = t.aging();
                    csv.row(
                            ctx.text("receivable.csv.totalRow"),
                            null,
                            t.currency().getCurrencyCode(),
                            String.valueOf(t.invoiceCount()),
                            null,
                            plain(a.notDue()),
                            plain(a.overdue30()),
                            plain(a.overdue60()),
                            plain(a.overdueOver60()),
                            plain(a.total()));
                }
            }
        });
        ctx.message(
                "job.receivableExport.done",
                summary.rows().size(),
                summary.asOf().toString());
    }

    private static String plain(BigDecimal v) {
        return v.toPlainString();
    }
}
