# اصفهان — شهر قابل بازی (Isfahan CityPlay)

نسخهٔ ماژولار و بهینه‌شدهٔ اپلیکیشن وب «اصفهان، شهر قابل بازی»: کشف مکان‌های واقعی اصفهان، مأموریت و پرسش فرهنگی، ساخت پایگاه، نبرد آرنا و محاصره، بازی چوب‌شکن، و منوی دیجیتال + باشگاه مشتریان کسب‌وکارهای محلی.

> **قانون اجباری همهٔ هم‌تیمی‌ها و Agentها:** در هر مانع محیطی/اجرایی، پروتکل [Autonomous Environment, Network & Execution Recovery](AUTONOMOUS-RECOVERY-PROTOCOL.md) را دنبال کنید؛ با اولین خطا تسلیم نشوید، گزینه‌های امن را بررسی و واقعاً آزمایش کنید، نتیجه را با شاهد گزارش دهید، و هیچ کنترل امنیتی/مجوزی را دور نزنید. دستورهای ورود Agent در [`AGENTS.md`](AGENTS.md) و راهنماهای ابزارهای متداول نیز به همین سند ارجاع می‌دهند.

> فایل `ClassifiedP-live-main.zip` آرشیو اصلی پروژه است و دست‌نخورده به‌عنوان مرجع نگه داشته شده است. کد فعال در `src/` توسعه می‌یابد و خروجی انتشار در `dist/` ساخته می‌شود.

## شروع سریع

پیش‌نیاز: **Node.js ۲۰.۱۹+ یا ۲۲.۱۳+** (پیشنهاد: Node 22 LTS)

```bash
npm ci

# محیط توسعه با rebuild خودکار و Live Reload روی پورت 4173
npm run dev

# بیلد نهایی بهینه در پوشهٔ dist/
npm run build

# اجرای محلی خروجی production (هم روی / و هم روی /Isfahan-Project/)
npm run preview
```

همهٔ اسکریپت‌ها روی `0.0.0.0:4173` اجرا می‌شوند و برای پیش‌نمایش پشت پراکسی مناسب‌اند. در توسعه می‌توانید هر دو آدرس `http://localhost:4173/` و `http://localhost:4173/Isfahan-Project/` را باز کنید تا مسیرهای نسبی دقیقاً مثل GitHub Pages کار کنند.

## محیط تیم برای Chromium و ابزارهای Agent

برای محیط یکسان بین اعضای تیم، پروژه را با **Dev Container** (VS Code) یا **GitHub Codespaces** باز کنید. `.devcontainer/devcontainer.json` Node، Python، Go، Rust، Java، GitHub CLI، Docker-in-Docker و Chromium/Playwright را فراهم می‌کند. اجرای `npm run dev` پورت 4173 را فوروارد می‌کند تا سایت در مرورگر شما زنده باز شود؛ Agent هم می‌تواند با Chromium صفحه را تحلیل و screenshot بگیرد.

مخازن و Skillهای خارجی را می‌توان در workbench پایدارِ جدا از این مخزن نصب و واقعاً اجرا کرد:

```bash
npm run toolbox -- add https://github.com/OWNER/REPOSITORY.git --install
npm run toolbox -- inspect REPOSITORY
npm run toolbox -- run REPOSITORY -- npm test
```

توضیحات کامل، نصب محلی بدون Container، مرور Skillهای `SKILL.md` و ملاحظات امنیتی در [`docs/TEAM-AGENT-WORKBENCH.md`](docs/TEAM-AGENT-WORKBENCH.md) است. تنظیم Dev Container بین همهٔ اعضا مشترک و نسخه‌بندی‌شده است؛ workbench volume هر عضو جداست تا repositoryهای خارجی و dependencyهایشان بی‌اجازه وارد Git نشوند.

## دستورهای کیفیت و تست

```bash
npm run lint       # ESLint روی src، scripts و tests
npm test           # تست‌های واحد (Node test runner + jsQR + esbuild)
npm run test:e2e   # تست مرورگری سرتاسری روی بیلد production (نیازمند Chromium)
npm run check      # lint + unit + build + e2e
```

