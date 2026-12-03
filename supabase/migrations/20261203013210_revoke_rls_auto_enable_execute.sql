-- rls_auto_enable() 是 Supabase 後台「新表自動開啟 RLS」建立的事件觸發函式（由 ensure_rls 觸發器呼叫），
-- 預設 PUBLIC 可執行，因此出現在 /rest/v1/rpc/。觸發器執行時不檢查 EXECUTE 權限，收回後自動開 RLS 照常運作。
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
