-- Entfernt die Reste der Server-KI (Credits, Nutzungsverlauf, «Interesse»-Einträge).
-- NICHT automatisch ausgeführt. Der Nutzer führt es selbst aus (Supabase SQL-Editor), erst NACHDEM
-- die Version ohne src/ai live ist: Die alte Version legt die Tabellen beim ersten Aufruf neu an.
-- Die Tabellen sind unabhängig von relvo_docs, nichts anderes hängt daran (keine Fremdschlüssel).

-- 1. Vorher ansehen (nur lesen)
select 'ai_accounts' as t, count(*) from ai_accounts
union all select 'ai_usage_log', count(*) from ai_usage_log
union all select 'interest-Einträge', count(*) from relvo_docs where kind = 'settings' and id like 'interest:%';

-- 2. Optional: Sicherung in eigene Tabellen (nach dem Löschen von Hand entfernen, wenn nicht mehr gebraucht)
-- create table ai_accounts_backup as select * from ai_accounts;
-- create table ai_usage_log_backup as select * from ai_usage_log;

-- 3. Löschen, alles in einer Transaktion. Ohne CASCADE: bricht ab, falls doch etwas daran hängt.
begin;
drop table if exists ai_usage_log;
drop table if exists ai_accounts;
delete from relvo_docs where kind = 'settings' and id like 'interest:lenzo-model:%';
commit;

-- 4. Danach prüfen: erwartet 0 Zeilen
select table_name from information_schema.tables where table_schema = 'public' and table_name like 'ai\_%';
