package com.sorark.pms;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/** 金融機関・支店マスタの検索（振込口座の入力欄の選択肢）。 */
class BankApiTest extends ApiTestSupport {

    @Test
    void searchesBanksByCodeNameKanaAndRomaji() throws Exception {
        var token = login("viewer", "viewer123"); // ログインのみで可
        // キーワードなし：コード順に最大 50 件
        mvc.perform(get("/api/banks").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(50)))
                .andExpect(jsonPath("$[0].code").value("0001"))
                .andExpect(jsonPath("$[0].name").value("みずほ銀行"))
                .andExpect(jsonPath("$[0].kana").value("ミズホ"));
        // コードの完全一致が先頭
        mvc.perform(get("/api/banks").param("keyword", "0005").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$[0].name").value("三菱ＵＦＪ銀行"));
        // 名称（全角英字）を半角小文字で、平仮名（小書き）でカナを、ローマ字で
        mvc.perform(get("/api/banks").param("keyword", "ufj").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$[*].code", hasItem("0005")));
        mvc.perform(get("/api/banks").param("keyword", "ゆうちょ").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$[0].code").value("9900"));
        mvc.perform(get("/api/banks").param("keyword", "Mizuho").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$[*].code", hasItem("0001")));
        // 信用金庫など（元データの名称）
        mvc.perform(get("/api/banks").param("keyword", "1001").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$[0].name").value("北海道信金"));
        // ワイルドカードは文字として扱う
        mvc.perform(get("/api/banks").param("keyword", "%").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$", hasSize(50)));
        mvc.perform(get("/api/banks").param("keyword", "存在しない銀行").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void searchesBranchesOfTheBank() throws Exception {
        var token = login("viewer", "viewer123");
        mvc.perform(get("/api/banks/0005/branches").param("keyword", "しぶや").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].code", hasItem("135")));
        mvc.perform(get("/api/banks/0001/branches").param("keyword", "001").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$[0].name").value("東京営業部"));
        // 他の金融機関の支店は含まない
        mvc.perform(get("/api/banks/9999/branches").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void requiresLogin() throws Exception {
        mvc.perform(get("/api/banks")).andExpect(status().isUnauthorized());
    }
}
