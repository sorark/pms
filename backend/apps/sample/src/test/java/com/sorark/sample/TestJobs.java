package com.sorark.sample;

import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;

/** 测试用的任务（异常重试、执行中取消）与邮件发送（不连接 SMTP）。 */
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
}
