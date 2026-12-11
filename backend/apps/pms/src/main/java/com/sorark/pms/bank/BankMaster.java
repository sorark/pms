package com.sorark.pms.bank;

import com.sorark.pms.bank.BankDtos.BankNames;
import com.sorark.pms.bank.BankDtos.BankOption;
import com.sorark.pms.bank.BankDtos.BranchOption;
import com.sorark.raku.core.error.ApiException;
import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * 金融機関・支店マスタ（表 bank / bank_branch，初期データは迁移 V4）。参照のみ。
 * 検索はコードの前方一致、または名称・カナ・ローマ字の部分一致（平仮名・半角カナ・小書き仮名・全角英数の違いは無視）。
 */
@Service
public class BankMaster {

    /** 1 回の検索で返す件数 */
    static final int LIMIT = 50;

    private final JdbcClient jdbc;

    public BankMaster(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** keyword が空の場合はコード順の先頭（主要行） */
    public List<BankOption> searchBanks(String keyword) {
        var k = searchText(keyword == null ? "" : keyword);
        return jdbc.sql("""
                        select code, name, kana from bank
                        where :k = '' or code like :k || '%' or search like '%' || :k || '%'
                        order by (code = :k) desc, code
                        limit :limit
                        """)
                .param("k", k)
                .param("limit", LIMIT)
                .query(BankOption.class)
                .list();
    }

    public List<BranchOption> searchBranches(String bankCode, String keyword) {
        var k = searchText(keyword == null ? "" : keyword);
        return jdbc.sql("""
                        select code, name, kana from bank_branch
                        where bank_code = :bank
                          and (:k = '' or code like :k || '%' or search like '%' || :k || '%')
                        order by (code = :k) desc, code
                        limit :limit
                        """)
                .param("bank", bankCode)
                .param("k", k)
                .param("limit", LIMIT)
                .query(BranchOption.class)
                .list();
    }

    /**
     * 口座登録時の確認：コードがマスタにない場合は 400（項目 bankCode / branchCode）。名称はマスタのものを使う
     */
    public BankNames names(String bankCode, String branchCode) {
        return names(bankCode, branchCode, "");
    }

    /** fieldPrefix：入れ子の項目のとき（payer. など）エラーの項目名に付ける */
    public BankNames names(String bankCode, String branchCode, String fieldPrefix) {
        var bank = jdbc.sql("select name from bank where code = :code")
                .param("code", bankCode)
                .query(String.class)
                .optional()
                .orElseThrow(() -> ApiException.badRequest("error.bankNotFound").withField(fieldPrefix + "bankCode"));
        var branch = jdbc.sql("select name from bank_branch where bank_code = :bank and code = :code")
                .param("bank", bankCode)
                .param("code", branchCode)
                .query(String.class)
                .optional()
                .orElseThrow(
                        () -> ApiException.badRequest("error.branchNotFound").withField(fieldPrefix + "branchCode"));
        return new BankNames(bank, branch);
    }

    /** 金融機関名・支店名のカナ（全銀データ用）。マスタにないものは空 */
    public BankNames kana(String bankCode, String branchCode) {
        var bank = jdbc.sql("select kana from bank where code = :code")
                .param("code", bankCode)
                .query(String.class)
                .optional()
                .orElse("");
        var branch = jdbc.sql("select kana from bank_branch where bank_code = :bank and code = :code")
                .param("bank", bankCode)
                .param("code", branchCode)
                .query(String.class)
                .optional()
                .orElse("");
        return new BankNames(bank, branch);
    }

    /** 検索用の文字列（迁移 V4 の search 列と同じ規則）：NFKC・小文字・平仮名→片仮名・小書き仮名→大きい仮名・長音→「-」・空白除去 */
    static String searchText(String s) {
        var n = Normalizer.normalize(s, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        var sb = new StringBuilder(n.length());
        for (var c : n.toCharArray()) {
            if (c >= 'ぁ' && c <= 'ゖ') c = (char) (c + 0x60);
            int i = SMALL.indexOf(c);
            if (i >= 0) c = LARGE.charAt(i);
            if (c == 'ー') c = '-';
            if (!Character.isWhitespace(c)) sb.append(c);
        }
        // like のワイルドカードは文字として扱う
        return sb.toString().replace("\\", "").replace("%", "").replace("_", "");
    }

    private static final String SMALL = "ァィゥェォッャュョヮヵヶ";
    private static final String LARGE = "アイウエオツヤユヨワカケ";
}
