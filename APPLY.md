# تطبيق تعديلات إشعار الإيميل

انسخي الملفات الموجودة داخل هذه الحزمة إلى جذر مشروع `maramrate-site` مع الحفاظ على نفس المسارات، ووافقي على استبدال الملفات الموجودة:

- `server/email.ts`
- `server/routers.ts`
- `server/_core/env.ts`
- `README.md`
- `TODO.md`

بعد ذلك شغّلي:

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm build
```

## متغيرات البيئة المطلوبة للإرسال

أضيفي هذه المتغيرات في إعدادات السيرفر، وليس داخل GitHub أو الكود:

```env
RESEND_API_KEY=ضع_مفتاح_Resend_هنا
EMAIL_FROM=onboarding@resend.dev
NOTIFICATION_EMAIL=maramesmaeil353@gmail.com
```

`RESEND_API_KEY` هو المتغير الأساسي. إذا لم يكن موجودًا، سيستمر حفظ التقييم في قاعدة البيانات لكن لن يُرسل إشعار.

للاختبار المجاني في Resend، استخدمي عنوان `onboarding@resend.dev`، وقد يتطلب Resend أن يكون بريد المستلم هو البريد المرتبط بحساب Resend التجريبي. للإرسال من عنوانك الخاص لاحقًا، استخدمي عنوانًا موثّقًا في Resend بدلًا منه.
