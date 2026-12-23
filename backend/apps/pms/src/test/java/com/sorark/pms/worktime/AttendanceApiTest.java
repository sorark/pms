package com.sorark.pms.worktime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import com.sorark.pms.leave.LeaveService;
import java.math.BigDecimal;
import java.time.LocalTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 勤怠：会社カレンダー（土日以外の休日）、作業表の標準作業時間・休憩時間帯による勤務 / 残業 / 休日出勤、休暇の入力と年休の付与・残日数。
 * 中村（E0008、member、正社員、2022-04 入社）・山本（B0001、bp）・人事（hr）・総務（sysops）・部長（bucho）。
 */
class AttendanceApiTest extends ApiTestSupport {

    private static final String DEC = "2026-12";

    @Autowired
    JdbcClient jdbc;

    @Autowired
    LeaveService leaves;

    private String employeeId(String code) {
        return jdbc.sql("select id from employee where code = :code")
                .param("code", code)
                .query(String.class)
                .single();
    }

    private static String work(String date, String line, String start, String end, int breakMinutes) {
        return """
                {"date":"%s","category":"order","orderLineId":"%s","startTime":"%s","endTime":"%s","breakMinutes":%d}""".formatted(date, line, start, end, breakMinutes);
    }

    private static String leave(String date, String category) {
        return """
                {"date":"%s","category":"%s"}""".formatted(date, category);
    }

    private org.springframework.test.web.servlet.ResultActions save(
            String token, String employeeId, String extra, String... entries) throws Exception {
        var version = JsonPath.<Integer>read(
                body(get("/api/work-months/employees/" + employeeId)
                        .param("month", DEC)
                        .header(HttpHeaders.AUTHORIZATION, token)),
                "$.version");
        return mvc.perform(json(
                put("/api/work-months/employees/" + employeeId).param("month", DEC),
                token,
                "{\"version\":%d%s,\"entries\":[%s]}".formatted(version, extra, String.join(",", entries))));
    }

