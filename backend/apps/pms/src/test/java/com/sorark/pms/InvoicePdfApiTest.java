package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 請求書 PDF（確定時に生成して保存、下書きはプレビュー）。PDFBox で文字を取り出して内容を確かめる。
 * 演示データ：10 月分は確定済み（SE 185h で超過精算、PG 130h で控除精算）、11 月分は下書き。
 */
class InvoicePdfApiTest extends ApiTestSupport {

    @Autowired
    private JdbcClient jdbc;

    private record Pdf(byte[] bytes, String text, int pages, String disposition) {}

    private Pdf pdf(String id, String token) throws Exception {
        var res = mvc.perform(get("/api/invoices/" + id + "/pdf").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse();
        assertThat(res.getContentType()).isEqualTo("application/pdf");
        var bytes = res.getContentAsByteArray();
        try (var doc = Loader.loadPDF(bytes)) {
            return new Pdf(
                    bytes,
                    new PDFTextStripper().getText(doc),
                    doc.getNumberOfPages(),
                    res.getHeader(HttpHeaders.CONTENT_DISPOSITION));
        }
    }

    private String invoiceId(String month, String token) throws Exception {
        return JsonPath.read(
                body(get("/api/invoices").param("month", month).header(HttpHeaders.AUTHORIZATION, token)),
                "$.list[0].id");
    }

    private long storedFiles() {
        return jdbc.sql("select count(*) from sys.file_object")
                .query(Long.class)
                .single();
    }

    @Test
    void issuedInvoicePdfHasRequiredItemsAndIsStored() throws Exception {
        var keiri = login("keiri", "viewer123");
        var id = invoiceId("2026-10", keiri);
        var pdf = pdf(id, keiri);
        assertThat(pdf.text())
                .contains("請　求　書")
                .contains("株式会社さくらシステムズ　御中")
                .containsPattern("S\\d{4}-0001")
                .contains("2026年10月31日")
                .contains("基幹システム保守・開発支援")
                .contains("￥1,622,500")
                .contains("超過精算", "控除精算", "稼働 185h（140〜180h）")
                .contains("税率別内訳", "10%対象")
                .contains("株式会社ソラーク", "登録番号：T1234567890123")
                .contains("お振込先", "みずほ銀行", "丸の内支店", "普通", "1234567")
                .contains("1 / 1")
                .doesNotContain("下書き");
        assertThat(pdf.disposition()).startsWith("inline").contains("filename*=UTF-8''");

        // 確定時に保存した原本を返す：自社情報を変えても同じ
        var files = storedFiles();
        mvc.perform(json(put("/api/company"), keiri, """
                        {"name":"株式会社ソラーク（新）","invoiceNumber":"T1234567890123","bankAccounts":[],"version":0}""")).andExpect(status().isOk());
        assertThat(pdf(id, keiri).bytes()).isEqualTo(pdf.bytes());
        assertThat(storedFiles()).isEqualTo(files);
    }

    @Test
    void draftIsPreviewWithWatermarkAndNotStored() throws Exception {
        var bucho = login("bucho", "viewer123");
        var id = invoiceId("2026-11", bucho);
        var files = storedFiles();
        var pdf = pdf(id, bucho);
        assertThat(pdf.text()).contains("下書き（未確定）").contains("請求番号");
        assertThat(storedFiles()).isEqualTo(files);
        assertThat(jdbc.sql("select pdf_file_id from invoice where id = cast(:id as uuid)")
                        .param("id", id)
                        .query(String.class)
                        .optional())
                .isEmpty();
    }

    @Test
    void approvalStoresPdfAndManyLinesSpanPages() throws Exception {
        var bucho = login("bucho", "viewer123");
        var id = invoiceId("2026-11", bucho);
        var current = body(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, bucho));
        // 手入力の明細 60 行（式 1,000 円）→ 2 ページ以上、見出しはページごとに
        var lines = new StringBuilder("[");
        for (int i = 1; i <= 60; i++) lines.append(i > 1 ? "," : "").append("""
                            {"item":"作業 %d：設計・実装・テストの支援","unit":"lot","unitPrice":"1000","quantity":"1","taxCategory":"standard"}""".formatted(i));
        lines.append(']');
        var saved = body(json(put("/api/invoices/" + id), bucho, """
                {"partnerId":"%s","orderId":"%s","title":"多数明細","billingMonth":"2026-11",
                 "invoiceDate":"2026-11-30","dueDate":"2026-12-31","lines":%s,"version":%d}""".formatted(
                        JsonPath.read(current, "$.partnerId"),
                        JsonPath.read(current, "$.orderId"),
                        lines,
                        JsonPath.<Integer>read(current, "$.version"))));
        int version = JsonPath.read(saved, "$.version");
        var files = storedFiles();
        issueByApproval(bucho, id, version);
        assertThat(storedFiles()).isEqualTo(files + 1);

        var pdf = pdf(id, bucho);
        assertThat(pdf.pages()).isGreaterThanOrEqualTo(2);
        assertThat(pdf.text()).contains("作業 1：", "作業 60：", "1 / " + pdf.pages(), "￥66,000");
        assertThat(pdf.text().split("品目", -1).length - 1).isEqualTo(pdf.pages());
    }

    @Test
    void requiresInvoiceView() throws Exception {
        var keiri = login("keiri", "viewer123");
        var id = invoiceId("2026-10", keiri);
        mvc.perform(get("/api/invoices/" + id + "/pdf").header(HttpHeaders.AUTHORIZATION, login("member", "viewer123")))
                .andExpect(status().isForbidden());
    }
}
