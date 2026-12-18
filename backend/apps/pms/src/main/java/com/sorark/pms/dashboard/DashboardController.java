package com.sorark.pms.dashboard;

import com.sorark.pms.dashboard.DashboardDtos.DashboardResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/dashboard")
public class DashboardController {

    private final DashboardService service;

    public DashboardController(DashboardService service) {
        this.service = service;
    }

    /** ホーム（ログインのみ。権限のない部分は null） */
    @GetMapping
    public DashboardResponse get() {
        return service.get();
    }
}
