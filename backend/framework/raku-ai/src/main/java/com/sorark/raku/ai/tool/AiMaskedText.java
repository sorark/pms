package com.sorark.raku.ai.tool;

import java.util.Collection;
import java.util.List;

/**
 * 可能含有姓名的文字（自由查询的结果、拼接的文字等）。发给 AI 时，{@code names} 中的姓名在文字中出现的地方都换成代号
 * （与 {@link AiSensitive.Kind#NAME} 相同），画面显示回答时换回姓名。
 *
 * @param text 文字
 * @param names 要换成代号的姓名（文字中出现的）
 */
public record AiMaskedText(String text, Collection<String> names) {

    public AiMaskedText {
        names = names == null ? List.of() : List.copyOf(names);
    }
}
