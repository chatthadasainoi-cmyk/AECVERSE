-- ปิดช่องโหว่ storage ของ AEC VERSE
-- เดิม bucket "models" ให้ role anon (คือใครก็ได้ที่ก๊อป key จากหน้าเว็บ) อ่านรายชื่อ เขียนทับ และลบไฟล์ได้ทุกไฟล์
--
-- รันหลังจาก deploy server เวอร์ชันใหม่ขึ้น production แล้วเท่านั้น
-- (server เก่าบันทึกข้อมูลด้วย anon key ถ้ารันก่อนจะบันทึกอะไรไม่ได้เลย)
--
-- ลำดับ
--   1) deploy แล้วดูว่า bucket "app-data" มีไฟล์ *_v1.json ครบ:
--        select name, updated_at from storage.objects where bucket_id = 'app-data';
--   2) ลบไฟล์ *_v1.json / *_dev.json ตัวเดิมใน bucket "models" (ลบผ่านหน้า Storage ใน Dashboard)
--   3) รันคำสั่งข้างล่างนี้
--
-- การเปิดดูโมเดลและร่างตัวละครผ่าน public URL ยังใช้ได้เหมือนเดิม เพราะ bucket เป็น public
begin;
drop policy if exists "allow public uploads 1hcrz3e_0" on storage.objects;
drop policy if exists "allow public uploads 1hcrz3e_1" on storage.objects;
drop policy if exists "allow public uploads 1hcrz3e_2" on storage.objects;
drop policy if exists "allow public uploads 1hcrz3e_3" on storage.objects;
commit;

-- ต้องไม่เหลือแถวใดที่เปิดให้ anon / public
select policyname, cmd, roles from pg_policies where schemaname = 'storage' and tablename = 'objects';
