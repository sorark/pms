package com.sorark.pms.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import com.sorark.raku.core.error.ApiException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;

/** 祝日の取り込み：内閣府の CSV（替身）・アップロードした CSV から今年以降の祝日と年末年始を登録する */
@Import(HolidayImportApiTest.StubSourceConfig.class)
class HolidayImportApiTest extends ApiTestSupport {

    /** 内閣府の CSV と同じ形式（Shift_JIS、見出し付き） */
    static final String CSV = """
            国民の祝日・休日月日,国民の祝日・休日名称
            2000/1/1,元日
            2027/1/1,元日
            2027/11/23,勤労感謝の日
            2028/1/1,元日
            2028/1/10,成人の日
            2028/3/20,春分の日
            2028/11/23,勤労感謝の日
            """;

    static class StubSource implements HolidaySource {
        byte[] body = CSV.getBytes(Charset.forName("MS932"));
        boolean fail;

        @Override
        public byte[] fetch() {
            if (fail) throw new ApiException(HttpStatus.BAD_GATEWAY, "error.holidayDownload");
            return body;
        }
    }

    @TestConfiguration
    static class StubSourceConfig {
        @Bean
        @Primary
        StubSource stubHolidaySource() {
            return new StubSource();
        }
    }

    @Autowired
    StubSource source;

    @BeforeEach
    void reset() {
        source.body = CSV.getBytes(Charset.forName("MS932"));
        source.fail = false;
    }

    private List<String> dates(String token, int year) throws Exception {
        return JsonPath.read(
                body(get("/api/holidays").param("year", String.valueOf(year)).header(HttpHeaders.AUTHORIZATION, token)),
                "$[*].date");
    }

    @Test
    void importsHolidaysFromTheCabinetOfficeCsv() throws Exception {
        var sysops = login("sysops", "viewer123");
        mvc.perform(json(post("/api/holidays/import"), login("member", "viewer123"), "{\"yearEnd\":true}"))
                .andExpect(status().isForbidden());

        var result = body(json(post("/api/holidays/import"), sysops, "{\"yearEnd\":true}"));
        assertThat(JsonPath.<String>read(result, "$.lastDate")).isEqualTo("2028-11-23");
        // 2028 年の祝日 4 日 + 年末年始 5 日。2027 年までは初期データにある
        assertThat(JsonPath.<Integer>read(result, "$.added")).isEqualTo(9);
        assertThat(JsonPath.<Integer>read(result, "$.skipped")).isGreaterThan(0);
        assertThat(dates(sysops, 2028))
                .containsExactly(
                        "2028-01-01",
                        "2028-01-02",
                        "2028-01-03",
                        "2028-01-10",
                        "2028-03-20",
                        "2028-11-23",
                        "2028-12-29",
                        "2028-12-30",
                        "2028-12-31");
        // 過去の祝日は取り込まない
        assertThat(dates(sysops, 2000)).isEmpty();

        // 削除した日付（会社として休日にしない）はもう一度取り込んでも登録しない
        var holidays = body(get("/api/holidays").param("year", "2028").header(HttpHeaders.AUTHORIZATION, sysops));
        String id = JsonPath.<List<String>>read(holidays, "$[?(@.date=='2028-01-03')].id")
                .getFirst();
        mvc.perform(delete("/api/holidays/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, sysops))
                .andExpect(status().isNoContent());
        mvc.perform(json(post("/api/holidays/import"), sysops, "{\"yearEnd\":true}"))
                .andExpect(jsonPath("$.added").value(0));
        assertThat(dates(sysops, 2028)).doesNotContain("2028-01-03");
    }

    @Test
    void yearEndIsOptionalAndDownloadFailureAsksForUpload() throws Exception {
        var sysops = login("sysops", "viewer123");
        mvc.perform(json(post("/api/holidays/import"), sysops, "{\"yearEnd\":false}"))
                .andExpect(jsonPath("$.added").value(4));
        assertThat(dates(sysops, 2028)).doesNotContain("2028-12-29");

        source.fail = true;
        mvc.perform(json(post("/api/holidays/import"), sysops, "{\"yearEnd\":true}"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("error.holidayDownload"));
    }

    @Test
    void uploadedCsvIsImported() throws Exception {
        var sysops = login("sysops", "viewer123");
        // Excel で UTF-8 にして保存したものも読める
        var utf8 = new MockMultipartFile(
                "file", "syukujitsu.csv", "text/csv", ("﻿" + CSV).getBytes(StandardCharsets.UTF_8));
        mvc.perform(multipart("/api/holidays/import/file")
                        .file(utf8)
                        .param("yearEnd", "true")
                        .header(HttpHeaders.AUTHORIZATION, sysops))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.added").value(9));
        assertThat(dates(sysops, 2028)).contains("2028-03-20");

        var broken = new MockMultipartFile(
                "file", "x.csv", "text/csv", (CSV + "2028/13/1,誤り\n").getBytes(StandardCharsets.UTF_8));
        mvc.perform(multipart("/api/holidays/import/file").file(broken).header(HttpHeaders.AUTHORIZATION, sysops))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.holidayCsvInvalid"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("9")));
        mvc.perform(multipart("/api/holidays/import/file")
                        .file(new MockMultipartFile("file", "x.csv", "text/csv", new byte[0]))
                        .header(HttpHeaders.AUTHORIZATION, sysops))
                .andExpect(status().isBadRequest());
    }
}
