package com.sorark.pms.worktime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import com.sorark.raku.system.job.JobService;
import com.sorark.raku.system.job.JobWorker;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 作業時間の未提出通知：一覧からの手動通知（対象・権限）と定時任务。
 * 演示数据（2026-11）：田中（viewer）は承認済み、山本（bp）は未提出、ほかのアカウントのある社員は作業表なし（未提出）。
 */
class WorkTimeReminderApiTest extends ApiTestSupport {

    private static final String NOV = "2026-11";

    @Autowired
    JdbcClient jdbc;

    @Autowired
    JobService jobs;

    @Autowired
    JobWorker worker;

    private List<String> notified() {
        return jdbc.sql("""
                        select u.username from sys.notification n join sys.app_user u on u.id = n.user_id
                        where n.type = 'worktime.unsubmitted' order by u.username""").query(String.class).list();
    }

    private String employeeId(String code) {
        return jdbc.sql("select id from employee where code = :code")
                .param("code", code)
                .query(String.class)
                .single();
    }

    private org.springframework.test.web.servlet.ResultActions remind(String token, String body) throws Exception {
        return mvc.perform(json(post("/api/work-months/remind"), token, body));
    }

    @Test
    void remindsOnlyEmployeesWhoHaveNotSubmitted() throws Exception {
        var keiri = login("keiri", "viewer123");
        var body = body(json(post("/api/work-months/remind"), keiri, "{\"month\":\"%s\"}".formatted(NOV)));
        var count = (int) JsonPath.read(body, "$.count");
        // 承認済みの田中と操作者本人（経理）には送らない
        assertThat(notified())
                .contains("bp", "bucho", "member")
                .doesNotContain("viewer", "keiri")
                .doesNotHaveDuplicates()
                .hasSize(count);

        // 本人の通知：対象月と入力画面へのリンク（本人の言語）
        mvc.perform(get("/api/notifications")
                        .header(HttpHeaders.AUTHORIZATION, login("bp", "viewer123"))
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(jsonPath("$.list[0].title").value("2026-11 の作業時間がまだ提出されていません。入力して提出してください"))
                .andExpect(jsonPath("$.list[0].link").value("/worktime?month=2026-11"));

        // 一覧で選んだ社員だけ
        var bp = employeeId("B0001");
        remind(keiri, "{\"month\":\"%s\",\"employeeIds\":[\"%s\"]}".formatted(NOV, bp))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(1));

        // 提出した（承認中）社員には送らない
        var bpToken = login("bp", "viewer123");
        var mine = body(get("/api/work-months/mine").param("month", NOV).header(HttpHeaders.AUTHORIZATION, bpToken));
        mvc.perform(json(
                        post("/api/work-months/employees/" + bp + "/approval").param("month", NOV),
                        bpToken,
                        "{\"version\":%d}".formatted((int) JsonPath.read(mine, "$.version"))))
                .andExpect(status().isCreated());
        remind(keiri, "{\"month\":\"%s\",\"employeeIds\":[\"%s\"]}".formatted(NOV, bp))
                .andExpect(jsonPath("$.count").value(0));

        // 承認者（部長）も一覧から送れる。部署で絞り込み（該当なしは 0）
        var deptId = jdbc.sql("select dept_id from employee where code = 'E0008'")
                .query(String.class)
                .single();
        remind(login("bucho", "viewer123"), "{\"month\":\"%s\",\"deptId\":\"%s\"}".formatted(NOV, deptId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").isNumber());
    }

    @Test
    void requiresTheListPermissionAndAMonth() throws Exception {
        remind(login("member", "viewer123"), "{\"month\":\"%s\"}".formatted(NOV))
                .andExpect(status().isForbidden());
        remind(adminToken(), "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.month").exists());
        remind(adminToken(), "{\"month\":\"2026-13\"}").andExpect(status().isBadRequest());
        assertThat(notified()).isEmpty();
    }

    @Test
    void theScheduledJobRemindsForTheMonthThatJustEnded() throws Exception {
        // 月の前半は前月、後半（月末）は当月
        assertThat(WorkTimeReminderJob.targetMonth(LocalDate.of(2026, 12, 3))).isEqualTo(YearMonth.of(2026, 11));
        assertThat(WorkTimeReminderJob.targetMonth(LocalDate.of(2026, 11, 30))).isEqualTo(YearMonth.of(2026, 11));
        assertThat(WorkTimeReminderJob.targetMonth(LocalDate.of(2027, 1, 3))).isEqualTo(YearMonth.of(2026, 12));

        var job = jobs.submit(WorkTimeReminderJob.TYPE, null);
        worker.runPending();
        var done = body(get("/api/jobs/" + job.id()).header(HttpHeaders.AUTHORIZATION, adminToken()));
        assertThat((String) JsonPath.read(done, "$.status")).isEqualTo("succeeded");
    }
}