برای `test:e2e` باید Chromium/Chrome نصب باشد. مسیر دلخواه مرورگر را می‌توان با متغیر محیطی `CHROMIUM_PATH` مشخص کرد:

```bash
CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e
```

سناریوهای E2E شامل موارد زیر است (با صفر خطای مرورگر و صفر پاسخ HTTP 4xx/5xx):

1. بودجهٔ حجمی HTML اولیه، نبود base64/`srcdoc` و lazy بودن موتور نبرد در شروع؛
2. تکمیل آنبوردینگ و ماندگاری ذخیره پس از Reload؛
3. رندر ۲۰ پین نقشهٔ شهر و ۱۰ ساختمان + ۲۴۶ اسپرایت پایگاه؛
4. رندر دستهٔ کارت‌ها و حالت‌های نبرد؛
5. اجرای واقعی `chop.html` در iframe، شروع بازی با کیبورد، پایان بازی و دریافت `postMessage` در ذخیرهٔ اصلی؛
6. بارگذاری تنبلی موتور نبرد، پیاده‌سازی کارت، تسلیم و تسویهٔ دقیق پاداش (`+25` سکه، `+15` XP)؛
7. فعال‌سازی اشتراک همکار، افزودن محصول در پنل مدیریت تعبیه‌شده، تغییر فروشگاه، و حفظ سکه/XP/آمار چوب‌شکن هنگام ذخیرهٔ پنل (slice-merge)؛
8. مسیر مستقیم `#menu/cafe1`، نمایش محصول تازه، **اسکن واقعی QR دانلودی PNG و پنجرهٔ چاپ SVG با `jsQR`** و تطابق با آدرس زندهٔ منو؛
9. خروجی پشتیبان JSON و بازیابی فایل تغییریافته؛
10. اجرای مستقل `admin-panel.html` و `chop.html` زیر ساب‌پث `/Isfahan-Project/`.

## معماری جدید در برابر نسخهٔ تک‌فایلی

نسخهٔ اولیه یک فایل `index.html` حدود **۳.۴۷ مگابایت** بود که در آن کل CSS، کل منطق بازی، ۲۹ تصویر WebP به‌صورت data URI، کل بازی چوب‌شکن و کل پنل مدیریت به‌صورت Base64 در `srcdoc` قرار داشت. مرورگر مجبور بود قبل از نمایش اولین صفحه، همهٔ این حجم را دانلود، parse و decode کند.

ساختار فعلی:

```text
src/
  index.html, chop.html, admin-panel.html   # قالب‌های سبک HTML با placeholder بیلد
  app/main.js                               # پوسته، مسیریابی تب‌ها، اکشن‌ها و boot
  data/                                     # assets.js، content.js، rules.js، building-art.js، icons.js
  shared/
    utils.js                                # کمکی‌های DOM و قالب‌بندی ($ تک‌عنصر، $$ آرایه)
    menu-catalog.js                         # منبع واحد پلن‌ها، مشخصات و محصولات پیش‌فرض ۴ کسب‌وکار
    qr.js                                   # تولیدکنندهٔ QR (ECC-M)، خروجی SVG چاپ و دانلود PNG
  state/
    store.js, store-keys.js                 # وضعیت بازی، normalize، مهاجرت نسخه‌ها و ذخیره‌سازی
  features/
    combat/index.js                         # موتور نبرد؛ فقط با dynamic import() بارگذاری می‌شود
    chop/                                   # controller + game + styles بازی چوب‌شکن
    admin/                                  # controller + panel + استایل‌های پنل مدیریت
  styles/                                   # 00-fonts-tokens تا 10-digital-menu-polish (ترتیب cascade حفظ شده)
assets/
  art/, buildings/, combat/, chop/          # تصاویر WebP/SVG بیرون از باندل JS
  fonts/                                    # سه فایل WOFF2 مشترک با font-display: swap
scripts/
  build.mjs                                 # بیلد esbuild با code splitting، هش فایل و modulepreload
  static-server.mjs                         # وب‌سرور استاتیک سازگار با ساب‌پث GitHub Pages
  dev.mjs, preview.mjs                      # حالت توسعه (watch + SSE reload) و پیش‌نمایش production
tests/
  unit/                                     # cascade CSS، ذخیره/normalize، QR، یکپارچگی داده و دارایی‌ها
  e2e/smoke.mjs                             # تست مرورگری سرتاسری
.github/workflows/static.yml                # lint + unit + build + کنترل بودجه + انتشار Pages
```

