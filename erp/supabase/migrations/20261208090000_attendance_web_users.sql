-- 2026-12-08 대표 지시: PC 프로그램을 설치할 수 없는 컴퓨터를 쓰는 팀원은 웹브라우저에서도 출근 확인
-- app_settings 'attendance_web_users' = 사용자 id 배열(jsonb). 이 사람만 'PC 프로그램에서만' 규칙을 건너뜀.
-- 사무실 인터넷(회사 IP) 확인은 그대로. 명단은 운영 DB 에만 둔다.
create or replace function private.office_reason(p_uid uuid, p_source text, p_device text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_desktop_only boolean;
  v_web_ok boolean;
  v_admin boolean := exists (select 1 from public.profiles p where p.id = p_uid and p.role = 'admin');
begin
  select coalesce((s.value)::text = 'true', false) into v_desktop_only from public.app_settings s where s.key = 'attendance_desktop_only';
  select coalesce(s.value @> to_jsonb(p_uid::text), false) into v_web_ok
    from public.app_settings s where s.key = 'attendance_web_users' and jsonb_typeof(s.value) = 'array';
  if coalesce(v_desktop_only, false) and p_source <> 'desktop' and not coalesce(v_web_ok, false) then
    return '출근은 회사 PC 의 인트라넷 프로그램에서 확인해 주세요. (브라우저 · 휴대폰은 출근 확인이 안 됩니다)';
  end if;
  if not private.is_office_ip(private.request_ip()) then
    return '사무실 인터넷이 아닙니다. 회사에 와서 확인하거나, 외근 · 재택은 전날까지 신청 · 승인을 받아 주세요.';
  end if;
  if p_source = 'desktop' and p_device is not null and char_length(p_device) between 8 and 80 then
    if not exists (select 1 from public.attendance_devices d where d.user_id = p_uid) or v_admin then
      insert into public.attendance_devices (user_id, device_id, label)
      values (p_uid, p_device, case when v_admin then '관리자 PC (자동 등록)' else '처음 출근한 회사 PC' end)
      on conflict do nothing;
    elsif not exists (select 1 from public.attendance_devices d where d.user_id = p_uid and d.device_id = p_device) then
      return '등록된 회사 PC 가 아닙니다. PC 를 바꿨다면 관리자에게 회사 PC 등록 초기화를 요청해 주세요.';
    end if;
  end if;
  return null;
end $function$;
