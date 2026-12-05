package com.sorark.pms.rolerule;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.Locale;
import java.util.stream.Collectors;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.stereotype.Component;

/** 権限ルールの条件を文章にする（例：人事部（下位部署を含む）・部長以上・正社員／契約社員）。 */
@Component
public class RuleLabels {

    private final MessageSource messages;

    public RuleLabels(MessageSource messages) {
        this.messages = messages;
    }

    public String conditions(RuleConditions c, RuleMatcher.Org org) {
        var parts = new ArrayList<String>();
        if (c.deptId() != null) {
            var dept = org.depts().get(c.deptId());
            var name = dept == null ? "?" : dept.getName();
            parts.add(c.includeChildren() ? msg("roleRule.label.withChildren", name) : name);
        }
        if (c.positionId() != null) {
            var position = org.positions().get(c.positionId());
            var name = position == null ? "?" : position.getName();
            parts.add(c.positionAndAbove() ? msg("roleRule.label.andAbove", name) : name);
        }
        if (c.employeeTypes() != null && !c.employeeTypes().isEmpty()) {
            parts.add(EnumSet.copyOf(c.employeeTypes()).stream()
                    .map(t -> msg("roleRule.label.type." + t.name().toLowerCase(Locale.ROOT)))
                    .collect(Collectors.joining(msg("roleRule.label.typeSeparator"))));
        }
        return String.join(msg("roleRule.label.separator"), parts);
    }

    /** 用户画面「来源」的显示：権限ルール：… */
    public String source(RuleConditions c, RuleMatcher.Org org) {
        return msg("roleRule.label.source", conditions(c, org));
    }

    private String msg(String key, Object... args) {
        return messages.getMessage(key, args, key, LocaleContextHolder.getLocale());
    }
}
