package com.sorark.raku.ai.formfill;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public final class FormFillDtos {

    private FormFillDtos() {}

    /** 项目的值的种类（前端按控件类型转换后发送） */
    public enum FieldKind {
        /** 文字（单行、多行） */
        TEXT,
        /** 数值 */
        NUMBER,
        /** 金额：返回不带千分位、币种符号的十进制字符串 */
        AMOUNT,
        /** 日期：yyyy-MM-dd */
        DATE,
        /** 是/否 */
        BOOLEAN,
        /** 从选项中选择一个，返回选项的 value */
        SELECT;

        @JsonValue
        public String value() {
            return name().toLowerCase(Locale.ROOT);
        }

        @JsonCreator
        public static FieldKind from(String value) {
            return valueOf(value.toUpperCase(Locale.ROOT));
        }
    }

    public record FieldOption(
            @NotBlank @Size(max = 200) String value,
            @Size(max = 200) String label) {}

    /**
     * 要填写的项目。
     *
     * @param name 表单中的项目名（返回值的 key）
     * @param label 画面上的项目名称（AI 据此判断该填什么）
     * @param description 补充说明（格式、单位等）
     * @param options SELECT 的选项
     */
    public record FormField(
            @NotBlank @Size(max = 64) @Pattern(regexp = "[A-Za-z0-9_.-]+")
            String name,

            @Size(max = 200) String label,
            @NotNull FieldKind kind,
            @Size(max = 500) String description,
            @Valid @Size(max = 500) List<FieldOption> options) {}

    /**
     * @param fields 要填写的项目
     * @param text 粘贴的文字（可以只附加文件）
     * @param context 表单的说明，如「客户信息」，帮助 AI 理解内容
     * @param expression 只用于自然语言筛选：业务系统定义的条件式的写法（可用的项目等）。项目表达不了的条件，
     *     AI 按此写成条件式返回（{@link FormFillResponse#expression}）；条件式由业务系统的一览接口检查并执行
     */
    public record FormFillRequest(
            @NotEmpty @Valid List<FormField> fields,
            String text,
            @Size(max = 500) String context,
            @Size(max = 8000) String expression) {}

    /**
     * 自然语言筛选中，项目表达不了的条件。
     *
     * @param label 条件的说明（用户的语言，显示在画面上）
     * @param value 条件式（按请求的 expression 的写法）
     */
    public record SearchExpression(String label, String value) {}

    /**
     * @param values 读取到的值（项目名 → 值）。没有读取到的项目不包含在内
     * @param expression 只用于自然语言筛选：项目表达不了的条件（请求中有 expression 时）
     * @param unmatched 只用于自然语言筛选：没能转换为条件的部分（用户的语言），全部转换时为 null
     */
    public record FormFillResponse(
            @Schema(additionalPropertiesSchema = Object.class)
            Map<String, Object> values,

            @Schema(nullable = true) SearchExpression expression,
            @Schema(nullable = true) String unmatched) {

        public FormFillResponse(Map<String, Object> values) {
            this(values, null, null);
        }
    }

    /**
     * 读取多行的结果。
     *
     * @param rows 读取到的记录（每条为项目名 → 值，没有读取到的项目不包含在内），按材料中的顺序
     */
    public record FormFillRowsResponse(
            @Schema(additionalPropertiesSchema = Object.class)
            List<Map<String, Object>> rows) {}
}
