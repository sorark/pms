package com.sorark.raku.ai.tool;

import java.lang.reflect.RecordComponent;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.JsonNodeFactory;

/**
 * 把工具的结果转成发给 AI 的 JSON：{@link AiSensitive} 的姓名换成代号、其他个人信息去掉。
 * 代号与姓名的对应记录在 {@code names} 中，返回给前端用于显示。
 */
public class AiToolResultWriter {

    private final JsonMapper jsonMapper;
    private final byte[] key;
    private final Map<String, String> names;
    private final Map<String, AiChart> charts;
    private final List<AiQuery> queries;

    public AiToolResultWriter(JsonMapper jsonMapper, byte[] key, Map<String, String> names) {
        this(jsonMapper, key, names, new java.util.LinkedHashMap<>());
    }

    public AiToolResultWriter(
            JsonMapper jsonMapper, byte[] key, Map<String, String> names, Map<String, AiChart> charts) {
        this(jsonMapper, key, names, charts, new ArrayList<>());
    }

    /**
     * @param key 生成代号的密钥（同一密钥下同一姓名的代号相同；不同服务器 / 重启后代号会变）
     * @param names 记录「代号 → 姓名」
     * @param charts 记录结果中的图表「图表 ID → 图表」
     * @param queries 记录结果中的查询（{@link AiQuery}，不发给 AI）
     */
    public AiToolResultWriter(
            JsonMapper jsonMapper,
            byte[] key,
            Map<String, String> names,
            Map<String, AiChart> charts,
            List<AiQuery> queries) {
        this.jsonMapper = jsonMapper;
        this.key = key.clone();
        this.names = names;
        this.charts = charts;
        this.queries = queries;
    }

    public JsonNode write(Object value) {
        if (value == null) return JsonNodeFactory.instance.nullNode();
        if (value instanceof AiChart chart) return writeChart(chart);
        if (value instanceof AiMaskedText text) return JsonNodeFactory.instance.stringNode(mask(text));
        if (value instanceof AiQuery query) {
            queries.add(query);
            return JsonNodeFactory.instance.stringNode("(shown to the user below your answer)");
        }
        if (value instanceof Record record) return writeRecord(record);
        if (value instanceof Collection<?> list) {
            var array = JsonNodeFactory.instance.arrayNode();
            list.forEach(v -> array.add(write(v)));
            return array;
        }
        if (value instanceof Map<?, ?> map) {
            var obj = JsonNodeFactory.instance.objectNode();
            map.forEach((k, v) -> obj.set(String.valueOf(k), write(v)));
            return obj;
        }
        // 字符串、数值、枚举（@JsonValue）、日期等
        return jsonMapper.valueToTree(value);
    }

    private JsonNode writeRecord(Record record) {
        var obj = JsonNodeFactory.instance.objectNode();
        for (RecordComponent c : record.getClass().getRecordComponents()) {
            var sensitive = c.getAnnotation(AiSensitive.class);
            if (sensitive != null && sensitive.value() == AiSensitive.Kind.OMIT) continue;
            Object v;
            try {
                var accessor = c.getAccessor();
                accessor.setAccessible(true);
                v = accessor.invoke(record);
            } catch (ReflectiveOperationException e) {
                throw new IllegalStateException(e);
            }
            obj.set(c.getName(), sensitive != null ? names(v) : write(v));
        }
        return obj;
    }

    private JsonNode writeChart(AiChart chart) {
        var id = "C" + (charts.size() + 1);
        charts.put(id, chart);
        var obj = JsonNodeFactory.instance.objectNode();
        obj.put("chartId", id);
        obj.put("howToShow", "Write [[chart:" + id + "]] on its own line where the chart should appear.");
        obj.put("title", chart.title());
        if (chart.unit() != null) obj.put("unit", chart.unit());
        obj.set("categories", chart.personCategories() ? names(chart.categories()) : write(chart.categories()));
        var series = obj.putArray("series");
        for (var s : chart.series()) {
            var o = series.addObject();
            o.put("name", s.name());
            o.set("values", write(s.values()));
        }
        return obj;
    }

    /** 姓名（或姓名的列表）→ 代号 */
    private JsonNode names(Object v) {
        var f = JsonNodeFactory.instance;
        if (v == null) return f.nullNode();
        if (v instanceof Collection<?> list) {
            var array = f.arrayNode();
            list.forEach(n -> array.add(n == null ? f.nullNode() : f.stringNode(token(n.toString()))));
            return array;
        }
        return f.stringNode(token(v.toString()));
    }

    /** 文字中的姓名换成代号（长的姓名先换，避免只换掉其中一部分） */
    private String mask(AiMaskedText text) {
        var result = text.text();
        if (result == null) return null;
        var sorted = new ArrayList<>(text.names());
        sorted.sort(Comparator.comparingInt(String::length).reversed());
        for (var name : sorted)
            if (name != null && !name.isBlank() && result.contains(name)) result = result.replace(name, token(name));
        return result;
    }

    /** 姓名 → 代号（HMAC，不可逆） */
    public String token(String name) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            var hash = mac.doFinal(name.getBytes(StandardCharsets.UTF_8));
            var token = "[[P:" + HexFormat.of().formatHex(hash, 0, 4) + "]]";
            names.put(token, name);
            return token;
        } catch (NoSuchAlgorithmException | InvalidKeyException e) {
            throw new IllegalStateException(e);
        }
    }
}
