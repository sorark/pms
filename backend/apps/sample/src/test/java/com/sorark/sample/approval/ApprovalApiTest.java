package com.sorark.sample.approval;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.approval.ApprovalService;
import com.sorark.raku.system.job.JobWorker;
import com.sorark.sample.ApiTestSupport;
import com.sorark.sample.RecordingMailSender;
import com.sorark.sample.TestJobs;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.ResultActions;

/**
 * 框架 raku-system 的承认机制（sample：信用額度変更申請）。
 * 演示数据：viewer（申请人，customer:view）、user1（第 1 步，customer:edit）、user2（第 2 步，customer:approve）、
 * user3（只有 customer:view，与申请无关）。
 */
class ApprovalApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    @Autowired
    JobWorker worker;

    @Autowired
    RecordingMailSender mailSender;

    @Autowired
    ApprovalService approvals;

    @Autowired
    EntityManager entityManager;

    String viewer;
    String user1;
    String user2;
    String user3;
    String customerId;

    @BeforeEach
    void setUp() throws Exception {
        viewer = login("viewer", "viewer123");
        user1 = login("user1", "viewer123");
        user2 = login("user2", "viewer123");
        user3 = login("user3", "viewer123");
        var list = mvc.perform(get("/api/customers")
                        .param("keyword", "customer1@example.com")
                        .header(HttpHeaders.AUTHORIZATION, viewer))
                .andReturn()
                .getResponse()
                .getContentAsString();
        customerId = JsonPath.read(list, "$.list[0].id");
    }

    @AfterEach
    void reset() {
        mailSender.reset();
        SecurityContextHolder.clearContext();
    }

    private ResultActions apply(String token, String creditLimit) throws Exception {
        return mvc.perform(post("/api/credit-limit-requests")
                .header(HttpHeaders.AUTHORIZATION, token)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "ja")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"customerId\":\"%s\",\"creditLimit\":\"%s\",\"reason\":\"取引拡大\"}"
                        .formatted(customerId, creditLimit)));
    }

    private String applyOk(String token, String creditLimit) throws Exception {
        var body = apply(token, creditLimit)
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    private ResultActions act(String token, String id, String action, long version, String comment) throws Exception {
        var body = comment == null
                ? "{\"version\":%d}".formatted(version)
                : "{\"version\":%d,\"comment\":\"%s\"}".formatted(version, comment);
        return mvc.perform(post("/api/approvals/" + id + "/" + action)
                .header(HttpHeaders.AUTHORIZATION, token)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "ja")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private long version(String id) {
        return jdbc.sql("select version from sys.approval_request where id = :id")
                .param("id", UUID.fromString(id))
                .query(Long.class)
                .single();
    }

    private long inboxCount(String token) throws Exception {
        var body = mvc.perform(get("/api/approvals/inbox/count").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return ((Number) JsonPath.read(body, "$.count")).longValue();
    }

    private List<String> notificationTypes(String username) {
        return jdbc.sql("""
                        select n.type from sys.notification n join sys.app_user u on u.id = n.user_id
                         where u.username = :u order by n.created_at, n.id
                        """).param("u", username).query(String.class).list();
    }

    private BigDecimal creditLimit() {
        entityManager.flush(); // JPA 的修改写入数据库后再用 SQL 读取
        return jdbc.sql("select credit_limit from customer where id = :id")
                .param("id", UUID.fromString(customerId))
                .query(BigDecimal.class)
                .single();
    }

    private UUID userId(String username) {
        return jdbc.sql("select id from sys.app_user where username = :u")
                .param("u", username)
                .query(UUID.class)
                .single();
    }

    @Test
    void twoStepApprovalUpdatesCustomerAndNotifies() throws Exception {
        var id = applyOk(viewer, "9000000");

        // 第 1 步：customer:edit 的人（user1）收到通知；第 2 步的人（user2）还没有
        assertThat(notificationTypes("user1")).containsExactly("approval.requested");
        assertThat(notificationTypes("user2")).isEmpty();
        assertThat(inboxCount(user1)).isEqualTo(1);
        assertThat(inboxCount(user2)).isZero();
        assertThat(inboxCount(viewer)).isZero();

        mvc.perform(get("/api/approvals/" + id)
                        .header(HttpHeaders.AUTHORIZATION, user1)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.request.typeName").value("与信限度額変更"))
                .andExpect(jsonPath("$.request.summary").value(Matchers.startsWith("张伟1")))
                .andExpect(jsonPath("$.request.status").value("pending"))
                .andExpect(jsonPath("$.request.stepName").value("確認"))
                .andExpect(jsonPath("$.payload.creditLimit").value("9000000"))
                .andExpect(jsonPath("$.snapshot.creditLimit").value("1000000"))
                .andExpect(jsonPath("$.steps.length()").value(2))
                .andExpect(jsonPath("$.steps[0].status").value("pending"))
                .andExpect(jsonPath("$.steps[1].status").value("waiting"))
                .andExpect(jsonPath("$.canApprove").value(true))
                .andExpect(jsonPath("$.canWithdraw").value(false));

        // 第 2 步的人不能抢先承认
        act(user2, id, "approve", version(id), null).andExpect(status().isForbidden());

        act(user1, id, "approve", version(id), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.request.currentStep").value(2))
                .andExpect(jsonPath("$.steps[0].status").value("approved"))
                .andExpect(jsonPath("$.steps[0].actedByName").value("张伟"))
                .andExpect(jsonPath("$.canApprove").value(false));
        assertThat(notificationTypes("user2")).containsExactly("approval.requested");
        assertThat(inboxCount(user1)).isZero();
        assertThat(inboxCount(user2)).isEqualTo(1);
        assertThat(creditLimit()).isEqualByComparingTo("1000000");

        act(user2, id, "approve", version(id), "OK")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.request.status").value("approved"))
                .andExpect(jsonPath("$.request.completedAt").isNotEmpty())
                .andExpect(jsonPath("$.actions[*].action").value(Matchers.contains("submit", "approve", "approve")))
                .andExpect(jsonPath("$.actions[2].comment").value("OK"));
        assertThat(creditLimit()).isEqualByComparingTo("9000000");
        assertThat(notificationTypes("viewer")).containsExactly("approval.approved");

        // 通知文按查看者语言翻译（申请种类名也翻译）
        mvc.perform(get("/api/notifications")
                        .header(HttpHeaders.AUTHORIZATION, viewer)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "en"))
                .andExpect(jsonPath("$.list[0].title")
                        .value(Matchers.startsWith("Your request was approved: Credit limit change \"张伟1")))
                .andExpect(jsonPath("$.list[0].link").value("/approvals/" + id));

        // 一览：申请人的申請一覧、承认人的処理済み
        mvc.perform(get("/api/approvals/mine").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].status").value("approved"));
        mvc.perform(get("/api/approvals/processed").header(HttpHeaders.AUTHORIZATION, user1))
                .andExpect(jsonPath("$.total").value(1));
        mvc.perform(get("/api/approvals/processed").header(HttpHeaders.AUTHORIZATION, user2))
                .andExpect(jsonPath("$.total").value(1));

        // 邮件作为系统任务发送
        worker.runPending();
        assertThat(mailSender.sent).hasSizeGreaterThanOrEqualTo(3);
    }

    @Test
    void returnResubmitFromFirstStepThenWithdraw() throws Exception {
        var id = applyOk(viewer, "9000000");
        act(user1, id, "approve", version(id), null).andExpect(status().isOk());

        // 差し戻し必须写理由
        act(user2, id, "return", version(id), null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.approvalCommentRequired"))
                .andExpect(jsonPath("$.fieldErrors.comment").exists());
        act(user2, id, "return", version(id), "金額の根拠を追記してください")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.request.status").value("returned"))
                .andExpect(jsonPath("$.request.currentStep").doesNotExist());
        assertThat(notificationTypes("viewer")).containsExactly("approval.returned");
        assertThat(inboxCount(user2)).isZero();

        mvc.perform(get("/api/approvals/" + id).header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.canResubmit").value(true))
                .andExpect(jsonPath("$.canWithdraw").value(true));

        // 差し戻し中も同じ客户では新しい申请不可
        apply(viewer, "8000000")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.approvalDuplicate"));

        // 申请人以外不能再申请
        mvc.perform(put("/api/credit-limit-requests/" + id)
                        .header(HttpHeaders.AUTHORIZATION, user1)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                "{\"version\":%d,\"creditLimit\":\"8000000\",\"reason\":\"x\"}".formatted(version(id))))
                .andExpect(status().isForbidden());

        // 再申请：第 2 回，从第 1 步重新开始
        mvc.perform(put("/api/credit-limit-requests/" + id)
                        .header(HttpHeaders.AUTHORIZATION, viewer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"version\":%d,\"creditLimit\":\"8000000\",\"reason\":\"根拠：年間取引額\"}"
                                .formatted(version(id))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("pending"))
                .andExpect(jsonPath("$.round").value(2))
                .andExpect(jsonPath("$.currentStep").value(1));
        assertThat(inboxCount(user1)).isEqualTo(1);
        mvc.perform(get("/api/approvals/" + id).header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.payload.creditLimit").value("8000000"))
                .andExpect(jsonPath("$.steps[0].status").value("pending"))
                .andExpect(jsonPath("$.steps[0].actedByName").doesNotExist())
                .andExpect(jsonPath("$.actions[*].action")
                        .value(Matchers.contains("submit", "approve", "return", "resubmit")))
                .andExpect(jsonPath("$.actions[2].round").value(1))
                .andExpect(jsonPath("$.actions[3].round").value(2));

        // 取下げ：正轮到的承认人（user1）与这一回已处理的人收到通知
        act(user1, id, "withdraw", version(id), null).andExpect(status().isForbidden());
        act(viewer, id, "withdraw", version(id), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.request.status").value("withdrawn"))
                .andExpect(jsonPath("$.steps[0].status").value("cancelled"));
        assertThat(notificationTypes("user1"))
                .containsExactlyInAnyOrder("approval.requested", "approval.requested", "approval.withdrawn");
        assertThat(inboxCount(user1)).isZero();
        act(viewer, id, "withdraw", version(id), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.approvalFinished"));
        // 结束后可以对同一客户重新申请
        applyOk(viewer, "8000000");
    }

    @Test
    void rejectEndsTheRequest() throws Exception {
        var id = applyOk(viewer, "9000000");
        act(user1, id, "reject", version(id), "")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.approvalCommentRequired"));
        act(user1, id, "reject", version(id), "不要")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.request.status").value("rejected"))
                .andExpect(jsonPath("$.steps[0].status").value("rejected"))
                .andExpect(jsonPath("$.steps[0].comment").value("不要"))
                .andExpect(jsonPath("$.steps[1].status").value("cancelled"));
        assertThat(notificationTypes("viewer")).containsExactly("approval.rejected");
        mvc.perform(put("/api/credit-limit-requests/" + id)
                        .header(HttpHeaders.AUTHORIZATION, viewer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                "{\"version\":%d,\"creditLimit\":\"8000000\",\"reason\":\"x\"}".formatted(version(id))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.approvalNotReturned"));
        act(user1, id, "approve", version(id), null).andExpect(status().isConflict());
    }

    @Test
    void applicantCannotApproveOwnRequest() throws Exception {
        // user1 自己申请：第 1 步的承认人中不含 user1（其他 customer:edit 的人承认）
        var id = applyOk(user1, "9000000");
        assertThat(inboxCount(user1)).isZero();
        assertThat(notificationTypes("user1")).isEmpty();
        assertThat(notificationTypes("user4")).containsExactly("approval.requested");
        act(user1, id, "approve", version(id), null)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("error.approvalNotApprover"));
        var user4 = login("user4", "viewer123");
        act(user4, id, "approve", version(id), null).andExpect(status().isOk());
    }

    @Test
    void validationVersionAndStaleTarget() throws Exception {
        apply(viewer, "1000000")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.creditLimitUnchanged"))
                .andExpect(jsonPath("$.fieldErrors.creditLimit").exists());
        apply(viewer, "100.5")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.amountScale"));

        var id = applyOk(viewer, "9000000");
        apply(viewer, "7000000").andExpect(status().isConflict());

        // 版本不一致（他人已处理）
        var stale = version(id);
        act(user1, id, "approve", stale, null).andExpect(status().isOk());
        act(user2, id, "approve", stale, null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));

        // 申请后额度被他人修改：最终承认失败，申请保持在第 2 步（整体回滚）
        jdbc.sql("update customer set credit_limit = 5000000 where id = :id")
                .param("id", UUID.fromString(customerId))
                .update();
        entityManager.clear(); // 测试在同一事务中执行：丢弃 JPA 中缓存的旧值
        act(user2, id, "approve", version(id), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.approvalTargetChanged"));
        mvc.perform(get("/api/approvals/" + id).header(HttpHeaders.AUTHORIZATION, user2))
                .andExpect(jsonPath("$.request.status").value("pending"))
                .andExpect(jsonPath("$.request.currentStep").value(2))
                .andExpect(jsonPath("$.steps[1].status").value("pending"));
        assertThat(creditLimit()).isEqualByComparingTo("5000000");
        act(user2, id, "return", version(id), "額度が変更されています").andExpect(status().isOk());
    }

    @Test
    void visibility() throws Exception {
        var id = applyOk(viewer, "9000000");
        // 与申请无关的人：404
        mvc.perform(get("/api/approvals/" + id).header(HttpHeaders.AUTHORIZATION, user3))
                .andExpect(status().isNotFound());
        act(user3, id, "approve", version(id), null).andExpect(status().isNotFound());
        // 后面步骤的承认人可以查看（还不能承认）
        mvc.perform(get("/api/approvals/" + id).header(HttpHeaders.AUTHORIZATION, user2))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.canApprove").value(false));

        // 全部申请：管理员（system:approval:view）、申请种类的查看权限（customer:edit）
        mvc.perform(get("/api/approvals").header(HttpHeaders.AUTHORIZATION, adminToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1));
        mvc.perform(get("/api/approvals")
                        .param("type", "customer.creditLimit")
                        .param("status", "pending")
                        .param("keyword", "张伟1")
                        .header(HttpHeaders.AUTHORIZATION, user1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1));
        mvc.perform(get("/api/approvals").header(HttpHeaders.AUTHORIZATION, user3))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/approvals/types")
                        .header(HttpHeaders.AUTHORIZATION, user1)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN"))
                .andExpect(jsonPath("$[?(@.type=='customer.creditLimit')].name").value("信用额度变更"))
                .andExpect(jsonPath("$[?(@.type=='customer.creditLimit')].viewable")
                        .value(true));
        mvc.perform(get("/api/approvals/mine").header(HttpHeaders.AUTHORIZATION, user3))
                .andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void designatedApproversMustExistBesidesApplicant() {
        var applicant = userId("user3");
        SecurityContextHolder.getContext()
                .setAuthentication(new TestingAuthenticationToken(applicant.toString(), null, "customer:view"));
        // 只指定了申请人本人：没有承认人
        assertThatThrownBy(() -> approvals.submit("test.designated", new TestJobs.ApprovalParams(List.of(applicant))))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("code", "error.approvalNoApprover");

        var created =
                approvals.submit("test.designated", new TestJobs.ApprovalParams(List.of(applicant, userId("user5"))));
        assertThat(notificationTypes("user5")).containsExactly("approval.requested");

        // 指定的承认人可以承认（不需要权限）
        SecurityContextHolder.getContext()
                .setAuthentication(
                        new TestingAuthenticationToken(userId("user5").toString(), null, "customer:view"));
        var detail = approvals.detail(created.id());
        assertThat(detail.canApprove()).isTrue();
        assertThat(detail.steps().getFirst().approverNames()).containsExactly("陈静");
        assertThat(approvals
                        .approve(created.id(), detail.request().version(), null)
                        .request()
                        .status()
                        .value())
                .isEqualTo("approved");
    }

    @Test
    void 対象の進行中の申請を一括で取得できる() throws Exception {
        var key = "customer:" + customerId;
        var other = "customer:" + UUID.randomUUID();
        assertThat(approvals.active("customer.creditLimit", List.of(key, other)))
                .isEmpty();

        var id = applyOk(viewer, "8000000");
        var pending = approvals.active("customer.creditLimit", List.of(key, other));
        assertThat(pending).containsOnlyKeys(key);
        assertThat(pending.get(key).id()).isEqualTo(UUID.fromString(id));
        assertThat(pending.get(key).status().value()).isEqualTo("pending");
        assertThat(approvals.active("other.type", List.of(key))).isEmpty();

        act(user1, id, "return", version(id), "根拠を追記").andExpect(status().isOk());
        assertThat(approvals
                        .active("customer.creditLimit", List.of(key))
                        .get(key)
                        .status()
                        .value())
                .isEqualTo("returned");

        act(viewer, id, "withdraw", version(id), null).andExpect(status().isOk());
        assertThat(approvals.active("customer.creditLimit", List.of(key))).isEmpty();
    }
}
