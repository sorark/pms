package com.sorark.pms.partner;

import com.sorark.pms.partner.PartnerDtos.ContactRequest;
import com.sorark.pms.partner.PartnerDtos.ContactResponse;
import com.sorark.pms.partner.PartnerDtos.PartnerOption;
import com.sorark.pms.partner.PartnerDtos.PartnerQuery;
import com.sorark.pms.partner.PartnerDtos.PartnerRequest;
import com.sorark.pms.partner.PartnerDtos.PartnerResponse;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 取引先（権限 partner:view / partner:edit）。先方担当者は取引先の下（操作日志的对象为取引先）。 */
@RestController
@RequestMapping("/api/partners")
public class PartnerController {

    private final PartnerService service;

    public PartnerController(PartnerService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('partner:view')")
    public PageResult<PartnerResponse> list(@ParameterObject PartnerQuery query) {
        return service.list(query);
    }

    /** 选择取引先的下拉框（社員の所属会社など）：コード・名称のみ、登录即可。type = customer / supplier */
    @GetMapping("/options")
    public List<PartnerOption> options(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) List<UUID> ids) {
        return service.options(keyword, type, ids);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('partner:view')")
    public PartnerResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('partner:edit')")
    @AuditLog(value = "partner.create", target = "partner")
    public PartnerResponse create(@Valid @RequestBody PartnerRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('partner:edit')")
    @AuditLog(value = "partner.update", target = "partner")
    public PartnerResponse update(@PathVariable UUID id, @Valid @RequestBody PartnerRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('partner:edit')")
    @AuditLog(value = "partner.delete", target = "partner")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }

    @GetMapping("/{id}/contacts")
    @PreAuthorize("hasAuthority('partner:view')")
    public List<ContactResponse> contacts(@PathVariable UUID id) {
        return service.contacts(id);
    }

    @PostMapping("/{id}/contacts")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('partner:edit')")
    @AuditLog(value = "partner.contact.create", target = "partner")
    public ContactResponse createContact(@PathVariable UUID id, @Valid @RequestBody ContactRequest request) {
        return service.createContact(id, request);
    }

    @PutMapping("/{id}/contacts/{contactId}")
    @PreAuthorize("hasAuthority('partner:edit')")
    @AuditLog(value = "partner.contact.update", target = "partner")
    public ContactResponse updateContact(
            @PathVariable UUID id, @PathVariable UUID contactId, @Valid @RequestBody ContactRequest request) {
        return service.updateContact(id, contactId, request);
    }

    @DeleteMapping("/{id}/contacts/{contactId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('partner:edit')")
    @AuditLog(value = "partner.contact.delete", target = "partner")
    public void deleteContact(@PathVariable UUID id, @PathVariable UUID contactId, @RequestParam long version) {
        service.deleteContact(id, contactId, version);
    }
}
