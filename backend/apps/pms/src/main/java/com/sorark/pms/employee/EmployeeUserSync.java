package com.sorark.pms.employee;

import com.sorark.raku.system.user.SysUserRepository;
import java.util.Objects;
import org.springframework.stereotype.Component;

/**
 * 社員の氏名・メール・電話を登録ユーザーに反映する（账号创建时从社員复制，之后社員侧变更时同步）。氏名は常に社員に合わせ、メール・電話は社員側で変わったときだけ
 * 反映する（用户管理画面で個別に変えた値を、関係のない社員の編集で上書きしないように）。呼び出し側の事務の中で使う
 */
@Component
class EmployeeUserSync {

    private final SysUserRepository users;

    EmployeeUserSync(SysUserRepository users) {
        this.users = users;
    }

    /** 変更前の値（before）と変更後の社員を比べて反映する */
    void sync(Employee employee, String beforeEmail, String beforePhone) {
        if (employee.getUserId() == null) return;
        users.findById(employee.getUserId()).ifPresent(user -> {
            var email = Objects.equals(beforeEmail, employee.getEmail()) ? user.getEmail() : employee.getEmail();
            var phone = Objects.equals(beforePhone, employee.getPhone()) ? user.getPhone() : employee.getPhone();
            if (Objects.equals(user.getName(), employee.getName())
                    && Objects.equals(user.getEmail(), email)
                    && Objects.equals(user.getPhone(), phone)) return;
            user.update(employee.getName(), email, phone, user.getRoleIds(), user.getStatus());
        });
    }
}
