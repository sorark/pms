package com.sorark.raku.ai.report;

import com.sorark.raku.ai.action.AiActionService;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.job.JobDtos.JobResponse;
import com.sorark.raku.system.job.JobService;
import jakarta.validation.Validator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/** 提交 AI 报告草稿（POST /api/ai/reports/{type}）。 */
public class AiReportService {

    private static final Pattern TYPE = Pattern.compile("[A-Za-z0-9_.-]{1,64}");

    private final Map<String, AiReport<?>> reports = new LinkedHashMap<>();
    private final JsonMapper jsonMapper;
    private final Validator validator;
    /** 延迟取得：JobWorker → 任务处理（AiReportJob）→ 本类 → JobService → JobWorker 会形成循环依赖 */
    private final ObjectProvider<JobService> jobs;

    public AiReportService(
            List<AiReport<?>> reports, JsonMapper jsonMapper, Validator validator, ObjectProvider<JobService> jobs) {
        for (var r : reports) {
            if (!TYPE.matcher(r.type()).matches())
                throw new IllegalStateException("Invalid AI report type: " + r.type());
            if (this.reports.putIfAbsent(r.type(), r) != null)
                throw new IllegalStateException("Duplicate AI report: " + r.type());
        }
        this.jsonMapper = jsonMapper;
        this.validator = validator;
        this.jobs = jobs;
    }

    public JobResponse submit(String type, Map<String, Object> params, Authentication auth) {
        var report = find(type);
        requirePermitted(report, auth);
        convert(report, params); // 提交前先检查参数
        return jobs.getObject().submit(AiReportJob.TYPE, new AiReportJob.Params(type, params));
    }

    AiReport<?> find(String type) {
        var report = reports.get(type);
        if (report == null) throw ApiException.notFound("error.notFound");
        return report;
    }

    void requirePermitted(AiReport<?> report, Authentication auth) {
        if (!AiActionService.permitted(report.permission(), auth))
            throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
    }

    <P> P convert(AiReport<P> report, Map<String, Object> params) {
        P p;
        try {
            p = jsonMapper.convertValue(params == null ? Map.of() : params, report.paramsType());
        } catch (JacksonException | IllegalArgumentException e) {
            throw ApiException.badRequest("error.badRequest");
        }
        if (p == null || !validator.validate(p).isEmpty()) throw ApiException.badRequest("error.badRequest");
        return p;
    }
}
