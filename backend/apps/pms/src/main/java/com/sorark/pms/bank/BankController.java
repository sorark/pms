package com.sorark.pms.bank;

import com.sorark.pms.bank.BankDtos.BankOption;
import com.sorark.pms.bank.BankDtos.BranchOption;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 金融機関・支店マスタの検索（振込口座の入力欄の選択肢。公開情報なのでログインのみで可） */
@RestController
@RequestMapping("/api/banks")
public class BankController {

    private final BankMaster master;

    public BankController(BankMaster master) {
        this.master = master;
    }

    /** コード（前方一致）・名称・カナ・ローマ字で検索、最大 50 件 */
    @GetMapping
    public List<BankOption> banks(@RequestParam(required = false) String keyword) {
        return master.searchBanks(keyword);
    }

    /** 指定した金融機関の支店をコード（前方一致）・名称・カナ・ローマ字で検索、最大 50 件 */
    @GetMapping("/{bankCode}/branches")
    public List<BranchOption> branches(@PathVariable String bankCode, @RequestParam(required = false) String keyword) {
        return master.searchBranches(bankCode, keyword);
    }
}
