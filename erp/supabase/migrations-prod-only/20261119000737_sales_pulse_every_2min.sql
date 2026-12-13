select cron.alter_job((select jobid from cron.job where jobname = 'wkly_sales_pulse'), schedule := '*/2 * * * *')
where exists (select 1 from cron.job where jobname = 'wkly_sales_pulse');;

