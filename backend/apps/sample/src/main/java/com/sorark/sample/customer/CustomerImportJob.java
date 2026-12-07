package com.sorark.sample.customer;

import com.sorark.raku.core.csv.CsvReader;
import com.sorark.raku.core.csv.CsvWriter;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.file.FileService;
import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import com.sorark.sample.customer.CustomerDtos.CustomerImportRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerRequest;
import jakarta.validation.Validator;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * 客户导入（CSV）：第 1 行为表头，列为 名称、邮箱、等级、状态、信用额度（与导出相同，之后的列忽略）。
 * 逐行校验并登录，每行单独提交；出错的行写入错误明细文件，不影响其他行。
 */
@Component
class CustomerImportJob implements JobHandler<CustomerImportRequest> {

    static final String TYPE = "customer.import";

    private record Row(int line, List<String> cells) {}

    private record Failure(int line, String message) {}

    private final CustomerService service;
    private final FileService files;
    private final Validator validator;

    CustomerImportJob(CustomerService service, FileService files, Validator validator) {
        this.service = service;
        this.files = files;
        this.validator = validator;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<CustomerImportRequest> paramsType() {
        return CustomerImportRequest.class;
    }

    @Override
    public void run(CustomerImportRequest params, JobContext ctx) {
        var rows = read(params);
        var failures = new ArrayList<Failure>();
        var done = 0;
        for (var row : rows) {
            try {
                service.create(toRequest(row.cells(), ctx));
            } catch (ApiException e) {
                failures.add(new Failure(row.line(), ctx.text(e.code(), e.args())));
            } catch (InvalidRow e) {
                failures.add(new Failure(row.line(), e.getMessage()));
            }
            ctx.progress(++done, rows.size()); // 同时检查取消：已登录的行保留
        }
        ctx.message("job.customerImport.done", rows.size() - failures.size(), failures.size());
        if (!failures.isEmpty()) {
            ctx.writeResult("customer-import-errors.csv", out -> {
                try (var csv = new CsvWriter(out)) {
                    csv.row(ctx.text("job.customerImport.line"), ctx.text("job.customerImport.error"));
                    failures.forEach(f -> csv.row(f.line(), f.message()));
                }
            });
        }
    }

    private List<Row> read(CustomerImportRequest params) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        var content = files.open(params.fileId(), auth);
        var rows = new ArrayList<Row>();
        try (var csv = new CsvReader(content.stream())) {
            csv.next(); // 表头
            List<String> cells;
            while ((cells = csv.next()) != null) rows.add(new Row(csv.lineNumber(), cells));
        }
        return rows;
    }

    private CustomerRequest toRequest(List<String> cells, JobContext ctx) {
        var name = cell(cells, 0);
        var email = cell(cells, 1);
        CustomerLevel level;
        CustomerStatus status;
        BigDecimal creditLimit;
        try {
            level = cell(cells, 2) == null ? null : CustomerLevel.from(cell(cells, 2));
            status = cell(cells, 3) == null ? null : CustomerStatus.from(cell(cells, 3));
        } catch (IllegalArgumentException e) {
            throw new InvalidRow(ctx.text("job.customerImport.invalidCode"));
        }
        try {
            creditLimit = cell(cells, 4) == null
                    ? null
                    : new BigDecimal(cell(cells, 4).replace(",", ""));
        } catch (NumberFormatException e) {
            throw new InvalidRow(ctx.text("job.customerImport.invalidAmount"));
        }
        var request = new CustomerRequest(
                name == null ? "" : name, email == null ? "" : email, level, status, creditLimit, null, null, null);
        var violations = validator.validate(request);
        if (!violations.isEmpty()) {
            throw new InvalidRow(violations.stream()
                    .sorted(Comparator.comparing(v -> v.getPropertyPath().toString()))
                    .map(v -> ctx.text("customer.csv." + v.getPropertyPath()) + ": " + v.getMessage())
                    .collect(Collectors.joining(" / ")));
        }
        return request;
    }

    private static String cell(List<String> cells, int index) {
        if (index >= cells.size()) return null;
        var v = cells.get(index).trim();
        return v.isEmpty() ? null : v;
    }

    /** 该行的内容不正确（信息已翻译） */
    private static class InvalidRow extends RuntimeException {
        InvalidRow(String message) {
            super(message, null, false, false);
        }
    }
}
