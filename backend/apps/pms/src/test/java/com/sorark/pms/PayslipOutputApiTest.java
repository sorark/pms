package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.employee.BankAccountDtos.BankAccountRequest;
import com.sorark.pms.employee.BankAccountType;
import com.sorark.pms.employee.EmployeeBankAccount;
import com.sorark.pms.employee.EmployeeBankAccountRepository;
import com.sorark.raku.system.job.JobWorker;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 給与第 3 段階：明細書 PDF、確定で本人へ通知・本人の明細、CSV 出力、給与振込の全銀データ。
 * viewer = E0005 田中 健太（2026-11 の給与計算は演示数据で下書き）
 */
class PayslipOutputApiTest extends ApiTestSupport {

    @Autowired
    private JobWorker worker;

    @Autowired
    private EmployeeBankAccountRepository accounts;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @Autowired
    private JdbcClient jdbc;

    @Test
    void pdfAndOwnPayslipsAfterConfirm() throws Exception {
        var hr = login("hr", "viewer123");
        var viewer = login("viewer", "viewer123");
        var runId = runId(hr);
        var detail = body(get("/api/payroll/runs/" + runId).header(HttpHeaders.AUTHORIZATION, hr));
        String mine = JsonPath.<List<String>>read(detail, "$.payslips[?(@.code == 'E0005')].id")
                .getFirst();
        String other = JsonPath.<List<String>>read(detail, "$.payslips[?(@.code == 'E0001')].id")
                .getFirst();

        // 人事は下書きでも PDF を開ける（透かし入り）。本人は人事の URL を使えない
        var pdf = mvc.perform(get("/api/payroll/runs/" + runId + "/payslips/" + mine + "/pdf")
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .contentType(MediaType.APPLICATION_PDF))
                .andReturn()
                .getResponse();
        assertThat(new String(pdf.getContentAsByteArray(), 0, 5, StandardCharsets.US_ASCII))
                .isEqualTo("%PDF-");
        assertThat(pdf.getHeader(HttpHeaders.CONTENT_DISPOSITION)).contains("2026-11_E0005");
        mvc.perform(get("/api/payroll/runs/" + runId + "/payslips/" + mine + "/pdf")
                        .header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isForbidden());

        // 確定前は本人に見えない
        mvc.perform(get("/api/payroll/my").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/api/payroll/my/" + mine).header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isNotFound());

        // 確定 → 本人に通知
        confirm(hr, runId);
        mvc.perform(get("/api/notifications")
                        .header(HttpHeaders.AUTHORIZATION, viewer)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(jsonPath("$.list[0].title").value("2026-11 勤務分の給与明細（支給日 2026-12-25）を公開しました"))
                .andExpect(jsonPath("$.list[0].link").value("/payslips"));

        mvc.perform(get("/api/payroll/my").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(mine))
                .andExpect(jsonPath("$[0].month").value("2026-11"))
                .andExpect(jsonPath("$[0].payDate").value("2026-12-25"));
        mvc.perform(get("/api/payroll/my/" + mine).header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("E0005"))
                .andExpect(jsonPath("$.warnings.length()").value(0));
        mvc.perform(get("/api/payroll/my/" + mine + "/pdf").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk());
        // 他人の明細は見えない
        mvc.perform(get("/api/payroll/my/" + other).header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/payroll/my/" + other + "/pdf").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isNotFound());
    }

    @Test
    void exportsCsv() throws Exception {
        var hr = login("hr", "viewer123");
        var job = body(post("/api/payroll/runs/" + runId(hr) + "/export")
                .header(HttpHeaders.AUTHORIZATION, hr)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"));
        String id = JsonPath.read(job, "$.id");
        worker.runPending();
        var done = body(get("/api/jobs/" + id).header(HttpHeaders.AUTHORIZATION, hr));
        assertThat((String) JsonPath.read(done, "$.status")).isEqualTo("succeeded");
        assertThat((String) JsonPath.read(done, "$.resultFile.name")).isEqualTo("payroll-202611.csv");
        String fileId = JsonPath.read(done, "$.resultFile.id");
        var csv = new String(
                        mvc.perform(get("/api/files/" + fileId + "/content").header(HttpHeaders.AUTHORIZATION, hr))
                                .andReturn()
                                .getResponse()
                                .getContentAsByteArray(),
                        StandardCharsets.UTF_8)
                .replace("﻿", "");
        var lines = csv.strip().split("\r\n");
        assertThat(lines[0])
                .startsWith("社員コード,氏名,作業時間,残業時間,休日出勤時間,欠勤日数,基本給,")
                .contains("総支給額,課税対象額,健康保険,")
                .endsWith("控除合計,差引支給額");
        assertThat(lines).anySatisfy(l -> assertThat(l).startsWith("E0005,田中 健太,"));
    }

    /**
     * 本番と同じく事務外・別スレッドで任务を実行する（他のテストはテストの事務の中で runPending するので、延迟加载の誤りが見えない）。演示数据の給与計算（確定済みのデータ）を使い、
     * 作った任务と結果ファイルは最後に削除する
     */
    @Test
    void exportsCsvOutsideTransaction() throws Exception {
        var hr = login("hr", "viewer123");
        var runId = runId(hr);
        var outside = new TransactionTemplate(transactionManager);
        outside.setPropagationBehavior(TransactionDefinition.PROPAGATION_NOT_SUPPORTED);
        outside.executeWithoutResult(status -> {
            String jobId = null;
            try {
                var job = body(post("/api/payroll/runs/" + runId + "/export").header(HttpHeaders.AUTHORIZATION, hr));
                jobId = JsonPath.read(job, "$.id");
                // 别的线程执行：与本番一样没有绑定的 EntityManager（NOT_SUPPORTED 的范围内 Spring 仍会保持一个，延迟加载会成功）
                var pool = java.util.concurrent.Executors.newSingleThreadExecutor();
                try {
                    pool.submit(worker::runPending).get();
                } finally {
                    pool.shutdown();
                }
                var row = jdbc.sql("select status, error_message from sys.job where id = :id")
                        .param("id", UUID.fromString(jobId))
                        .query((rs, i) ->
                                List.of(rs.getString("status"), String.valueOf(rs.getString("error_message"))))
                        .single();
                assertThat(row.get(0)).as(row.get(1)).isEqualTo("SUCCEEDED");
            } catch (Exception e) {
                throw new IllegalStateException(e);
            } finally {
                if (jobId != null) {
                    var id = UUID.fromString(jobId);
                    var file = jdbc.sql("select result_file_id from sys.job where id = :id")
                            .param("id", id)
                            .query(UUID.class)
                            .optional();
                    jdbc.sql("delete from sys.job where id = :id")
                            .param("id", id)
                            .update();
                    file.ifPresent(f -> jdbc.sql("delete from sys.file_object where id = :id")
                            .param("id", f)
                            .update());
                }
            }
        });
    }

    @Test
    void salaryTransferData() throws Exception {
        var hr = login("hr", "viewer123");
        var admin = login("admin", "admin123");
        var runId = runId(hr);
        var url = "/api/payroll/runs/" + runId + "/zengin";
        // 口座を見られない人事は出力できない。確定前は出力できない
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, hr)).andExpect(status().isForbidden());
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.payrollRunNotConfirmed"));
        confirm(hr, runId);
        // 振込口座のない社員がいるとエラー
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.zenginAccountMissing"));

        var detail = body(get("/api/payroll/runs/" + runId).header(HttpHeaders.AUTHORIZATION, hr));
        List<String> employeeIds = JsonPath.read(detail, "$.payslips[*].employeeId");
        for (var id : employeeIds) {
            var employeeId = UUID.fromString(id);
            if (accounts.findByEmployeeId(employeeId).isEmpty())
                accounts.save(new EmployeeBankAccount(
                        employeeId,
                        new BankAccountRequest(
                                        "0001",
                                        "みずほ銀行",
                                        "001",
                                        "東京営業部",
                                        BankAccountType.ORDINARY,
                                        "7654321",
                                        "テスト タロウ",
                                        null)
                                .normalized()));
        }
        var response = mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse();
        assertThat(response.getHeader(HttpHeaders.CONTENT_DISPOSITION)).contains("zengin-salary-20261225.txt");
        var lines = new String(response.getContentAsByteArray(), Charset.forName("Shift_JIS")).split("\r\n");
        // ヘッダー（種別 21 = 総合振込、取組日 = 支給日）・社員ごとのデータ・トレーラー・エンド
        assertThat(lines)
                .hasSize(employeeIds.size() + 3)
                .allSatisfy(l -> assertThat(l).hasSize(120));
        assertThat(lines[0].substring(0, 3)).isEqualTo("121");
        assertThat(lines[0].substring(54, 58)).isEqualTo("1225");
    }

    private String runId(String auth) throws Exception {
        var list = body(get("/api/payroll/runs").header(HttpHeaders.AUTHORIZATION, auth));
        return JsonPath.read(list, "$.list[0].id");
    }

    private void confirm(String auth, String runId) throws Exception {
        var run = body(get("/api/payroll/runs/" + runId).header(HttpHeaders.AUTHORIZATION, auth));
        mvc.perform(json(
                        post("/api/payroll/runs/" + runId + "/confirm"),
                        auth,
                        "{\"version\":" + JsonPath.read(run, "$.run.version") + "}"))
                .andExpect(status().isOk());
    }
}
