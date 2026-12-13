create or replace function public.research_secret(p_name text)
returns text language sql stable security definer set search_path to 'public','vault' as $$
  select decrypted_secret from vault.decrypted_secrets
  where btrim(name, E' \t\r\n') = p_name
  order by (name = p_name) desc, updated_at desc limit 1
$$;
create or replace function public.research_keys_status()
returns jsonb language sql stable security definer set search_path to 'public','vault' as $$
  with s as (select btrim(name, E' \t\r\n') n from vault.secrets)
  select jsonb_build_object(
    'GEMINI_API_KEY(사용 중지)', exists(select 1 from s where n='GEMINI_API_KEY'),
    'DATA_GO_KR_KEY', exists(select 1 from s where n='DATA_GO_KR_KEY'),
    'SEOUL_DATA_KEY', exists(select 1 from s where n='SEOUL_DATA_KEY'),
    'NCP_APIGW (네이버)', exists(select 1 from s where n='NCP_APIGW_API_KEY') and exists(select 1 from s where n='NCP_APIGW_API_KEY_ID'),
    'KOSIS_KEY', exists(select 1 from s where n='KOSIS_KEY'),
    'JUSO_SEARCH_KEY (도로명주소 검색)', exists(select 1 from s where n='JUSO_SEARCH_KEY'),
    'JUSO_COORD_KEY (좌표제공 검색)', exists(select 1 from s where n='JUSO_COORD_KEY'),
    'JUSO_MAP_KEY (지도제공 검색)', exists(select 1 from s where n='JUSO_MAP_KEY'),
    'JUSO_POPUP_KEY (도로명주소 팝업)', exists(select 1 from s where n='JUSO_POPUP_KEY'),
    'JUSO_COORD_POPUP_KEY (좌표제공 팝업)', exists(select 1 from s where n='JUSO_COORD_POPUP_KEY'))
$$;;

