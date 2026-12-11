package com.sorark.sample.ai;

import static org.assertj.core.api.Assertions.assertThat;

import com.sorark.raku.ai.tool.AiMaskedText;
import com.sorark.raku.ai.tool.AiQuery;
import com.sorark.raku.ai.tool.AiToolResultWriter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** 框架 AiToolResultWriter：文字中的姓名按值换成代号、查询只记录不发给 AI */
class AiToolResultWriterTest {

    record Row(String code, Object text, AiQuery query) {}

    @Test
    void namesInTextBecomeTokensAndQueriesAreNotSent() {
        var names = new LinkedHashMap<String, String>();
        var queries = new ArrayList<AiQuery>();
        var writer = new AiToolResultWriter(
                JsonMapper.builder().build(), "k".getBytes(), names, new LinkedHashMap<>(), queries);

        var json = writer.write(new Row(
                        "A1",
                        new AiMaskedText("山田 太郎、山田 花子、山田", List.of("山田", "山田 太郎", "山田 花子")),
                        new AiQuery("目的", "select secret from t")))
                .toString();

        // 长的姓名先换：「山田 太郎」整体是一个代号，不会只换掉「山田」
        assertThat(json).doesNotContain("山田").doesNotContain("secret");
        assertThat(names).hasSize(3).containsValues("山田", "山田 太郎", "山田 花子");
        assertThat(queries).containsExactly(new AiQuery("目的", "select secret from t"));
        // 姓名以外的文字原样
        assertThat(json).contains("、").contains("\"code\":\"A1\"");
    }
}
