# PMS 业务流程测试（临时，纳品前删除）

> **这个目录是测试用的临时内容，纳品（交付）前整个删除 `scenario/`。** 里面的人名、取引先、金额都是虚构的测试数据。

在一个空的 PMS 环境（测试期间为 2025-01〜2026-12 的 2 年，工资从 2025-03 勤务月开始用系统计算）（演示数据关闭 `APP_DEMO_DATA=false`）上，以各角色的用户身份通过接口走完业务流程：
管理员建基础数据 → 人事设定工资等 → 营业建项目・受注・发注 → 每月的作业时间・经费・请求・入金・仕入・支付・工资 → 年末调整，
最后检查通知、邮件、权限等。每一步的结果写入 `out/results.jsonl`，建好的数据 ID 存在 `out/state.json`（可以中断后接着运行，已做过的步骤会跳过）。

## 运行

需要 Node.js（mise 管理的版本即可）。

```bash
cd scenario/pms
export PMS_BASE=http://192.168.3.66        # 对象环境（默认即此地址）
export PMS_ADMIN_PASSWORD='…'              # admin 的初始密码（.env 的 APP_ADMIN_PASSWORD）
# 测试用户的密码统一为 lib.mjs 的 USER_PASSWORD

node phase1-admin.mjs     # 公司信息・日历（含 2025 年祝日）・部署・役职・取引先・角色・权限规则・社员与账号・设置密码链接
node phase2-hr.mjs        # 料率・税额表（nta/）・工资（含管理监督者・昇给）・住民税・原价单价・口座・年休（导入时残日数）・导入前的给与支付
node phase3-sales.mjs     # 项目・预算
node months.mjs           # 2025-01〜2026-12 的 24 个月：季度初的受注更新与发注（发注日补登）、作业时间・经费・请求・入金・仕入・支付・工资（2026-11 工资前做年末调整申告）
node yearend.mjs result  # 年末调整的申告・承认在 months.mjs 的 2026-11 工资之前运行
node phase10-review.mjs   # 通知・邮件・权限・删除限制等的检查
node ui-smoke.mjs         # 各角色登录画面逐页打开（Playwright，用 frontend/apps/pms 的依赖），截图在 out/shots/
```

重新测试时先清空环境的数据（服务器上 `docker compose down -v` 后再启动）并删除 `out/`。

`nta/` 是国税厅公开的源泉征收税额表（月额表）：`2025.xls` 为令和 7 年分、`2026.xls` 为令和 8 年分（只有 .xls），`2027.xlsx` 为令和 9 年分。
