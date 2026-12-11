package com.sorark.pms.payable;

import com.sorark.pms.payable.PayableDtos.PayableSummary;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 買掛金残高（参照 payable:view）。 */
@RestController
@RequestMapping("/api/payables")
public class PayableController {

    private final PayableService service;

    public PayableController(PayableService service) {
        this.service = service;
    }

    /** 仕入先別の買掛金残高（基準日は今日） */
    @GetMapping
    @PreAuthorize("hasAuthority('payable:view')")
    public PayableSummary summary() {
        return service.summary();
    }
}
