# jan9

Static page. Everything personal lives in `data/` as AES-GCM ciphertext; the
key is derived from a password in the browser with PBKDF2-SHA256 (310k) and
never leaves the device. Plain files contain only the lock screen and the
decryption code.

Rebuild after changing photos/text/audio:

    python3 tools/prep.py <raw-photos-dir> <src-dir>/photos
    node tools/build.mjs <src-dir> .

## الشات (اتضاف ٩ ديسمبر)

بعد القفل فيه اختيارين: «الصور» (القصة زي ما هي) و«الشات».

- المشروع: Supabase `wixfqinswfwktesxdanm` (منفصل تمامًا عن مشروع المتجر). المفتاح المنشور في `assets/js/app.js` (`SB_URL`/`SB_KEY`).
- الجداول: `chat_profiles`, `chat_conversations`, `chat_messages`, `chat_clears`, `chat_presence`، ودالة `chat_open(p_other)` و`chat_is_member`، وترايجر `chat_on_new_user` على `auth.users`، وترايجر `chat_msg_guard` (بيمنع تغيير هوية الرسالة).
- التخزين: بكت `chat-media` خاص، مسار `<conversation_id>/<uuid>.bin`، وسياسات RLS على `storage.objects`.
- التشفير: نفس مفتاح كلمة السر (PBKDF2 ٦٠٠ ألف). النص: base64(iv||ciphertext) في `body`. الميديا: أول ١٢ بايت iv والباقي ciphertext، مرفوعة كـ `application/octet-stream`.
- الدخول: Supabase Auth بإيميل محسوب = sha256('jan9:'+اسم مطبّع)[0:26]@chat.jan9.local، وتأكيد الإيميل مقفول في إعدادات المشروع. الاسم محفوظ في `localStorage` (`jan9.chat.name`) والجلسة في `jan9.chat.sess`.
- الحضور: العميل بيكتب صف في `chat_presence` كل ٥ ثواني (`last_seen`, `typing_until`, `recording_until`)، والطرف التاني بيقراه كل ٣ ثواني مع الرسايل (مفيش realtime، كله polling).
- «حذف الشات من عندي» = صف في `chat_clears`، وسياسة القراءة بتخفي أي رسالة أقدم من `cleared_at` لصاحبها بس.
- حذف رسالة = `deleted_at` (تتشال للطرفين) + حذف ملف الميديا من البكت لو فيه.
- البناء: `node tools/ship.mjs` (بيهشّر app.js و site.css ويعمل `start-<hash>.html` جديد من غير ما يلمس `data/`).
