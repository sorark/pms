package com.sorark.pms.partner;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.bank.BankMaster;
import com.sorark.pms.employee.BankAccountDtos.BankAccountRequest;
import com.sorark.pms.partner.PartnerDtos.PartnerBankAccountResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.notification.Notification;
import com.sorark.raku.system.notification.NotificationService;
import com.sorark.raku.system.permission.PermissionHolders;
import com.sorark.raku.system.user.UserNames;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 取引先の振込口座（支払先）。協力会社のみ登録できる。登録・変更・削除は他の口座担当（partner:bank）に通知する：
 * 支払先の口座が知らないうちに書き換えられる不正に気付けるように。
 */
@Service
@Transactional(readOnly = true)
public class PartnerBankAccountService {

    static final String REGISTERED = "partner.bankAccount.registered";
    static final String CHANGED = "partner.bankAccount.changed";
    static final String DELETED = "partner.bankAccount.deleted";

    private final PartnerBankAccountRepository repository;
    private final PartnerRepository partners;
    private final NotificationService notifications;
    private final PermissionHolders holders;
    private final UserNames userNames;
    private final BankMaster banks;

    public PartnerBankAccountService(
            PartnerBankAccountRepository repository,
            PartnerRepository partners,
            NotificationService notifications,
            PermissionHolders holders,
            UserNames userNames,
            BankMaster banks) {
        this.repository = repository;
        this.partners = partners;
        this.notifications = notifications;
        this.holders = holders;
        this.userNames = userNames;
        this.banks = banks;
    }

    /** 未登録の場合は空 */
    public Optional<PartnerBankAccountResponse> get(UUID partnerId) {
        partner(partnerId);
        return repository.findByPartnerId(partnerId).map(this::toResponse);
    }

    /** 登録（version なし）または変更（version あり） */
    @Transactional
    public PartnerBankAccountResponse save(UUID partnerId, BankAccountRequest request) {
        var r = request.normalized();
        r = r.withNames(banks.names(r.bankCode(), r.branchCode()));
        if (!BankAccountRequest.HOLDER.matcher(r.accountHolder()).matches())
            throw ApiException.badRequest("validation.accountHolder").withField("accountHolder");
        var partner = partner(partnerId);
        var current = repository.findByPartnerId(partnerId);
        PartnerBankAccount account;
        if (current.isEmpty()) {
            // 支払先の口座は協力会社のみ（顧客だけの取引先には登録しない）
            if (!partner.isSupplier()) throw ApiException.badRequest("error.partnerNotSupplier");
            // 画面を開いた後に他の人が削除した場合
            if (r.version() != null) throw new ApiException(HttpStatus.CONFLICT, OptimisticLock.ERROR_CODE);
            account = repository.save(new PartnerBankAccount(partnerId, r));
        } else {
            account = current.get();
            // version なし＝登録のつもりだったが、他の人が先に登録した
            if (r.version() == null) throw new ApiException(HttpStatus.CONFLICT, OptimisticLock.ERROR_CODE);
            OptimisticLock.check(r.version(), account.getVersion());
            account.update(r);
        }
        repository.flush();
        notifyHolders(partner, current.isEmpty() ? REGISTERED : CHANGED);
        return toResponse(account);
    }

    @Transactional
    public void delete(UUID partnerId, long version) {
        var partner = partner(partnerId);
        var account = repository
                .findByPartnerId(partnerId)
                .orElseThrow(() -> ApiException.notFound("error.bankAccountNotFound"));
        OptimisticLock.check(version, account.getVersion());
        repository.delete(account);
        notifyHolders(partner, DELETED);
    }

    /** 取引先の削除時（PartnerService から、同一事务） */
    void deleteByPartner(UUID partnerId) {
        repository.findByPartnerId(partnerId).ifPresent(repository::delete);
    }

    /** 操作した人以外の口座担当に通知（メールも送る） */
    private void notifyHolders(Partner partner, String type) {
        var actor = actorId();
        notifications.notify(
                holders.recipients(PmsPermissions.PARTNER_BANK, Set.of(actor)),
                Notification.of(type, userNames.ofIds(List.of(actor)).name(actor), partner.getName())
                        .link("/partners/" + partner.getId())
                        .withMail());
    }

    private static UUID actorId() {
        return UUID.fromString(
                SecurityContextHolder.getContext().getAuthentication().getName());
    }

    private Partner partner(UUID id) {
        return partners.findById(id).orElseThrow(() -> ApiException.notFound("error.partnerNotFound"));
    }

    private PartnerBankAccountResponse toResponse(PartnerBankAccount a) {
        return PartnerBankAccountResponse.from(a, userNames.of(a));
    }
}