### تصمیم‌های کلیدی معماری

- **حذف `srcdoc` و Base64:** بازی چوب‌شکن (`chop.html`) و پنل مدیریت (`admin-panel.html`) حالا سندهای مستقل و کش‌شدنی هستند که فقط هنگام باز شدن iframe بارگذاری می‌شوند. قرارداد `postMessage` بین والد و فرزند بدون تغییر حفظ شده است.
- **Code Splitting واقعی:** باندل اصلی `app` (~۷۴.۶ KiB gzip) از باندل `admin` (~۱۹.۳ KiB gzip)، `chop` (~۵.۸ KiB gzip) و موتور `combat` (~۱۶.۶ KiB gzip، lazy) جدا شده است. ماژول‌های مشترک در `chunk-*.js` قرار می‌گیرند و با `<link rel="modulepreload">` بدون waterfall بارگذاری می‌شوند.
- **کش بلندمدت:** نام فایل‌های JS/CSS دارای هش محتوا (`app-[hash].js`) است؛ HTML با `no-cache` و دارایی‌های هش‌دار با کش طولانی سرو می‌شوند.
- **فونت و تصویر بیرون از HTML:** به‌جای ~۱۲۰ کیلوبایت فونت Base64 داخل `<style>`، سه فایل WOFF2 مشترک با `font-display: swap` بارگذاری می‌شوند. ۲۹ تصویر WebP داخل JS به فایل واقعی در `assets/` منتقل شده‌اند تا مرورگر فقط تصاویر صفحهٔ فعال را بگیرد و بتواند آن‌ها را کش کند.
- **ترتیب Cascade بدون تغییر:** بخش‌های CSS در `src/styles/index.css` دقیقاً به ترتیب اصلی import می‌شوند. تست `css-cascade.test.mjs` هش SHA-256 خروجی minify‌شده را با استایل اصلی مقایسه می‌کند تا هیچ تغییر ناخواسته‌ای در ظاهر رخ ندهد.
- **منبع واحد داده:** کاتالوگ کسب‌وکارها، پلن‌ها و محصولات پیش‌فرض در `src/shared/menu-catalog.js` و کلیدهای ذخیره در `src/state/store-keys.js` یک‌جا تعریف شده‌اند؛ قبلاً بین بازی و پنل مدیریت تکرار می‌شدند.
- **پل زدن صریح به‌جای گلوبال‌های تصادفی:** در نسخهٔ `<script>` کلاسیک، تابع‌ها به‌طور ضمنی روی `window` می‌نشستند. در ماژول‌های ESM فقط پل کوچک و immutable زیر برای پنجرهٔ چاپ QR نگه داشته شده است:
  ```js
  window.IsfahanApp = Object.freeze({ go });
  ```

- **مرکز اعلان (جایگزین اعلان‌های قبلی):** نوار اعلان پایین/بالای صفحه به یک کامپوننت واحد تبدیل شد: عرض ثابت `min(92vw,440px)` و ارتفاع پویا، آیکن + متن + دکمهٔ اختیاری اقدام + دکمهٔ بستن، توقف تایمر با هاور/فوکوس (تا ۶ ثانیه)، و حالت `error`. هر اعلان در تاریخچهٔ `S.notifs` (حداکثر ۴۰ مورد) ثبت می‌شود، زنگ (badge) شمارندهٔ خوانده‌نشده در HUD نمایش داده می‌شود و مودال «اعلان‌ها» با زمان نسبی («۳ ساعت پیش») و «پاک کردن همه» در دسترس است. پیام‌های تکراری در بازهٔ ۲.۵ ثانیه یک‌بار ثبت می‌شوند و اعلان‌های داخلی با `{quiet:true}` بدون ورود به تاریخچه پخش می‌شوند.

