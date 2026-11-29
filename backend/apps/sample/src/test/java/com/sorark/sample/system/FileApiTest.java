package com.sorark.sample.system;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.sample.ApiTestSupport;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockMultipartFile;

class FileApiTest extends ApiTestSupport {

    private static MockMultipartFile file(String name, String content) {
        return new MockMultipartFile(
                "file", name, "application/octet-stream", content.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void uploadDownloadAndDelete() throws Exception {
        var uploader = login("user1", "viewer123");
        var created = mvc.perform(multipart("/api/files")
                        .file(file("报价单.csv", "a,b\n1,2\n"))
                        .header(HttpHeaders.AUTHORIZATION, uploader))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("报价单.csv"))
                .andExpect(jsonPath("$.contentType").value(containsString("csv")))
                .andExpect(jsonPath("$.size").value(8))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = JsonPath.read(created, "$.id");

        // 其他登录用户可以下载，内容一致，以附件形式返回
        mvc.perform(get("/api/files/" + id + "/content")
                        .header(HttpHeaders.AUTHORIZATION, login("viewer", "viewer123")))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("attachment")))
                .andExpect(content().string("a,b\n1,2\n"));
        // 未登录不能下载
        mvc.perform(get("/api/files/" + id + "/content")).andExpect(status().isUnauthorized());

        // 只有上传者或超级管理员可以删除
        mvc.perform(delete("/api/files/" + id).header(HttpHeaders.AUTHORIZATION, login("viewer", "viewer123")))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/files/" + id).header(HttpHeaders.AUTHORIZATION, uploader))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/files/" + id).header(HttpHeaders.AUTHORIZATION, uploader))
                .andExpect(status().isNotFound());
    }

    @Test
    void rejectsDisallowedTypesAndEmptyFiles() throws Exception {
        var token = adminToken();
        mvc.perform(multipart("/api/files")
                        .file(file("run.exe", "MZ"))
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("不允许上传此类型的文件"));
        mvc.perform(multipart("/api/files").file(file("empty.txt", "")).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.fileEmpty"));
    }

    @Test
    void pathInFileNameIsStripped() throws Exception {
        mvc.perform(multipart("/api/files")
                        .file(file("../../etc/passwd.txt", "x"))
                        .header(HttpHeaders.AUTHORIZATION, adminToken()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("passwd.txt"));
    }
}
