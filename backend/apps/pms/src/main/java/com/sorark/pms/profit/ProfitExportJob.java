package com.sorark.pms.profit;

import com.sorark.pms.profit.ProfitDtos.ProfitAmounts;
import com.sorark.pms.profit.ProfitDtos.ProfitQuery;
import com.sorark.raku.core.csv.CsvWriter;
import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

/** 月度粗利の CSV：月別の推移、部署別 / 受注別、通貨ごとの合計を 1 ファイルに（1 列目が区分） */
@Component
class ProfitExportJob implements JobHandler<ProfitQuery> {

    static final String TYPE = "profit.export";

    private final ProfitService service;

    ProfitExportJob(ProfitService service) {
        this.service = service;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<ProfitQuery> paramsType() {
        return ProfitQuery.class;
    }

    @Override
    public void run(ProfitQuery params, JobContext ctx) {
        var s = service.summary(params);
        var fileName = "profits-" + s.from().replace("-", "") + "-" + s.to().replace("-", "") + ".csv";
        ctx.writeResult(fileName, out -> {
            try (var csv = new CsvWriter(out)) {
                csv.row(
                        ctx.text("profit.csv.kind"),
                        ctx.text("profit.csv.key"),
                        ctx.text("profit.csv.name"),
                        ctx.text("profit.csv.currency"),
                        ctx.text("profit.csv.sales"),
                        ctx.text("profit.csv.cost"),
                        ctx.text("profit.csv.profit"),
                        ctx.text("profit.csv.rate"));
                for (var m : s.months())
                    csv.row(values(
                            ctx.text("profit.csv.month"),
                            m.month(),
                            null,
                            m.currency().getCurrencyCode(),
                            m.amounts()));
                var kind = ctx.text("profit.csv." + s.groupBy());
                for (var r : s.rows())
                    csv.row(values(
                            kind,
                            r.code() == null ? ctx.text("profit.csv.none") : r.code(),
                            r.name(),
                            r.currency().getCurrencyCode(),
                            r.amounts()));
                for (var t : s.totals())
                    csv.row(values(
                            ctx.text("profit.csv.total"),
                            s.from() + "〜" + s.to(),
                            null,
                            t.currency().getCurrencyCode(),
                            t.amounts()));
            }
        });
        ctx.message("job.profitExport.done", s.from(), s.to());
    }

    private static String[] values(String kind, String key, String name, String currency, ProfitAmounts a) {
        var list = new ArrayList<String>(List.of(kind, key));
        list.add(name);
        list.add(currency);
        list.add(plain(a.sales()));
        list.add(plain(a.cost()));
        list.add(plain(a.profit()));
        list.add(a.rate() == null ? null : plain(a.rate()));
        return list.toArray(String[]::new);
    }

    private static String plain(BigDecimal v) {
        return v.toPlainString();
    }
}
