# محیط مشترک تیم برای مرورگر و مخازن/Skillهای خارجی

این تنظیمات داخل Git است؛ اعضای تیم با بازکردن همین Repository در Dev Container یا GitHub Codespaces محیط یکسان می‌گیرند. نصب محلی روی گوشی/کامپیوتر یک نفر نیست. مخازن خارجی در یک volume جدا از Repository پروژه نگهداری می‌شوند و وارد Git نمی‌شوند.

## ۱) راه پیشنهادی تیم: Dev Container / Codespaces

1. Docker Desktop + افزونهٔ Dev Containers در VS Code را نصب کنید، یا در GitHub از **Code → Codespaces → Create codespace** استفاده کنید.
2. Repository را با **Reopen in Container** باز کنید.
3. مرحلهٔ راه‌اندازی خودکار `npm ci` را انجام می‌دهد، Chromium و وابستگی‌های لینوکسی Playwright را نصب می‌کند و فضای پایدار ابزارها را می‌سازد.
4. برای نمایش سایت به‌صورت زنده در مرورگر خودتان:

   ```bash
   npm run dev
   ```

   پورت `4173` فوروارد می‌شود؛ در VS Code تب **Ports**، پورت **Isfahan project — local preview** را با **Open in Browser/Preview** باز کنید. در Codespaces این پورت خصوصی است و فقط برای کاربر/اعضای مجاز همان محیط قابل مشاهده است.

5. Agent می‌تواند Chromium واقعی را اجرا کند، DOM/console/network را بررسی کند و اسکرین‌شات تمام‌صفحه بگیرد:

   ```bash
   npm run browser:inspect -- http://127.0.0.1:4173/Isfahan-Project/
   ```

   تصویر در `.browser/isfahan-home.png` ذخیره می‌شود (نادیده‌گرفته‌شده توسط Git). مسیر دیگر هم قابل‌قبول است: `npm run browser:inspect -- <URL> <path.png>`.

هر عضو با ساخت Container خودش همین پیکربندی نسخه‌بندی‌شده را می‌گیرد. volume ابزارها در هر Container/حساب کاربری جدا و پایدار است؛ خود فایل‌های تعریف محیط مشترک‌اند، ولی نصب‌های خصوصی افراد خودکار بین Containerها کپی نمی‌شوند. اگر تیم به یک نسخهٔ مشترک از Skill/repository نیاز دارد، آن repository را داخل همین مخزن به‌عنوان dependency/قرارگاه تیمی با مجوز و بررسی مناسب اضافه کنید، نه داخل volume شخصی.

## ۲) راه‌اندازی روی Linux/macOS بدون Dev Container

پیش‌نیاز: Node.js 22، Git، Python 3، و Docker (برای مخازنی که Docker می‌خواهند).

```bash
npm ci
npm run browser:install
npm run dev
```

در مرورگر میزبان `http://localhost:4173/Isfahan-Project/` را باز کنید. برای تست خودکار مرورگر `npm run test:e2e` را اجرا کنید. اسکریپت‌های e2e از Chromium مدیریت‌شدهٔ Playwright استفاده می‌کنند؛ در صورت نصب دستی مرورگر می‌توان `CHROMIUM_PATH=/path/to/chromium` داد.

## ۳) نصب و استفادهٔ واقعی از repository/skill خارجی

فضای پیش‌فرض خارج از مخزن پروژه است:

- داخل Dev Container: `/workspaces/.isfahan-agent-workbench`
- نصب محلی: `~/.isfahan-agent-workbench`
- قابل تنظیم با `ISFAHAN_WORKBENCH=/path/to/workbench`

مخزن را کامل clone کنید؛ در صورت اعتماد به منبع، نصب واقعی dependencyها و buildهای قابل‌شناسایی را هم انجام دهید:

```bash
npm run toolbox -- add https://github.com/OWNER/REPOSITORY.git --install
npm run toolbox -- list
npm run toolbox -- inspect REPOSITORY
npm run toolbox -- run REPOSITORY -- npm test
npm run toolbox -- run REPOSITORY -- python -m pytest
```

`--install` پشتیبانی‌شده‌ها را بر اساس manifest/lockfile نصب و/build می‌کند: npm/pnpm/yarn، Python (`requirements.txt`/`pyproject.toml` در `.venv`)، Go، Rust، Maven/Gradle و imageهای Docker Compose. سرویس‌های Compose فقط build می‌شوند و خودکار اجرا نمی‌شوند. Repositoryهای Skill با `SKILL.md` پیدا می‌شوند و هر Skill به‌صورت symlink در پوشهٔ `skills/` workbench ثبت می‌شود؛ مسیر clone اصلی هم نمایش داده می‌شود. Agent می‌تواند متن Skill و کد واقعی همان checkout را بخواند و از ابزارهایش در همان محیط استفاده کند.

**امنیت:** نصب dependency ممکن است اسکریپت‌های پروژهٔ خارجی را اجرا کند. قبل از `--install` منبع، License، کد نصب و مجوزها را بررسی کنید. اجرای هر command در یک repository هم کد آن را واقعاً اجرا می‌کند. «هر مخزن یا Skill دلخواه» را نمی‌توان بدون دانستن زبان، دسترسی، لایسنس و روش نصب تضمین کرد: runtimes متداول فراهم‌اند و برای موارد دیگر Dockerfile/Container مخصوص همان repository لازم است. Agent باید قبل از هر نصب جدید، واقعی‌بودن دسترسی/اجرا را آزمایش کند و هرگز ادعای استفادهٔ واقعی صرفاً بر اساس clone نکند.