    @Test
    void holidaysAreManagedInTheCompanyCalendar() throws Exception {
        var member = login("member", "viewer123");
        var sysops = login("sysops", "viewer123");
        var holidays = body(get("/api/holidays").param("year", "2026").header(HttpHeaders.AUTHORIZATION, member));
        assertThat(JsonPath.<List<String>>read(holidays, "$[?(@.date=='2026-11-03')].name"))
                .containsExactly("文化の日");

        var created = """
                {"date":"2026-08-13","name":"夏季休暇"}""";
        mvc.perform(json(post("/api/holidays"), member, created)).andExpect(status().isForbidden());
        var body = body(json(post("/api/holidays"), sysops, created));
        String id = JsonPath.read(body, "$.id");
        mvc.perform(json(post("/api/holidays"), sysops, created))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.date").exists());
        mvc.perform(json(put("/api/holidays/" + id), sysops, """
                        {"date":"2026-08-14","name":"夏季休暇","version":0}"""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.date").value("2026-08-14"));
        mvc.perform(delete("/api/holidays/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, sysops))
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/holidays/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, sysops))
                .andExpect(status().isNoContent());

        // 作業表にその月の休日が載る（12 月は年末年始）
        mvc.perform(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.holidays[0].date").value("2026-12-29"))
                .andExpect(jsonPath("$.holidays.length()").value(3));
    }

    @Test
    void overtimeAndHolidayWorkAreSeparatedByTheStandardHours() throws Exception {
        var member = login("member", "viewer123");
        var me = employeeId("E0008");
        var wm = body(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, member));
        // 既定は 9:00〜18:00・休憩 12:00〜13:00 のシフト 1 つ
        assertThat(JsonPath.<Integer>read(wm, "$.shifts.length()")).isEqualTo(1);
        assertThat(JsonPath.<String>read(wm, "$.shifts[0].start")).isEqualTo("09:00:00");
        assertThat(JsonPath.<String>read(wm, "$.shifts[0].breaks[0].start")).isEqualTo("12:00:00");
        String line = JsonPath.read(wm, "$.assignments[0].orderLineId");

        // この案件は 18:00〜18:30 も休憩：9:00〜20:00（休憩 90 分）= 9.5 時間、うち標準時間外 2 時間 − 休憩 30 分 = 残業 1.5 時間
        var standard = ",\"shifts\":[{\"start\":\"09:00\",\"end\":\"18:00\","
                + "\"breaks\":[{\"start\":\"18:00\",\"end\":\"18:30\"},{\"start\":\"12:00\",\"end\":\"13:00\"}]}]";
        save(
                        member,
                        me,
                        standard,
                        work("2026-12-01", line, "09:00", "20:00", 90),
                        work("2026-12-02", line, "08:00", "17:00", 60),
                        // 土曜・会社の休日（12/29）は全部が休日出勤
                        work("2026-12-05", line, "10:00", "15:00", 60),
                        work("2026-12-29", line, "10:00", "12:00", 0))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.shifts[0].breaks.length()").value(2))
                .andExpect(jsonPath("$.shifts[0].breaks[0].start").value("12:00:00"))
                .andExpect(jsonPath("$.entries[0].shift").value(0))
                .andExpect(jsonPath("$.entries[0].hours").value("9.50"))
                .andExpect(jsonPath("$.entries[0].overtimeHours").value("1.50"))
                .andExpect(jsonPath("$.entries[1].overtimeHours").value("1.00"))
                .andExpect(jsonPath("$.entries[2].holidayHours").value("4.00"))
                .andExpect(jsonPath("$.entries[2].overtimeHours").value("0.00"))
                .andExpect(jsonPath("$.entries[3].holidayHours").value("2.00"))
                .andExpect(jsonPath("$.totalHours").value("23.50"))
                .andExpect(jsonPath("$.overtimeHours").value("2.50"))
                .andExpect(jsonPath("$.holidayHours").value("6.00"))
                .andExpect(jsonPath("$.regularHours").value("15.00"));

        // 省略すると今の設定のまま
        save(member, me, "", work("2026-12-01", line, "09:00", "20:00", 90))
                .andExpect(jsonPath("$.shifts[0].breaks.length()").value(2))
                .andExpect(jsonPath("$.overtimeHours").value("1.50"));

        // シフト勤務：遅番 13:00〜22:00（休憩 17:00〜18:00）の行は遅番の時間で残業を計算する
        var shifts = ",\"shifts\":[{\"name\":\"早番\",\"start\":\"09:00\",\"end\":\"18:00\","
                + "\"breaks\":[{\"start\":\"12:00\",\"end\":\"13:00\"}]},"
                + "{\"name\":\" 遅番 \",\"start\":\"13:00\",\"end\":\"22:00\","
                + "\"breaks\":[{\"start\":\"17:00\",\"end\":\"18:00\"}]}]";
        var late = """
                {"date":"2026-12-02","category":"order","orderLineId":"%s","startTime":"13:00","endTime":"23:00","breakMinutes":60,"shift":1}""".formatted(line);
        save(member, me, shifts, work("2026-12-01", line, "09:00", "19:00", 60), late)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.shifts.length()").value(2))
                .andExpect(jsonPath("$.shifts[1].name").value("遅番"))
                .andExpect(jsonPath("$.shifts[1].start").value("13:00:00"))
                .andExpect(jsonPath("$.entries[0].shift").value(0))
                .andExpect(jsonPath("$.entries[0].overtimeHours").value("1.00"))
                .andExpect(jsonPath("$.entries[1].shift").value(1))
                .andExpect(jsonPath("$.entries[1].overtimeHours").value("1.00"))
                .andExpect(jsonPath("$.overtimeHours").value("2.00"));

        // 存在しないシフト
        var missing = """
                {"date":"2026-12-02","category":"order","orderLineId":"%s","startTime":"09:00","endTime":"18:00","breakMinutes":60,"shift":2}""".formatted(line);
        save(member, me, "", missing)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['entries[0].shift']").exists());

        // 標準作業時間・休憩時間帯の検査
        save(member, me, ",\"shifts\":[{\"start\":\"18:00\",\"end\":\"09:00\"}]")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['shifts[0].end']").exists());
        save(
                        member,
                        me,
                        ",\"shifts\":[{\"start\":\"09:00\",\"end\":\"18:00\",\"breaks\":"
                                + "[{\"start\":\"12:00\",\"end\":\"13:00\"},{\"start\":\"12:30\",\"end\":\"13:30\"}]}]")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['shifts[0].breaks']").exists());
        // 4 つ以上は不可
        var shift = "{\"start\":\"09:00\",\"end\":\"18:00\"}";
        save(member, me, ",\"shifts\":[" + String.join(",", shift, shift, shift, shift) + "]")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.shifts").exists());
    }

    @Test
    void breakMinutesAndOvertimeFollowTheBreakPeriods() {
        var breaks = List.of(
                new WorkBreak(LocalTime.of(12, 0), LocalTime.of(13, 0)),
                new WorkBreak(LocalTime.of(18, 0), LocalTime.of(18, 30)));
        assertThat(WorkHours.breakMinutes(LocalTime.of(9, 0), LocalTime.of(20, 0), breaks))
                .isEqualTo(90);
        assertThat(WorkHours.breakMinutes(LocalTime.of(13, 0), LocalTime.of(18, 0), breaks))
                .isZero();
        // 休憩を 30 分しか取らなかった（手入力）：差は勤務に寄せ、残業は変わらない
        assertThat(WorkHours.overtimeMinutes(
                        LocalTime.of(9, 0), LocalTime.of(20, 0), 600, LocalTime.of(9, 0), LocalTime.of(18, 0), breaks))
                .isEqualTo(90);
        // 早出 + 残業
        assertThat(WorkHours.overtimeMinutes(
                        LocalTime.of(7, 0),
                        LocalTime.of(19, 0),
                        660,
                        LocalTime.of(9, 0),
                        LocalTime.of(18, 0),
                        List.of()))
                .isEqualTo(180);
    }

    @Test
    void leaveIsEnteredInTheWorkSheetAndDeductedWhenApproved() throws Exception {
        var member = login("member", "viewer123");
        var hr = login("hr", "viewer123");
        var bucho = login("bucho", "viewer123");
        var me = employeeId("E0008");
        // 自動付与は何度動かしても重複しない
        leaves.grantAll();
        assertThat(leaves.grantAll()).isZero();

        var before = body(get("/api/leaves/me").header(HttpHeaders.AUTHORIZATION, member));
        assertThat(JsonPath.<Boolean>read(before, "$.eligible")).isTrue();
        var remaining = new BigDecimal(JsonPath.<String>read(before, "$.balance.remaining"));
        assertThat(remaining).isPositive();
        assertThat(JsonPath.<List<String>>read(before, "$.grants[*].kind")).contains("auto");

        var wm = body(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, member));
        String line = JsonPath.read(wm, "$.assignments[0].orderLineId");
        assertThat(JsonPath.<Boolean>read(wm, "$.leaveAllowed")).isTrue();
        assertThat(JsonPath.<String>read(wm, "$.paidLeave.remaining")).isEqualTo(remaining.toPlainString());

        // 休日に休暇・終日の休暇と作業の併用はできない。半休は作業と併用できる
        save(member, me, "", leave("2026-12-05", "paid_leave"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['entries[0].category']").exists());
        save(member, me, "", leave("2026-12-01", "paid_leave"), work("2026-12-01", line, "13:00", "18:00", 0))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['entries[1].category']").exists());
        save(
                        member,
                        me,
                        "",
                        leave("2026-12-01", "paid_leave"),
                        leave("2026-12-02", "half_paid_leave"),
                        work("2026-12-02", line, "13:00", "18:00", 0),
                        leave("2026-12-03", "absence"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.leaveDays").value("2.5"))
                .andExpect(jsonPath("$.days").value(1))
                .andExpect(jsonPath("$.entries[0].startTime").doesNotExist())
                .andExpect(jsonPath("$.entries[0].hours").value("0.00"))
                .andExpect(jsonPath("$.paidLeave.pending").value("1.5"))
                .andExpect(jsonPath("$.paidLeave.remaining").value(remaining.toPlainString()));

        // 作業表の残日数はその月末時点：11 月の作業表には 12 月の取得が入らない
        String novemberBefore = JsonPath.read(
                body(get("/api/work-months/mine").param("month", "2026-11").header(HttpHeaders.AUTHORIZATION, member)),
                "$.paidLeave.remaining");

        // 承認されると残日数から引かれる（年休 1 + 半休 0.5、欠勤は引かない）
        int version = JsonPath.read(
                body(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, member)),
                "$.version");
        var submitted = body(json(
                post("/api/work-months/employees/" + me + "/approval").param("month", DEC),
                member,
                "{\"version\":%d}".formatted(version)));
        approval(bucho, JsonPath.read(submitted, "$.id"), "approve", null).andExpect(status().isOk());
        mvc.perform(get("/api/leaves/me").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.balance.remaining")
                        .value(remaining.subtract(new BigDecimal("1.5")).toPlainString()))
                .andExpect(jsonPath("$.balance.pending").value("0.0"))
                .andExpect(jsonPath("$.usages.length()").value(2));
        mvc.perform(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.paidLeave.remaining")
                        .value(remaining.subtract(new BigDecimal("1.5")).toPlainString()));
        mvc.perform(get("/api/work-months/mine").param("month", "2026-11").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.paidLeave.remaining").value(novemberBefore));

        // 一覧は人事（leave:view）だけ
        mvc.perform(get("/api/leaves").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        var list = body(get("/api/leaves").param("keyword", "E0008").header(HttpHeaders.AUTHORIZATION, hr));
        assertThat(JsonPath.<String>read(list, "$.list[0].balance.used")).isNotEqualTo("0.0");
        assertThat(JsonPath.<String>read(list, "$.list[0].nextGrantDate")).isNotNull();
        // BP は年休の対象外
        mvc.perform(get("/api/leaves").param("keyword", "B0001").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void hrGrantsAndAdjustsLeave() throws Exception {
        var member = login("member", "viewer123");
        var hr = login("hr", "viewer123");
        var me = employeeId("E0008");
        leaves.grantAll();

        // 手動付与（導入時の残日数など）と削除。自動付与は削除できない
        var grant = """
                {"grantDate":"2026-04-01","days":3,"note":"移行分"}""";
        mvc.perform(json(post("/api/leaves/" + me + "/grants"), member, grant)).andExpect(status().isForbidden());
        mvc.perform(json(post("/api/leaves/" + me + "/grants"), hr, """
                        {"grantDate":"2026-04-01","days":1.2}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.days").exists());
        var detail = body(json(post("/api/leaves/" + me + "/grants"), hr, grant));
        assertThat(JsonPath.<List<String>>read(detail, "$.grants[?(@.kind=='manual')].note"))
                .containsExactly("移行分");
        String manual = JsonPath.<List<String>>read(detail, "$.grants[?(@.kind=='manual')].id")
                .getFirst();
        String auto = JsonPath.<List<String>>read(detail, "$.grants[?(@.kind=='auto' && @.expired==false)].id")
                .getFirst();
        mvc.perform(delete("/api/leaves/grants/" + auto).param("version", "0").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/leaves/grants/" + manual).param("version", "0").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isOk());

        // 有効な付与を全部 0.5 日にすると、付与の数を超える半休は入れられない
        var valid = JsonPath.<List<String>>read(
                body(get("/api/leaves/" + me).header(HttpHeaders.AUTHORIZATION, hr)),
                "$.grants[?(@.expired==false)].id");
        for (var id : valid)
            mvc.perform(json(put("/api/leaves/grants/" + id), hr, """
                            {"grantDate":"2000-01-01","days":0.5,"version":0}""")).andExpect(status().isOk());
        var line = JsonPath.<String>read(
                body(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, member)),
                "$.assignments[0].orderLineId");
        assertThat(line).isNotNull();
        var days = valid.size();
        var entries = new java.util.ArrayList<String>();
        for (int d = 1; entries.size() < days + 1; d++) {
            var date = java.time.LocalDate.of(2026, 12, d);
            if (date.getDayOfWeek().getValue() >= 6) continue;
            entries.add(leave(date.toString(), "half_paid_leave"));
        }
        save(member, me, "", entries.toArray(String[]::new))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['entries[%d].category']".formatted(days))
                        .exists());
        save(member, me, "", entries.subList(0, days).toArray(String[]::new)).andExpect(status().isOk());
        mvc.perform(json(put("/api/leaves/grants/" + valid.getFirst()), hr, """
                        {"grantDate":"2000-01-01","days":40,"version":1}"""))
                .andExpect(status().isOk())
                // 自動付与の付与日は変わらない
                .andExpect(jsonPath("$.grants[?(@.grantDate=='2000-01-01')]").isEmpty());
    }

    /** 社員を登録した時点で、入社日からの自動付与が登録される（定時任务を待たない） */
    @Test
    void autoGrantsAreRegisteredWhenAnEmployeeIsCreated() throws Exception {
        var admin = login("admin", "admin123");
        var created = body(json(post("/api/employees"), admin, """
                {"code":"E9101","type":"regular","name":"年休 太郎","nameKana":"ネンキュウ タロウ","hireDate":"2020-04-01"}"""));
        String id = JsonPath.read(created, "$.id");
        var detail = body(get("/api/leaves/" + id).header(HttpHeaders.AUTHORIZATION, admin));
        // 2020-10-01 から毎年付与、有効（2 年以内）な付与が 2 件ある
        assertThat(JsonPath.<List<String>>read(detail, "$.grants[?(@.kind=='auto' && @.expired==false)].id"))
                .hasSize(2);
        assertThat(JsonPath.<String>read(detail, "$.balance.remaining")).isNotEqualTo("0.0");
    }

    /** 入社前・退職後の日は作業時間を入力できない */
    @Test
    void workTimeIsLimitedToTheEmploymentPeriod() throws Exception {
        var admin = login("admin", "admin123");
        var created = body(json(post("/api/employees"), admin, """
                {"code":"E9102","type":"regular","name":"短期 花子","nameKana":"タンキ ハナコ","hireDate":"2026-12-07","retireDate":"2026-12-18"}"""));
        String id = JsonPath.read(created, "$.id");
        var other = """
                {"date":"%s","category":"other","startTime":"09:00","endTime":"18:00","breakMinutes":60}""";
        for (var date : List.of("2026-12-04", "2026-12-21"))
            save(admin, id, "", other.formatted(date))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("error.worktimeNotEmployed"))
                    .andExpect(jsonPath("$.fieldErrors['entries[0].date']").exists());
        save(admin, id, "", other.formatted("2026-12-07"), other.formatted("2026-12-18"))
                .andExpect(status().isOk());
    }

    @Test
    void onlyEligibleEmployeesCanEnterLeave() throws Exception {
        var bp = login("bp", "viewer123");
        var me = employeeId("B0001");
        var wm = body(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, bp));
        assertThat(JsonPath.<Boolean>read(wm, "$.leaveAllowed")).isFalse();
        assertThat(JsonPath.<Object>read(wm, "$.paidLeave")).isNull();
        save(bp, me, "", leave("2026-12-01", "special_leave"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['entries[0].category']").exists());
        mvc.perform(get("/api/leaves/me").header(HttpHeaders.AUTHORIZATION, bp))
                .andExpect(jsonPath("$.eligible").value(false));
    }
}
