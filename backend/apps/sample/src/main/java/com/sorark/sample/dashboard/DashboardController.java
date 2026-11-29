package com.sorark.sample.dashboard;

import com.sorark.raku.system.user.SysUserRepository;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.IntStream;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 仪表盘：用户数为真实数据，其余为演示数据（接入业务后替换）。 */
@RestController
@RequestMapping("/api/dashboard")
public class DashboardController {

    public record Card(String key, long value, double delta) {}

    public record TrendPoint(String date, int visits, int orders) {}

    public record Stats(List<Card> cards, List<TrendPoint> trend) {}

    private final SysUserRepository users;

    public DashboardController(SysUserRepository users) {
        this.users = users;
    }

    @GetMapping("/stats")
    public Stats stats() {
        var today = LocalDate.now();
        var trend = IntStream.range(0, 14)
                .mapToObj(i -> {
                    var d = today.minusDays(13 - i);
                    return new TrendPoint(
                            d.getMonthValue() + "/" + d.getDayOfMonth(),
                            800 + (int) Math.round(Math.sin(i / 2.0) * 200 + i * 30),
                            120 + (int) Math.round(Math.cos(i / 3.0) * 40 + i * 6));
                })
                .toList();
        var last = trend.getLast();
        return new Stats(
                List.of(
                        new Card("users", users.count(), 12.5),
                        new Card("visits", last.visits(), 4.2),
                        new Card("orders", last.orders(), -2.1),
                        new Card("revenue", 28_430, 8.7)),
                trend);
    }
}
