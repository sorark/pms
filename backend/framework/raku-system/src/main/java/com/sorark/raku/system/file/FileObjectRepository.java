package com.sorark.raku.system.file;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface FileObjectRepository extends JpaRepository<FileObject, UUID> {

    List<FileObject> findAllByIdIn(Collection<UUID> ids);
}
