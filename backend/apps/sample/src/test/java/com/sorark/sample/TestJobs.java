package com.sorark.sample;

import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;

/** 测试用的任务（异常重试、执行中取消）、申请种类与邮件发送（不连接 SMTP）。 */
@TestConfiguration(proxyBeanMethods = false)
public class TestJobs {

    public record Params(String value) {}

    /** 总是抛出异常，最多执行 2 次 */
    @Bean
    JobHandler<Params> failingJob() {
        return new JobHandler<>() {
            public String type() {
                return "test.fail";
            }

            public Class<Params> paramsType() {
                return Params.class;
            }

            public int maxAttempts() {
                return 2;
            }

            public void run(Params params, JobContext ctx) {
                throw new IllegalStateException("boom " + params.value());
            }
        };
    }

    /** 执行中被取消（模拟用户在处理途中点「取消」） */
    @Bean
    JobHandler<Params> cancelledWhileRunningJob(JdbcClient jdbc) {
        return new JobHandler<>() {
            public String type() {
                return "test.cancelWhileRunning";
            }

            public Class<Params> paramsType() {
                return Params.class;
            }

            public void run(Params params, JobContext ctx) {
                ctx.progress(30);
                jdbc.sql("update sys.job set cancel_requested = true where id = :id")
                        .param("id", ctx.id())
                        .update();
                for (var i = 0; i < 100; i++) ctx.checkCancelled();
                throw new AssertionError("should have been cancelled");
            }
        };
    }

    @Bean
    RecordingMailSender mailSender() {
        return new RecordingMailSender();
    }

    public record ApprovalParams(java.util.List<java.util.UUID> approvers) {}

    /** 由指定用户承认的申请（承认人在参数中指定） */
    @Bean
    com.sorark.raku.system.approval.ApprovalHandler<ApprovalParams> designatedApproval() {
        return new com.sorark.raku.system.approval.ApprovalHandler<>() {
            public String type() {
                return "test.designated";
            }

            public Class<ApprovalParams> payloadType() {
                return ApprovalParams.class;
            }

            public String summary(ApprovalParams p, com.sorark.raku.system.approval.Applicant a) {
                return "test";
            }

            public java.util.List<com.sorark.raku.system.approval.ApprovalStepDef> route(
                    ApprovalParams p, com.sorark.raku.system.approval.Applicant a) {
                return java.util.List.of(
                        com.sorark.raku.system.approval.ApprovalStepDef.users("approval.step.check", p.approvers()));
            }

            public void onApproved(ApprovalParams p, com.sorark.raku.system.approval.ApprovalContext ctx) {}
        };
    }

    /** 自动分配角色的来源（默认为空，不影响其他测试） */
    @Bean
    TestRoleSource testRoleSource() {
        return new TestRoleSource();
    }
}
