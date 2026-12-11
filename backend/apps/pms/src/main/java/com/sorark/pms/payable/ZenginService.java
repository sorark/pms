package com.sorark.pms.payable;

import com.sorark.pms.bank.BankMaster;
import com.sorark.pms.company.CompanyService;
import com.sorark.pms.company.PayerAccount;
import com.sorark.pms.employee.BankAccountType;
import com.sorark.pms.partner.Partner;
import com.sorark.pms.partner.PartnerBankAccount;
import com.sorark.pms.partner.PartnerBankAccountRepository;
import com.sorark.pms.partner.PartnerRepository;
import com.sorark.pms.payment.PaymentMethod;
import com.sorark.raku.core.error.ApiException;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.nio.charset.Charset;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.Currency;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 全銀協フォーマットの総合振込データ（固定長 120 バイト、Shift_JIS、レコードごとに CRLF）。
 * ヘッダー（振込元）・データ（支払ごとに 1 件、振込先は取引先の振込口座）・トレーラー（件数・合計）・エンド。
 *
 * <p>対象：振込の支払・同じ支払日（取組日）・円建て。振込元（自社情報）と全取引先の振込口座が登録されていること。
 */
@Service
@Transactional(readOnly = true)
public class ZenginService {

    /** 一回に出力できる支払の件数 */
    public static final int MAX = 1000;

    private static final Charset SJIS = Charset.forName("Shift_JIS");
    private static final Currency JPY = Currency.getInstance("JPY");
    private static final BigDecimal MAX_AMOUNT = new BigDecimal("9999999999");

    private final SupplierPaymentService payments;
    private final PartnerRepository partners;
    private final PartnerBankAccountRepository accounts;
    private final CompanyService company;
    private final BankMaster banks;

    public ZenginService(
            SupplierPaymentService payments,
            PartnerRepository partners,
            PartnerBankAccountRepository accounts,
            CompanyService company,
            BankMaster banks) {
        this.payments = payments;
        this.partners = partners;
        this.accounts = accounts;
        this.company = company;
        this.banks = banks;
    }

    /** 全銀データ：ファイル名と内容 */
    public record ZenginFile(String filename, byte[] content, int count, BigDecimal total) {}

    public ZenginFile transferFile(List<UUID> ids) {
        if (ids == null || ids.isEmpty()) throw ApiException.badRequest("error.zenginEmpty");
        if (new HashSet<>(ids).size() > MAX) throw ApiException.badRequest("error.zenginTooMany");
        var list = payments.findAll(ids);
        var payer = company.profile().map(c -> c.getPayer()).orElse(null);
        if (payer == null) throw ApiException.badRequest("error.zenginPayerMissing");
        var date = list.getFirst().getPaymentDate();
        for (var p : list) {
            if (p.getMethod() != PaymentMethod.TRANSFER) throw ApiException.badRequest("error.zenginNotTransfer");
            if (!p.getCurrency().equals(JPY)) throw ApiException.badRequest("error.zenginCurrency");
            if (!p.getPaymentDate().equals(date)) throw ApiException.badRequest("error.zenginDateMixed");
            if (p.getAmount().compareTo(MAX_AMOUNT) > 0) throw ApiException.badRequest("error.zenginAmount");
        }
        var partnerMap =
                partners
                        .findAllById(
                                list.stream().map(SupplierPayment::getPartnerId).collect(Collectors.toSet()))
                        .stream()
                        .collect(Collectors.toMap(Partner::getId, Function.identity()));
        // 振込先は仕入先コード順
        var sorted = list.stream()
                .sorted(Comparator.comparing((SupplierPayment p) ->
                                partnerMap.get(p.getPartnerId()).getCode())
                        .thenComparing(SupplierPayment::getCreatedAt))
                .toList();

        var out = new StringBuilder();
        out.append(header(payer, date));
        var total = BigDecimal.ZERO;
        for (var p : sorted) {
            var partner = partnerMap.get(p.getPartnerId());
            var account = accounts.findByPartnerId(p.getPartnerId())
                    .orElseThrow(() ->
                            new ApiException(HttpStatus.BAD_REQUEST, "error.zenginAccountMissing", partner.getName()));
            out.append(data(account, p.getAmount(), partner));
            total = total.add(p.getAmount());
        }
        out.append(record("8" + ZenginText.number(sorted.size(), 6) + ZenginText.number(total.longValueExact(), 12)));
        out.append(record("9"));

        var bytes = new ByteArrayOutputStream();
        bytes.writeBytes(out.toString().getBytes(SJIS));
        return new ZenginFile(
                "zengin-" + date.format(DateTimeFormatter.BASIC_ISO_DATE) + ".txt",
                bytes.toByteArray(),
                sorted.size(),
                total);
    }

    /** ヘッダー：種別 21（総合振込）・コード区分 0（SJIS）・依頼人・取組日・振込元口座 */
    private String header(PayerAccount payer, LocalDate date) {
        var kana = banks.kana(payer.bankCode(), payer.branchCode());
        String name;
        try {
            name = ZenginText.convert(payer.clientName());
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "error.zenginCharacters", payer.clientName());
        }
        return record("1"
                + "21"
                + "0"
                + ZenginText.digits(payer.clientCode(), 10)
                + ZenginText.text(name, 40)
                + date.format(DateTimeFormatter.ofPattern("MMdd"))
                + ZenginText.digits(payer.bankCode(), 4)
                + ZenginText.text(ZenginText.convertOrBlank(kana.bankName()), 15)
                + ZenginText.digits(payer.branchCode(), 3)
                + ZenginText.text(ZenginText.convertOrBlank(kana.branchName()), 15)
                + accountType(payer.accountType())
                + ZenginText.digits(payer.accountNumber(), 7));
    }

    /** データ：振込先口座・受取人名・振込金額（新規コード 0、顧客コード・振込指定区分は空白） */
    private String data(PartnerBankAccount a, BigDecimal amount, Partner partner) {
        var kana = banks.kana(a.getBankCode(), a.getBranchCode());
        String holder;
        try {
            holder = ZenginText.convert(a.getAccountHolder());
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "error.zenginCharacters", partner.getName());
        }
        return record("2"
                + ZenginText.digits(a.getBankCode(), 4)
                + ZenginText.text(ZenginText.convertOrBlank(kana.bankName()), 15)
                + ZenginText.digits(a.getBranchCode(), 3)
                + ZenginText.text(ZenginText.convertOrBlank(kana.branchName()), 15)
                + "    "
                + accountType(a.getAccountType())
                + ZenginText.digits(a.getAccountNumber(), 7)
                + ZenginText.text(holder, 30)
                + ZenginText.number(amount.longValueExact(), 10)
                + "0");
    }

    /** 預金種目：1 普通・2 当座・4 貯蓄 */
    private static String accountType(BankAccountType type) {
        return switch (type) {
            case ORDINARY -> "1";
            case CHECKING -> "2";
            case SAVINGS -> "4";
        };
    }

    /** 120 バイトに空白で埋めて CRLF を付ける */
    private static String record(String content) {
        if (content.length() > 120) throw new IllegalStateException("zengin record too long: " + content.length());
        return ZenginText.text(content, 120) + "\r\n";
    }
}
