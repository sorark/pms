package com.sorark.pms.project;

import com.sorark.pms.order.OrderDtos.CodeName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** プロジェクト接口的请求 / 响应，字段与前端 types/project.ts 对齐。 */
public final class ProjectDtos {

    private ProjectDtos() {}

    public record ProjectResponse(
            UUID id,
            /** プロジェクト番号（P2026-0001） */
            String number,
            String name,
            ProjectType type,
            ProjectStatus status,
            @Schema(nullable = true) UUID partnerId,
            @Schema(nullable = true) CodeName partner,
            UUID deptId,
            @Schema(nullable = true) CodeName dept,
            UUID managerId,
            @Schema(nullable = true) CodeName manager,
            LocalDate startDate,
            @Schema(nullable = true) LocalDate endDate,
            /** 所属する受注の件数 */
            long orderCount,
            @Schema(nullable = true) String note,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /**
     * プロジェクトの新建 / 编辑。规则与前端 projectFormSchema 一致。社内以外の顧客必須、期間の前後、顧客区分は Service で検査する
     */
    public record ProjectRequest(
            @NotBlank(message = "{validation.required}") @Size(max = 200, message = "{validation.size}")
            String name,

            @NotNull(message = "{validation.required}") ProjectType type,
            @NotNull(message = "{validation.required}") ProjectStatus status,
            @Schema(nullable = true) UUID partnerId,
            @NotNull(message = "{validation.required}") UUID deptId,
            @NotNull(message = "{validation.required}") UUID managerId,
            @NotNull(message = "{validation.required}") LocalDate startDate,
            @Schema(nullable = true) LocalDate endDate,

            @Schema(nullable = true) @Size(max = 1000, message = "{validation.size}")
            String note,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {

        ProjectRequest normalized() {
            return new ProjectRequest(
                    name.trim(),
                    type,
                    status,
                    // 社内プロジェクトは顧客を持たない
                    type == ProjectType.INTERNAL ? null : partnerId,
                    deptId,
                    managerId,
                    startDate,
                    endDate,
                    note == null || note.isBlank() ? null : note.trim(),
                    version);
        }
    }

    /**
     * 列表查询参数。
     *
     * @param keyword 番号・名称・顧客（コード・名称・カナ・略称）・責任者（コード・氏名・カナ）
     * @param type ses / development / maintenance / internal
     * @param status proposal / active / completed / lost
     * @param sort 形如 number.desc / startDate.asc，默认 number.desc
     */
    public record ProjectQuery(
            Integer page,
            Integer pageSize,
            String keyword,
            String type,
            String status,
            UUID partnerId,
            UUID deptId,
            UUID managerId,
            String sort) {}
}
