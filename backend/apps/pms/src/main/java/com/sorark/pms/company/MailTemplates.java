package com.sorark.pms.company;

import com.sorark.pms.company.CompanyDtos.CompanyResponse;
import com.sorark.pms.dept.Dept;
import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * 請求書・注文書メールのテンプレート：署名用の差し込み項目（送信する本人 = ログインユーザーと自社）と差し込み処理。
 * 項目名は前端 types/company.ts の MAIL_PLACEHOLDERS と一致させる。
 */
@Component
public class MailTemplates {

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{([^{}]+)}");

    private final SysUserRepository users;
    private final EmployeeRepository employees;
    private final DeptRepository depts;

    public MailTemplates(SysUserRepository users, EmployeeRepository employees, DeptRepository depts) {
        this.users = users;
        this.employees = employees;
        this.depts = depts;
    }

    /** 署名の差し込み項目。値がないものは空文字 */
    public Map<String, String> signature(CompanyResponse company) {
        var user = currentUser();
        var dept = user.flatMap(u -> employees.findByUserId(u.getId()))
                .map(Employee::getDeptId)
                .flatMap(depts::findById)
                .map(Dept::getName);
        var values = new LinkedHashMap<String, String>();
        values.put("送信者", user.map(SysUser::getName).orElse(""));
        values.put("送信者部署", dept.orElse(""));
        values.put("送信者メール", user.map(SysUser::getEmail).orElse(""));
        values.put("送信者電話", user.map(SysUser::getPhone).orElse(""));
        values.put("自社名", company.name());
        values.put("郵便番号", company.postalCode());
        values.put("住所", company.address());
        values.put("自社電話", company.phone());
        values.put("ホームページ", company.url());
        values.replaceAll((k, v) -> v == null ? "" : v);
        return values;
    }

    /**
     * {項目名} を置き換える。知らない項目はそのまま残す。署名の「TEL：{送信者電話}」のように、差し込み項目があって
     * その値がすべて空の行は削除する（未登録の項目で空の行やラベルだけの行が残らないように）。差し込みのある行は前後の空白を詰める
     */
    public static String fill(String template, Map<String, String> values) {
        return template.lines()
                .filter(line -> !allKnownAndBlank(line, values))
                .map(line -> {
                    if (!PLACEHOLDER.matcher(line).find()) return line;
                    var result = line;
                    for (var e : values.entrySet())
                        result = result.replace("{" + e.getKey() + "}", Objects.toString(e.getValue(), ""));
                    // 一部の項目が空のとき前後に残る空白を詰める（「{送信者部署}　{送信者}」で部署がない等）
                    return result.strip();
                })
                .collect(Collectors.joining("\n"));
    }

    private static boolean allKnownAndBlank(String line, Map<String, String> values) {
        var m = PLACEHOLDER.matcher(line);
        var found = false;
        while (m.find()) {
            if (!values.containsKey(m.group(1))) return false;
            var value = values.get(m.group(1));
            if (value != null && !value.isBlank()) return false;
            found = true;
        }
        return found;
    }

    private Optional<SysUser> currentUser() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) return Optional.empty();
        try {
            return users.findById(UUID.fromString(auth.getName()));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }
}
