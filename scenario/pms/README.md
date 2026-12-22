# PMS 业务流程测试（临时，纳品前删除）

> **这个目录是测试用的临时内容，纳品（交付）前整个删除 `scenario/`。** 里面的人名、取引先、金额都是虚构的测试数据。

在一个空的 PMS 环境（演示数据关闭 `APP_DEMO_DATA=false`）上，以各角色的用户身份通过接口走完业务流程：
管理员建基础数据 → 人事设定工资等 → 营业建项目・受注・发注 → 每月的作业时间・经费・请求・入金・仕入・支付・工资 → 年末调整，
最后检查通知、邮件、权限等。每一步的结果写入 `out/results.jsonl`，建好的数据 ID 存在 `out/state.json`（可以中断后接着运行，已做过的步骤会跳过）。

## 运行

需要 Node.js（mise 管理的版本即可）。

```bash
cd scenario/pms
export PMS_BASE=http://192.168.3.66        # 对象环境（默认即此地址）
export PMS_ADMIN_PASSWORD='…'              # admin 的初始密码（.env 的 APP_ADMIN_PASSWORD）
# 测试用户的密码统一为 lib.mjs 的 USER_PASSWORD

node phase1-admin.mjs     # 公司信息・日历・部署・役職・取引先・角色・权限规则・社员与账号・设置密码链接
node phase2-hr.mjs        # 料率・税额表（nta/ 中的国税厅月额表）・工资・住民税・原价单价・口座・年休
node phase2b.mjs          # 本人变更申请（个人信息・口座）
node phase3-sales.mjs     # 项目・受注・预算・发注 + 承认
for m in 2026-10 2026-11 2026-12; do
  node worktime.mjs $m && node expense.mjs $m && node billing.mjs $m && node payroll.mjs $m
done
node yearend.mjs declare && node yearend-approve.mjs && node yearend.mjs result
node phase10-review.mjs   # 通知・邮件・权限・删除限制等的检查
node ui-smoke.mjs         # 各角色登录画面逐页打开（Playwright，用 frontend/apps/pms 的依赖），截图在 out/shots/
```

重新测试时先清空环境的数据（服务器上 `docker compose down -v` 后再启动）并删除 `out/`。

`nta/` 是国税厅公开的源泉征收税额表（月额表）：`01-07.xls` 为令和 8 年分原件，`2026.xlsx` 是把它转换成 .xlsx 的文件，`2027.xlsx` 为令和 9 年分。
