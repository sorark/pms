package com.sorark.pms.position;

import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.position.PositionDtos.PositionRequest;
import com.sorark.pms.position.PositionDtos.PositionResponse;
import com.sorark.pms.rolerule.RoleRuleRepository;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.user.UserNames;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class PositionService {

    private final PositionRepository repository;
    private final EmployeeRepository employees;
    private final RoleRuleRepository roleRules;
    private final UserNames userNames;

    public PositionService(
            PositionRepository repository,
            EmployeeRepository employees,
            RoleRuleRepository roleRules,
            UserNames userNames) {
        this.repository = repository;
        this.employees = employees;
        this.roleRules = roleRules;
        this.userNames = userNames;
    }

    public List<PositionResponse> list() {
        var positions = repository.findAllByOrderBySortAscCodeAsc();
        var names = userNames.of(positions);
        return positions.stream().map(p -> PositionResponse.from(p, names)).toList();
    }

    @Transactional
    public PositionResponse create(PositionRequest request) {
        var r = request.normalized();
        if (repository.existsByCodeIgnoreCase(r.code()))
            throw ApiException.conflict("error.codeExists").withField("code");
        return toResponse(repository.save(new Position(r.code(), r.name(), r.sort())));
    }

    @Transactional
    public PositionResponse update(UUID id, PositionRequest request) {
        var r = request.normalized();
        var position = find(id);
        OptimisticLock.check(r.version(), position.getVersion());
        if (repository.existsByCodeIgnoreCaseAndIdNot(r.code(), id))
            throw ApiException.conflict("error.codeExists").withField("code");
        position.update(r.code(), r.name(), r.sort());
        repository.flush();
        return toResponse(position);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var position = find(id);
        OptimisticLock.check(version, position.getVersion());
        if (employees.existsByPositionId(id)) throw ApiException.conflict("error.positionInUse");
        if (roleRules.existsByPositionId(id)) throw ApiException.conflict("error.positionInRoleRule");
        repository.delete(position);
    }

    private PositionResponse toResponse(Position position) {
        return PositionResponse.from(position, userNames.of(position));
    }

    private Position find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.positionNotFound"));
    }
}
