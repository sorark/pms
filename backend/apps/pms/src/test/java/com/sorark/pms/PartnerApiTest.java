package com.sorark.pms;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/** 取引先・先方担当者（参照は一般社員、編集は事業推進部・総務部・財務経理部・事業部長以上）。 */
class PartnerApiTest extends ApiTestSupport {

    /** 必須項目のみ＋指定した項目（JSON の断片） */
    private static String partner(String extra) {
        return """
                {"name":"株式会社テスト商事","nameKana":"テストショウジ","customer":true,"supplier":false,
                 "status":"active"%s}""".formatted(extra);
    }

    private String idByCode(String code, String token) throws Exception {
        var list = body(get("/api/partners").param("keyword", code).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.read(list, "$.list[0].id");
    }

    @Test
    void listFiltersSortsAndShowsOwner() throws Exception {
        var viewer = login("viewer", "viewer123"); // 一般社員：参照のみ
        mvc.perform(get("/api/partners").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(5))
                .andExpect(jsonPath("$.list[0].code").value("T001"))
                .andExpect(jsonPath("$.list[0].owner.name").value("鈴木 一郎"))
                .andExpect(jsonPath("$.list[0].closingDay").value(31));
        mvc.perform(get("/api/partners").param("type", "supplier").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.list[*].name", contains("株式会社テックパートナーズ", "東都物産株式会社", "有限会社システムワークス")));
        mvc.perform(get("/api/partners").param("status", "stopped").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.list[*].name", contains("株式会社みらいデータ")));
        // 英語名・略称・法人番号でも検索
        mvc.perform(get("/api/partners").param("keyword", "toto").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.list", hasSize(1)));
        mvc.perform(get("/api/partners").param("keyword", "8010401098765").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.list[0].shortName").value("テックパートナーズ"));
        // 自社担当（氏名）でも探せる（AI 筛选里担当者只能通过关键字指定）
        mvc.perform(get("/api/partners").param("keyword", "鈴木").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.list[*].owner.name", everyItem(is("鈴木 一郎"))))
                .andExpect(jsonPath("$.list[*].code", hasItem("T001")));
        mvc.perform(get("/api/partners").param("sort", "nameKana.desc").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.list[0].nameKana").value("ミライデータ"));
        mvc.perform(get("/api/partners").param("type", "x").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isBadRequest());
    }

    @Test
    void createUpdateDeleteWithAutoCodeAndOptimisticLock() throws Exception {
        var bucho = login("bucho", "viewer123"); // 事業部長
        var created = body(json(
                post("/api/partners"),
                bucho,
                partner(",\"postalCode\":\"1000001\",\"invoiceNumber\":\"t4010001234567\"")));
        String id = JsonPath.read(created, "$.id");
        int version = JsonPath.read(created, "$.version");
        mvc.perform(get("/api/partners/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.code").value("T006"))
                .andExpect(jsonPath("$.postalCode").value("100-0001"))
                .andExpect(jsonPath("$.invoiceNumber").value("T4010001234567"))
                .andExpect(jsonPath("$.createdByName").value("鈴木 一郎"));

        var update = partner(",\"supplier\":true,\"closingDay\":20,\"paymentMonth\":1,\"paymentDay\":10,\"version\":"
                        + version)
                .replace("テスト商事", "テスト物産");
        mvc.perform(json(put("/api/partners/" + id), bucho, update))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("株式会社テスト物産"))
                .andExpect(jsonPath("$.code").value("T006"))
                .andExpect(jsonPath("$.supplier").value(true))
                .andExpect(jsonPath("$.version").value(version + 1));
        // 古い version
        mvc.perform(json(put("/api/partners/" + id), bucho, update))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
        mvc.perform(delete("/api/partners/" + id)
                        .param("version", String.valueOf(version))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/partners/" + id)
                        .param("version", String.valueOf(version + 1))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/partners/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNotFound());
        // 次の採番は欠番のまま続く
        mvc.perform(json(post("/api/partners"), bucho, partner("")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.code").value("T007"));
    }

    @Test
    void validatesFieldsAndBusinessRules() throws Exception {
        var keiri = login("keiri", "viewer123"); // 財務経理部
        mvc.perform(json(
                        post("/api/partners"),
                        keiri,
                        partner(",\"nameEn\":\"テスト\",\"corporateNumber\":\"123\",\"invoiceNumber\":\"1234\","
                                        + "\"url\":\"example.com\",\"closingDay\":32")
                                .replace("テストショウジ", "てすと")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.nameKana").value("请用全角片假名、英文字母、数字和空格输入"))
                .andExpect(jsonPath("$.fieldErrors.nameEn").exists())
                .andExpect(jsonPath("$.fieldErrors.corporateNumber").exists())
                .andExpect(jsonPath("$.fieldErrors.invoiceNumber").exists())
                .andExpect(jsonPath("$.fieldErrors.url").exists())
                .andExpect(jsonPath("$.fieldErrors.closingDay").exists());
        var ok = partner("");
        // 区分なし（項目に属さない）
        mvc.perform(json(post("/api/partners"), keiri, ok.replace("\"customer\":true", "\"customer\":false")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.partnerTypeRequired"))
                .andExpect(jsonPath("$.fieldErrors").doesNotExist());
        // 支払条件の一部だけ
        mvc.perform(json(post("/api/partners"), keiri, ok.replace("}", ",\"closingDay\":31,\"paymentDay\":31}")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.paymentMonth").value("締日、支付月、支付日请一起填写"));
        // 法人番号のチェックデジット・重複
        mvc.perform(json(post("/api/partners"), keiri, ok.replace("}", ",\"corporateNumber\":\"5010001234567\"}")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.corporateNumber").value("请输入正确的 13 位法人番号"));
        mvc.perform(json(post("/api/partners"), keiri, ok.replace("}", ",\"corporateNumber\":\"4010001234567\"}")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.corporateNumber").value("该法人番号已登记"));
        // 存在しない自社担当
        mvc.perform(json(
                        post("/api/partners"),
                        keiri,
                        ok.replace("}", ",\"ownerId\":\"00000000-0000-0000-0000-000000000000\"}")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.ownerId").exists());
    }

    @Test
    void permissions() throws Exception {
        mvc.perform(get("/api/partners")).andExpect(status().isUnauthorized());
        var viewer = login("viewer", "viewer123");
        mvc.perform(json(post("/api/partners"), viewer, partner(""))).andExpect(status().isForbidden());
        // 人事部（部長）は参照のみ
        var hr = login("hr", "viewer123");
        mvc.perform(get("/api/partners").header(HttpHeaders.AUTHORIZATION, hr)).andExpect(status().isOk());
        mvc.perform(json(post("/api/partners"), hr, partner(""))).andExpect(status().isForbidden());
        // 総務部は編集可
        var sysops = login("sysops", "viewer123");
        mvc.perform(json(post("/api/partners"), sysops, partner(""))).andExpect(status().isCreated());
        mvc.perform(get("/api/partners/00000000-0000-0000-0000-000000000000").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isNotFound());
    }

    @Test
    void contactsKeepOnePrimaryAndAreDeletedWithThePartner() throws Exception {
        var bucho = login("bucho", "viewer123");
        var id = idByCode("T001", bucho);
        var url = "/api/partners/" + id + "/contacts";
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$[*].name", contains("桜井 一郎", "森 由紀")))
                .andExpect(jsonPath("$[0].primary").value(true));

        // 新しい担当者を主担当にすると、元の主担当は外れる
        var created = body(json(post(url), bucho, """
                {"name":"青木 学","nameKana":"アオキ マナブ","email":"aoki@example.com","primary":true}"""));
        String contactId = JsonPath.read(created, "$.id");
        int version = JsonPath.read(created, "$.version");
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$[*].name", contains("青木 学", "桜井 一郎", "森 由紀")))
                .andExpect(jsonPath("$[?(@.primary==true)]", hasSize(1)));

        mvc.perform(json(put(url + "/" + contactId), bucho, """
                        {"name":"青木 学","email":"bad","primary":false,"version":%d}""".formatted(version)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.email").exists());
        mvc.perform(json(put(url + "/" + contactId), bucho, """
                        {"name":"青木 学","title":"課長","primary":false,"version":%d}""".formatted(version)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("課長"))
                .andExpect(jsonPath("$.version").value(version + 1));
        mvc.perform(delete(url + "/" + contactId)
                        .param("version", String.valueOf(version))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict());
        // 他の取引先の担当者としては扱えない
        var other = idByCode("T002", bucho);
        mvc.perform(delete("/api/partners/" + other + "/contacts/" + contactId)
                        .param("version", String.valueOf(version + 1))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNotFound());
        mvc.perform(delete(url + "/" + contactId)
                        .param("version", String.valueOf(version + 1))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNoContent());

        // 参照のみの人は担当者を追加できない
        mvc.perform(json(post(url), login("viewer", "viewer123"), "{\"name\":\"x\",\"primary\":false}"))
                .andExpect(status().isForbidden());

        // 取引先を削除すると担当者も見えなくなる
        deleteOrdersOf(id);
        int pv = JsonPath.read(body(get("/api/partners/" + id).header(HttpHeaders.AUTHORIZATION, bucho)), "$.version");
        mvc.perform(delete("/api/partners/" + id)
                        .param("version", String.valueOf(pv))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNoContent());
        mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, bucho)).andExpect(status().isNotFound());
    }

    @Test
    void employeeOptionsForOwnerSelection() throws Exception {
        var viewer = login("viewer", "viewer123"); // 社員の参照権限がなくても選べる
        mvc.perform(get("/api/employees/options").param("keyword", "鈴木").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].code").value("E0003"))
                .andExpect(jsonPath("$[0].name").value("鈴木 一郎"));
        // 退職者は検索に出ないが、ID 指定では取れる（表示用）
        mvc.perform(get("/api/employees/options").param("keyword", "E0011").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$", hasSize(0)));
        var hr = login("hr", "viewer123");
        var retired = body(get("/api/employees").param("keyword", "E0011").header(HttpHeaders.AUTHORIZATION, hr));
        mvc.perform(get("/api/employees/options")
                        .param("ids", JsonPath.<String>read(retired, "$.list[0].id"))
                        .header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$[0].code", startsWith("E0011")));
    }

    @Test
    void employeeCompanyMustBeASupplierAndBlocksDeletion() throws Exception {
        var hr = login("hr", "viewer123");
        var bucho = login("bucho", "viewer123");
        var tech = idByCode("T002", bucho);
        var sakura = idByCode("T001", bucho); // 顧客のみ

        // 社員の所属会社は取引先のコード・名称で返す。取引先で絞り込める
        mvc.perform(get("/api/employees")
                        .param("partnerId", tech)
                        .param("sort", "code.asc")
                        .header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(jsonPath("$.list[*].code", contains("B0001", "B0002")))
                .andExpect(jsonPath("$.list[0].partnerCode").isNotEmpty())
                .andExpect(jsonPath("$.list[0].partnerName").value("株式会社テックパートナーズ"));

        // 顧客だけの取引先は所属会社にできない
        var b1 = body(get("/api/employees").param("keyword", "B0001").header(HttpHeaders.AUTHORIZATION, hr));
        String b1Id = JsonPath.read(b1, "$.list[0].id");
        var employee = body(get("/api/employees/" + b1Id).header(HttpHeaders.AUTHORIZATION, hr));
        var request = employee.replaceAll("\"partnerId\":\"[^\"]+\"", "\"partnerId\":\"" + sakura + "\"");
        mvc.perform(json(put("/api/employees/" + b1Id), hr, request))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.partnerId").value("只能选择协力会社"));

        // 所属社員がいる取引先は削除できず、協力会社の区分も外せない
        var detail = body(get("/api/partners/" + tech).header(HttpHeaders.AUTHORIZATION, bucho));
        int version = JsonPath.read(detail, "$.version");
        mvc.perform(delete("/api/partners/" + tech)
                        .param("version", String.valueOf(version))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.partnerInUse"));
        mvc.perform(json(
                        put("/api/partners/" + tech),
                        bucho,
                        detail.replace("\"customer\":false", "\"customer\":true")
                                .replace("\"supplier\":true", "\"supplier\":false")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.supplier").exists());
    }

    @Test
    void partnerOptionsForCompanySelection() throws Exception {
        var member = login("member", "viewer123"); // 一覧の権限に関係なく選べる
        mvc.perform(get("/api/partners/options").param("type", "supplier").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].code", contains("T005", "T002", "T003")));
        mvc.perform(get("/api/partners/options").param("keyword", "システム").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$[*].name", contains("株式会社さくらシステムズ", "有限会社システムワークス")));
        // 取引停止は検索に出ないが、ID 指定では取れる
        mvc.perform(get("/api/partners/options").param("keyword", "みらい").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$", hasSize(0)));
        var stopped = idByCode("T004", member);
        mvc.perform(get("/api/partners/options").param("ids", stopped).header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$[0].code").value("T004"));
    }
}
