-- 取引先コードを T00001 形式から T001 形式（T + 3 桁）に変更する。
-- 既存の T + 5 桁のコードを数値部分はそのままに桁数だけ詰める（1000 以上は桁が増えるだけで、lpad で切り詰めない）。
-- 数値部分は採番シーケンスで一意なので、変換後も重複しない。シーケンスはそのまま続ける。
update partner
set code = 'T' || lpad((substring(code from 2))::int::text, greatest(3, length((substring(code from 2))::int::text)), '0')
where code ~ '^T[0-9]{5}$';
