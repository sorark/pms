package com.sorark.pms;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/** 社員の振込口座（権限 employee:bank、本人への通知）。 */
class BankAccountApiTest extends ApiTestSupport {

    private static final String ACCOUNT = """
            {"bankCode":"0001","bankName":"みずほ銀行","branchCode":"001","branchName":"東京営業部",
             "accountType":"ordinary","accountNumber":"%s","accountHolder":"%s"%s}""";

    @Autowired
    JdbcClient jdbc;

    private String account(String number, String holder, String extra) {
        return ACCOUNT.formatted(number, holder, extra);
    }

    private String employeeId(String code, String token) throws Exception {
        var list = body(get("/api/employees?keyword=" + code).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.read(list, "$.list[0].id");
    }

    private String url(String id) {
        return "/api/employees/" + id + "/bank-account";
    }

    @Test
    void onlyBankPermissionCanSeeAccountsAndEmployeeApiDoesNotIncludeThem() throws Exception {
        var keiri = login("keiri", "viewer123");
        var viewer = login("viewer", "viewer123");
        var id = employeeId("E0001", keiri);

        mvc.perform(get(url(id)).header(HttpHeaders.AUTHORIZATION, viewer)).andExpect(status().isForbidden());
        // 人事担当は社員情報のみ（口座は財務経理部の経理担当）
        var hrOnly = login("hr", "viewer123");
        mvc.perform(get(url(id)).header(HttpHeaders.AUTHORIZATION, hrOnly)).andExpect(status().isForbidden());
        mvc.perform(get(url(id)).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bankCode").value("0001"))
                .andExpect(jsonPath("$.accountNumber").value("1234560"))
                .andExpect(jsonPath("$.accountHolder").value("ヤマダ タロウ"));
        // 社員の詳細には口座を含めない
        mvc.perform(get("/api/employees/" + id).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.bankCode").doesNotExist())
                .andExpect(jsonPath("$.accountNumber").doesNotExist());
    }

    @Test
    void registerChangeAndDeleteWithOptimisticLock() throws Exception {
        var keiri = login("keiri", "viewer123");
        var id = employeeId("E0007", keiri);
        mvc.perform(get(url(id)).header(HttpHeaders.AUTHORIZATION, keiri)).andExpect(status().isNoContent());

        // 登録：口座番号は 7 桁に、名義の平仮名・半角カナ・全角空白は全角カタカナ・半角空白に
        var created = body(put(url(id))
                .header(HttpHeaders.AUTHORIZATION, keiri)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                .contentType("application/json")
                .content(account("123", "すずき　ｲﾁﾛｳ", "")));
        mvc.perform(get(url(id)).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.accountNumber").value("0000123"))
                .andExpect(jsonPath("$.accountHolder").value("スズキ イチロウ"))
                .andExpect(jsonPath("$.accountType").value("ordinary"))
                .andExpect(jsonPath("$.updatedByName").value("加藤 由美"));
        int version = JsonPath.read(created, "$.version");

        // 他の人が先に登録していた（version なし）
        mvc.perform(json(put(url(id)), keiri, account("1", "スズキ イチロウ", ""))).andExpect(status().isConflict());
        mvc.perform(json(put(url(id)), keiri, account("7654321", "スズキ イチロウ", ",\"version\":" + version)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountNumber").value("7654321"))
                .andExpect(jsonPath("$.version").value(version + 1));
        // 古い version
        mvc.perform(json(put(url(id)), keiri, account("1111111", "スズキ イチロウ", ",\"version\":" + version)))
                .andExpect(status().isConflict());

        mvc.perform(delete(url(id)).param("version", String.valueOf(version)).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isConflict());
        mvc.perform(delete(url(id))
                        .param("version", String.valueOf(version + 1))
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNoContent());
        mvc.perform(get(url(id)).header(HttpHeaders.AUTHORIZATION, keiri)).andExpect(status().isNoContent());
        // 削除後に再登録できる（部分ユニークインデックス）
        mvc.perform(json(put(url(id)), keiri, account("1", "スズキ イチロウ", ""))).andExpect(status().isOk());
    }

    @Test
    void bankAndBranchNamesAreTakenFromTheMaster() throws Exception {
        var keiri = login("keiri", "viewer123");
        var id = employeeId("E0007", keiri);
        mvc.perform(json(
                        put(url(id)),
                        keiri,
                        account("1", "スズキ", "").replace("みずほ銀行", "ミズホ").replace("東京営業部", "x")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bankName").value("みずほ銀行"))
                .andExpect(jsonPath("$.branchName").value("東京営業部"));
    }

    @Test
    void validatesCodesNumberAndHolder() throws Exception {
        var keiri = login("keiri", "viewer123");
        var id = employeeId("E0007", keiri);
        mvc.perform(json(
                        put(url(id)),
                        keiri,
                        ACCOUNT.replace("\"0001\"", "\"12\"")
                                .replace("\"001\"", "\"1\"")
                                .formatted("12345678", "スズキ", "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.bankCode").value("请输入 4 位金融机构代码"))
                .andExpect(jsonPath("$.fieldErrors.branchCode").exists())
                .andExpect(jsonPath("$.fieldErrors.accountNumber").exists());
        // マスタにない金融機関・支店
        mvc.perform(json(put(url(id)), keiri, account("1", "スズキ", "").replace("\"0001\"", "\"0002\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.bankCode").value("该金融机构代码不存在"));
        mvc.perform(json(put(url(id)), keiri, account("1", "スズキ", "").replace("\"001\"", "\"999\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.branchCode").value("所选金融机构没有该支店"));
        // 漢字は使えない
        mvc.perform(json(put(url(id)), keiri, account("1", "鈴木 一郎", "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.accountHolder").exists());
    }

    @Test
    void notifiesTheEmployeeWhenSomeoneElseChangesTheAccount() throws Exception {
        var keiri = login("keiri", "viewer123");
        var viewer = login("viewer", "viewer123"); // E0005 にログインユーザー viewer が紐付いている
        var id = employeeId("E0005", keiri);
        int version = JsonPath.read(body(get(url(id)).header(HttpHeaders.AUTHORIZATION, keiri)), "$.version");

        mvc.perform(json(put(url(id)), keiri, account("1", "タナカ ケンタ", ",\"version\":" + version)))
                .andExpect(status().isOk());

        mvc.perform(get("/api/notifications")
                        .header(HttpHeaders.AUTHORIZATION, viewer)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].title").value("加藤 由美 さんがあなたの振込口座を変更しました。心当たりがない場合は管理者に連絡してください。"));
        // メールも送る（システムタスク）
        mvc.perform(get("/api/notifications/unread-count").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.count").value(0));
        org.assertj.core.api.Assertions.assertThat(
                        jdbc.sql("select count(*) from sys.job where type = 'raku.mail' and created_by is null")
                                .query(Long.class)
                                .single())
                .isEqualTo(1);
    }

    /** 振込口座は正社員・契約社員だけ。BP・個人事業主は取引先の口座に支払う */
    @Test
    void partnersAndFreelancersCannotHaveBankAccounts() throws Exception {
        var keiri = login("keiri", "viewer123");
        var bp = employeeId("B0001", keiri);
        mvc.perform(json(put(url(bp)), keiri, account("1234567", "ヤマモト ナオキ", "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.bankAccountNotEligible"));
    }
}
