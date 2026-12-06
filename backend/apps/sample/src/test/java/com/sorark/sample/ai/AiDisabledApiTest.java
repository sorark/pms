package com.sorark.sample.ai;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sorark.sample.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;

/** raku.ai.enabled 默认关闭：前端不显示 AI 按钮，接口返回 503，不会把数据发给外部服务。 */
class AiDisabledApiTest extends ApiTestSupport {

    @Test
    void disabledByDefault() throws Exception {
        var token = adminToken();
        mvc.perform(get("/api/ai/settings").header("Authorization", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.formFill").value(false))
                .andExpect(jsonPath("$.chat").value(false))
                .andExpect(jsonPath("$.search").value(false));

        var body = "{\"fields\":[{\"name\":\"name\",\"kind\":\"text\"}],\"text\":\"x\"}";
        mvc.perform(multipart("/api/ai/form-fill")
                        .file(new MockMultipartFile("request", "", "application/json", body.getBytes()))
                        .header("Authorization", token))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("error.aiUnavailable"));

        mvc.perform(post("/api/ai/chat")
                        .header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}]}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("error.aiUnavailable"));
    }
}
