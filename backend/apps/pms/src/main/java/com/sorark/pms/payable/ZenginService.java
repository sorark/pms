package com.sorark.pms.payable;

import com.sorark.pms.bank.BankMaster;
import com.sorark.pms.company.CompanyService;
import com.sorark.pms.company.PayerAccount;
import com.sorark.pms.employee.BankAccountType;
import com.sorark.pms.partner.Partner;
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
 * ヘッダー（振込元）・データ（振込ごとに 1 件）・トレーラー（件数・合計）・エンド。
 *
 * <p>仕入先への支払（振込の支払・同じ支払日・円建て、振込先は取引先の振込口座）と、経費精算（{@code write} を経費側から使う、
 * 振込先は社員の振込口座）で使う。振込元（自社情報）が登録されていること。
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

    /**
     * 振込 1 件：振込先口座・受取人名（カナに変換する）・金額。label はエラーで示す名前（取引先名・社員名）
     */
    public record Transfer(
            String bankCode,
            String branchCode,
            BankAccountType accountType,
            String accountNumber,
            String holder,
            BigDecimal amount,
            String label) {}

    /** 仕入先への支払（振込）の全銀データ */
    public ZenginFile transferFile(List<UUID> ids) {
        if (ids == null || ids.isEmpty()) throw ApiException.badRequest("error.zenginEmpty");
        if (new HashSet<>(ids).size() > MAX) throw ApiException.badRequest("error.zenginTooMany");
        var list = payments.findAll(ids);
        var date = list.getFirst().getPaymentDate();
        for (var p : list) {
            if (p.getMethod() != PaymentMethod.TRANSFER) throw ApiException.badRequest("error.zenginNotTransfer");
            if (!p.getCurrency().equals(JPY)) throw ApiException.badRequest("error.zenginCurrency");
            if (!p.getPaymentDate().equals(date)) throw ApiException.badRequest("error.zenginDateMixed");
        }
        var partnerMap =
                partners
                        .findAllById(
                                list.stream().map(SupplierPayment::getPartnerId).collect(Collectors.toSet()))
                        .stream()
                        .collect(Collectors.toMap(Partner::getId, Function.identity()));
        // 振込先は仕入先コード順
        var transfers = list.stream()
                .sorted(Comparator.comparing((SupplierPayment p) ->
                                partnerMap.get(p.getPartnerId()).getCode())
                        .thenComparing(SupplierPayment::getCreatedAt))
                .map(p -> {
                    var partner = partnerMap.get(p.getPartnerId());
                    var a = accounts.findByPartnerId(p.getPartnerId())
                            .orElseThrow(() -> new ApiException(
                                    HttpStatus.BAD_REQUEST, "error.zenginAccountMissing", partner.getName()));
                    return new Transfer(
                            a.getBankCode(),
                            a.getBranchCode(),
                            a.getAccountType(),
                            a.getAccountNumber(),
                            a.getAccountHolder(),
                            p.getAmount(),
                            partner.getName());
                })
                .toList();
        return write(date, transfers);
    }

    /**
     * 総合振込データを作る（取組日 date、振込は並び順のまま）。振込元は自社情報、金額は円（整数）であること。
     * 支払の種類（仕入・経費など）ごとの検査は呼び出し側で行う
     */
    public ZenginFile write(LocalDate date, List<Transfer> transfers) {
        return write("21", "zengin-", date, transfers);
    }

    /** 給与振込データ（種別 11）を作る。形式は総合振込と同じで、取組日は支給日。銀行との給与振込の契約が必要 */
    public ZenginFile writeSalary(LocalDate date, List<Transfer> transfers) {
        return write("11", "zengin-salary-", date, transfers);
    }

    private ZenginFile write(String kind, String prefix, LocalDate date, List<Transfer> transfers) {
        if (transfers.isEmpty()) throw ApiException.badRequest("error.zenginEmpty");
        if (transfers.size() > MAX) throw ApiException.badRequest("error.zenginTooMany");
        var payer = company.profile().map(c -> c.getPayer()).orElse(null);
        if (payer == null) throw ApiException.badRequest("error.zenginPayerMissing");
        var out = new StringBuilder();
        out.append(header(kind, payer, date));
        var total = BigDecimal.ZERO;
        for (var t : transfers) {
            if (t.amount().compareTo(MAX_AMOUNT) > 0) throw ApiException.badRequest("error.zenginAmount");
            out.append(data(t));
            total = total.add(t.amount());
        }
        out.append(
                record("8" + ZenginText.number(transfers.size(), 6) + ZenginText.number(total.longValueExact(), 12)));
        out.append(record("9"));

        var bytes = new ByteArrayOutputStream();
        bytes.writeBytes(out.toString().getBytes(SJIS));
        return new ZenginFile(
                prefix + date.format(DateTimeFormatter.BASIC_ISO_DATE) + ".txt",
                bytes.toByteArray(),
                transfers.size(),
                total);
    }

    /** ヘッダー：種別（21 総合振込 / 11 給与振込）・コード区分 0（SJIS）・依頼人・取組日・振込元口座 */
    private String header(String kind, PayerAccount payer, LocalDate date) {
        var kana = banks.kana(payer.bankCode(), payer.branchCode());
        String name;
        try {
            name = ZenginText.convert(payer.clientName());
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "error.zenginCharacters", payer.clientName());
        }
        return record("1"
                + kind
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
    private String data(Transfer t) {
        var kana = banks.kana(t.bankCode(), t.branchCode());
        String holder;
        try {
            holder = ZenginText.convert(t.holder());
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "error.zenginCharacters", t.label());
        }
        return record("2"
                + ZenginText.digits(t.bankCode(), 4)
                + ZenginText.text(ZenginText.convertOrBlank(kana.bankName()), 15)
                + ZenginText.digits(t.branchCode(), 3)
                + ZenginText.text(ZenginText.convertOrBlank(kana.branchName()), 15)
                + "    "
                + accountType(t.accountType())
                + ZenginText.digits(t.accountNumber(), 7)
                + ZenginText.text(holder, 30)
                + ZenginText.number(t.amount().longValueExact(), 10)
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
