package com.sorark.raku.system.file;

import java.util.UUID;
import org.springframework.security.core.Authentication;

/**
 * 文件访问规则。默认：登录即可下载（文件 ID 为随机 UUID，无法猜测）；上传者本人或超级管理员可以删除。
 * 业务系统需要更严格的规则（如只有能查看对应业务数据的人才能下载）时，声明自己的实现 Bean。
 */
public interface FileAccessPolicy {

    boolean canRead(FileObject file, Authentication auth);

    boolean canDelete(FileObject file, Authentication auth);

    FileAccessPolicy DEFAULT = new FileAccessPolicy() {
        @Override
        public boolean canRead(FileObject file, Authentication auth) {
            return auth != null && auth.isAuthenticated();
        }

        @Override
        public boolean canDelete(FileObject file, Authentication auth) {
            if (auth == null) return false;
            boolean admin = auth.getAuthorities().stream().anyMatch(a -> "*".equals(a.getAuthority()));
            return admin
                    || (file.getUploadedBy() != null
                            && file.getUploadedBy().toString().equals(auth.getName()));
        }
    };

    static UUID userId(Authentication auth) {
        try {
            return auth == null ? null : UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
