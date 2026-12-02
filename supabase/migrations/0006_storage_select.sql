-- Removing a file through the API needs a select policy too; without it, replaced photos stayed in storage.
drop policy if exists "shuttle img admin select" on storage.objects;
create policy "shuttle img admin select" on storage.objects for select to authenticated
  using (bucket_id = 'shuttles' and public.is_admin(((storage.foldername(name))[1])::uuid));
