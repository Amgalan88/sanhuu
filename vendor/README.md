# Гадны сангууд

Нэвтрэлт, төлбөртэй аппад гадны CDN-ээс код татахгүй: хувилбарыг нь түгжиж эндээс өгнө.

| Файл | Эх | Лиценз |
|---|---|---|
| `supabase-js-2.120.1.js` | `@supabase/supabase-js@2.120.1` | MIT |
| `three-0.128.0.min.js` | `three@0.128.0/build/three.min.js` | MIT |

Шинэчлэх (`/vendor/` нэг жил кэшлэгддэг тул файлын нэрэнд хувилбарыг заавал бичнэ):

```
echo "export { createClient } from '@supabase/supabase-js';" > e.mjs
npx esbuild e.mjs --bundle --minify --format=esm --platform=browser --target=es2020 --legal-comments=inline --outfile=vendor/supabase-js-<хувилбар>.js
```
