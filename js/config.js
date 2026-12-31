// اسم التطبيق وثوابته — المكان الوحيد (manifest.webmanifest ملف ثابت، واختبار يتأكد أنه مطابق)
export const APP_NAME = 'مدار 2027';
export const VERSION = '1.3.0'; // لازم تطابق VERSION في sw.js
export const KEY = 'madar2027:data';
export const CORRUPT_KEY = 'madar2027:corrupt';
export const PRE_MIGRATE_KEY = 'madar2027:pre-migrate';
export const SCHEMA = 1;
export const LAT = 21.4858, LNG = 39.1925, TZ = 3; // جدة، والسعودية ما فيها توقيت صيفي
