package com.sorark.sample;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/** 集成测试基类：真实 PostgreSQL（Testcontainers）+ 演示数据，每个测试结束后回滚。 */
// 异步任务不在后台线程执行：测试中用 JobWorker.runPending() 在测试事务内同步执行
// raku-ai.local（开发者本机的私有配置，可能打开了 AI 命令行方式）不能影响测试：AI 默认关闭，需要的测试自己打开
@SpringBootTest(
        properties = {
            "raku.system.file.local-dir=target/test-files",
            "raku.system.job.enabled=false",
            "raku.ai.enabled=false",
            "raku.ai.cli.enabled=false"
        })
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, TestJobs.class})
@Transactional
public abstract class ApiTestSupport {

    @Autowired
    protected MockMvc mvc;

    protected String login(String username, String password) throws Exception {
        var body = mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"%s\",\"password\":\"%s\"}".formatted(username, password)))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return "Bearer " + JsonPath.read(body, "$.token");
    }

    protected String adminToken() throws Exception {
        return login("admin", "admin123");
    }

    /** 新建的用户没有密码：管理员生成设置密码链接，以本人身份用链接设置密码（之后可以登录） */
    protected void setPasswordByLink(String userId, String password) throws Exception {
        var link = mvc.perform(post("/api/system/users/" + userId + "/password-link")
                        .header(HttpHeaders.AUTHORIZATION, adminToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"delivery\":\"link\"}"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String url = JsonPath.read(link, "$.url");
        var token = url.substring(url.indexOf("token=") + "token=".length());
        mvc.perform(post("/api/auth/password-link")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"%s\",\"password\":\"%s\"}".formatted(token, password)))
                .andExpect(status().isNoContent());
    }
}
