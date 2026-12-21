-- 0018: Role enum: account roles

alter type public.staff_role add value if not exists 'accounts';
