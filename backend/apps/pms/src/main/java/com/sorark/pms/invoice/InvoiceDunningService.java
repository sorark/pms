package com.sorark.pms.invoice;

import com.sorark.pms.PmsPermissions;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.notification.Notification;
import com.sorark.raku.system.notification.NotificationService;
import com.sorark.raku.system.permission.PermissionHolders;
import java.time.Clock;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 督促：支払期限を過ぎて残高のある請求書を、営業担当と経理（invoice:issue）に系统内通知する。
 * 毎日の定時任务（{@link InvoiceDunningJob}）から呼ぶ。1 枚につき 1 回だけ通知する。
 */
@Service
public class InvoiceDunningService {

    static final String OVERDUE = "invoice.overdue";

    private final InvoiceRepository repository;
    private final InvoiceService invoices;
    private final PermissionHolders holders;
    private final NotificationService notifications;
    private final RakuSystemProperties system;
    private final Clock clock;

    public InvoiceDunningService(
            InvoiceRepository repository,
            InvoiceService invoices,
            PermissionHolders holders,
            NotificationService notifications,
            RakuSystemProperties system,
            Clock clock) {
        this.repository = repository;
        this.invoices = invoices;
        this.holders = holders;
        this.notifications = notifications;
        this.system = system;
        this.clock = clock;
    }

    /** 未通知の期限超過を通知し、通知した件数を返す */
    @Transactional
    public int notifyOverdue() {
        var today = LocalDate.now(clock.withZone(system.zone()));
        var targets = repository.findToDun(today);
        if (targets.isEmpty()) return 0;
        var accounting = holders.recipients(PmsPermissions.INVOICE_ISSUE, List.of());
        var now = clock.instant();
        for (var invoice : targets) {
            var recipients = new LinkedHashSet<>(accounting);
            var sales = invoices.salesUserId(invoice);
            if (sales != null) recipients.add(sales);
            var currency = invoice.getCurrency();
            var balance = Money.scaled(invoice.getTotal().subtract(invoice.getPaidAmount()), currency);
            notifications.notify(
                    List.copyOf(recipients),
                    Notification.of(
                                    OVERDUE,
                                    invoice.getNumber(),
                                    invoice.getBillTo().name(),
                                    invoice.getDueDate().toString(),
                                    InvoicePdfRenderer.moneyFormat(currency).format(balance))
                            .link("/invoices/" + invoice.getId()));
            invoice.markDunned(now);
        }
        repository.flush();
        return targets.size();
    }
}
