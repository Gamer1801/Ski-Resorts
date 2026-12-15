-- Erst nach Installation der neuen Edge Function und der Sperr-SQL ausführen.
-- Bestehenden Auftrag ändern; URL, Vault-Schlüssel und andere Aufträge bleiben erhalten.
begin;
do $$
declare job bigint;
begin
 select jobid into strict job from cron.job where jobname = 'kaiserstein-operations';
 perform cron.alter_job(job_id := job, schedule := '* * * * *');
end;
$$;
commit;
select jobid, jobname, schedule, active from cron.job where jobname = 'kaiserstein-operations';
