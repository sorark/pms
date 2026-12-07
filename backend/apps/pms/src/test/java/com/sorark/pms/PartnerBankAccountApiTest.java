package com.sorark.pms;

import static org.hamcrest.Matchers.endsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/** 取引先の振込口座（権限 partner:bank、協力会社のみ、他の口座担当への通知）。 */
class PartnerBankAccountApiTest extends ApiTestSupport {

    private static final String ACCOUNT = """
            {"bankCode":"0009","bankName":"x","branchCode":"220","branchName":"x",
             "accountType":"checking","accountNumber":"%s","accountHolder":"%s"%s}""";

    private String partnerId(String code, String token) throws Exception {
        var list = body(get("/api/partners").param("keyword", code).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.read(list, "$.list[0].id");
    }

    private static String url(String id) {
        return "/api/partners/" + id + "/bank-account";
    }

    @Test
    void onlyBankPermissionCanSeeAccounts() throws Exception {
        var keiri = login("keiri", "viewer123"); // 財務経理部：経理担当
        var bucho = login("bucho", "viewer123"); // 取引先の編集はできるが口座は見られない
        var tech = partnerId("T00002", keiri);
        mvc.perform(get(url(tech)).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bankName").value("三菱ＵＦＪ銀行"))
                .andExpect(jsonPath("$.accountType").value("checking"))
                .andExpect(jsonPath("$.accountHolder").value("カ)テツクパートナーズ"));
        mvc.perform(get(url(tech)).header(HttpHeaders.AUTHORIZATION, bucho)).andExpect(status().isForbidden());
        // 取引先の詳細には口座を含めない
        mvc.perform(get("/api/partners/" + tech).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.accountNumber").doesNotExist());
    }

    @Test
    void registerChangeDeleteAndNotifyOtherBankStaff() throws Exception {
        var keiri = login("keiri", "viewer123");
        var admin = adminToken();
        var works = partnerId("T00005", keiri);
        mvc.perform(get(url(works)).header(HttpHeaders.AUTHORIZATION, keiri)).andExpect(status().isNoContent());

        // 管理者が登録すると経理担当に通知される（名称はマスタから）
        var created = body(json(put(url(works)), admin, ACCOUNT.formatted("12", "ﾕ)ｼｽﾃﾑﾜｰｸｽ", "")));
        mvc.perform(get(url(works)).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.bankName").value("三井住友銀行"))
                .andExpect(jsonPath("$.branchName").value("神田駅前"))
                .andExpect(jsonPath("$.accountNumber").value("0000012"))
                .andExpect(jsonPath("$.accountHolder").value("ユ)システムワークス"));
        mvc.perform(get("/api/notifications")
                        .header(HttpHeaders.AUTHORIZATION, keiri)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].title", endsWith(" さんが取引先「有限会社システムワークス」の振込口座を登録しました")))
                .andExpect(jsonPath("$.list[0].link").value("/partners/" + works));

        int version = JsonPath.read(created, "$.version");
        mvc.perform(json(put(url(works)), keiri, ACCOUNT.formatted("1", "ﾕ)ｼｽﾃﾑﾜｰｸｽ", "")))
                .andExpect(status().isConflict());
        mvc.perform(json(put(url(works)), keiri, ACCOUNT.formatted("7", "ﾕ)ｼｽﾃﾑﾜｰｸｽ", ",\"version\":" + version)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(version + 1));
        mvc.perform(delete(url(works))
                        .param("version", String.valueOf(version))
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isConflict());
        mvc.perform(delete(url(works))
                        .param("version", String.valueOf(version + 1))
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNoContent());
        mvc.perform(get(url(works)).header(HttpHeaders.AUTHORIZATION, keiri)).andExpect(status().isNoContent());
    }

    @Test
    void onlySuppliersCanHaveAnAccount() throws Exception {
        var keiri = login("keiri", "viewer123");
        var sakura = partnerId("T00001", keiri); // 顧客のみ
        mvc.perform(json(put(url(sakura)), keiri, ACCOUNT.formatted("1", "サクラ", "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.partnerNotSupplier"));
        mvc.perform(json(put(url(sakura)), keiri, ACCOUNT.formatted("1", "桜", "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.accountHolder").exists());
    }

    @Test
    void deletingThePartnerDeletesTheAccount() throws Exception {
        var keiri = login("keiri", "viewer123");
        var toto = partnerId("T00003", keiri); // 社員の所属会社ではない協力会社
        mvc.perform(json(put(url(toto)), keiri, ACCOUNT.formatted("1", "トウトブツサン", "")))
                .andExpect(status().isOk());
        deleteOrdersOf(toto); // 受注がある取引先は削除できない
        int version =
                JsonPath.read(body(get("/api/partners/" + toto).header(HttpHeaders.AUTHORIZATION, keiri)), "$.version");
        mvc.perform(delete("/api/partners/" + toto)
                        .param("version", String.valueOf(version))
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNoContent());
        mvc.perform(get(url(toto)).header(HttpHeaders.AUTHORIZATION, keiri)).andExpect(status().isNotFound());
    }
}