### ایرادهایی که در حین استخراج پیدا و اصلاح شد

- در `normalize()`، مقدار پیش‌فرض `menuConfig` برای فروشگاه‌هایی که هنوز قالبی انتخاب نکرده بودند با `modern/#0e9c93` بازنویسی می‌شد؛ اکنون از `DEFAULT_MENU_CONFIG` هر فروشگاه استفاده می‌شود.
- دانلود PNG کد QR با حذف هم‌زمان تگ `<a>` بلافاصله پس از `click()` و استفاده از `data:` URL در کرومیوم گاهی لغو می‌شد؛ اکنون با `Blob` + `URL.createObjectURL` و آزادسازی تأخیری انجام می‌شود.
- خطاهای بالقوهٔ null در `tick()` روی عناصر پویا برطرف و وضعیت `RESETTING` در همگام‌سازی `storage` اصلاح شده است.

## سازگاری ذخیره‌سازی (بدون از دست رفتن پیشرفت کاربران)

کلید اصلی ذخیره همچنان **`isfahan.cityplay.v10`** است و مهاجرت خودکار از کلیدهای قدیمی‌تر حفظ شده است:

- `isfahan.cityplay.v9`
- `isfahan.game.v2`
- `isf_ts` (مهر زمانی ذخیرهٔ قدیمی)

ساختار داده‌های کاربر (سکه، فیروزه، XP، کارت‌ها، پایگاه، بازدیدها، تجربه‌ها، اشتراک‌ها، محصولات منو، قالب منو و باشگاه مشتریان) بدون تغییر نام یا کلید باقی مانده است. تنها فیلد افزوده‌شده `notifs` (تاریخچهٔ مرکز اعلان) است؛ ذخیره‌های قدیمی بدون آن هم بدون خطا بارگذاری می‌شوند و `normalize()` آن را می‌سازد و پاک‌سازی می‌کند. پنل مدیریت هنگام ذخیره فقط برش‌های مربوط به خود (`menuSubscription`, `menuProducts`, `menuConfig`, `customerClub`, `theme`) را روی آخرین وضعیت `localStorage` ادغام می‌کند تا پیشرفت بازی بازنویسی نشود.

## انتشار روی GitHub Pages

آدرس پیش‌فرض سایت:

**https://lLeMatl.github.io/Polaris-Isfahan/**

فایل `.github/workflows/static.yml` با هر push روی `main` (یا اجرای دستی `workflow_dispatch`) مراحل زیر را انجام می‌دهد:

1. `npm ci`، سپس `npm run lint` و `npm test`؛
2. `npm run build` و کنترل بودجهٔ حجمی `dist/index.html` (کمتر از ۲۰ کیلوبایت و بدون payload تک‌فایلی)؛
3. انتشار پوشهٔ `dist/` با `actions/configure-pages`، `actions/upload-pages-artifact` و `actions/deploy-pages`.

روی Pull Requestها فقط تست و بیلد اجرا می‌شود و انتشاری انجام نمی‌گیرد.

### تنظیمات لازم در مخزن گیت‌هاب

1. در **Settings → Pages**، گزینهٔ **Source** را روی **GitHub Actions** بگذارید.
2. اگر مخزن **Private** است، فعال‌سازی GitHub Pages روی پلن رایگان (Free) برای مخازن خصوصی در دسترس نیست؛ باید پلن **GitHub Pro/Team** داشته باشید یا مخزن را **Public** کنید.
3. برای Fork یا دامنهٔ اختصاصی، متغیر `SITE_URL` را هنگام بیلد تنظیم کنید تا `canonical`، `og:url`، `robots.txt` و `sitemap.xml` درست تولید شوند:
   ```bash
   SITE_URL="https://example.com/" npm run build
   ```
   لینک‌های QR در زمان اجرا از `location` صفحه ساخته می‌شوند، بنابراین روی هر دامنه یا Fork بدون تغییر کد درست کار می‌کنند.

گزارش کامل اندازه‌گیری قبل/بعد و تحلیل فنی در [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md) آمده است.
