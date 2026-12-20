import type { SiteProps } from './layout';
import { guideLink } from './guide';
import { brand, cities, desktop, faqArt, faqHtml, finalArt, heroArt, icon, iphone, mark, offlineArt, pricing, qr, skyline, appShot } from './render';

export function homeContent({ cfg, catalog, trial, android }: SiteProps) {
  const { app, windows, mac } = cfg;
  return `<main id="main">
<section class="hero" id="top" aria-labelledby="hero-t">
  ${heroArt()}
  <div class="wrap hero-in">
    <h1 id="hero-t"><span class="h1-k">نرم‌افزار املاک بوملک</span> <span class="h1-d">دفتر املاکتان، مرتب و <em>همیشه دم دست</em></span></h1>
    <p class="lead">فایل‌های فروش، رهن و اجاره را ثبت کنید، مشتری مناسب پیدا کنید و بازدیدها را پیگیری کنید. مشخصات را بگویید تا هوش مصنوعی فرم را پر کند.</p>
    <div class="cta">
      ${windows ? `
      <a class="btn btn-lg btn-gold os-win" href="${windows}" download>${brand('win')}دانلود رایگان برای ویندوز</a>
      <a class="btn btn-lg btn-gold os-mac" href="${mac}" download>${brand('mac')}دانلود رایگان برای مک</a>
      ` : `<a class="btn btn-lg btn-gold os-win" href="${app}/?install=windows">${brand('win')}نصب روی ویندوز</a><a class="btn btn-lg btn-gold os-mac" href="${app}/?install=mac">${brand('mac')}نصب روی مک</a>`}
      <a class="btn btn-lg btn-gold os-phone" href="#download-phone">نصب رایگان روی گوشی</a>
      <a class="btn btn-lg btn-gold os-ios" href="#download-phone" data-dev="ios">${brand('mac')}نصب رایگان نسخه PWA</a>
      <a class="btn btn-lg btn-gold os-and" ${android.attributes}>${brand('and')}${android.label}</a>
      <a class="btn btn-lg btn-ghost" href="#how">${icon('play')}ببینید چطور کار می‌کند</a>
    </div>
    <p class="plats"><span data-trial>${trial}</span> روز رایگان · بدون کارت بانکی · ویندوز، مک، گوشی و وب</p>
  </div>

  <div class="wrap stage" aria-hidden="true">
    ${desktop()}
    <div class="hero-phone">${iphone()}</div>
  </div>
</section>

<section class="ai" id="ai" aria-labelledby="ai-t">
  <div class="wrap ai-intro">
    <p class="ai-eb">${icon('spark', 's')}هوش مصنوعی بوملک برای مشاوران املاک</p>
    <h2 id="ai-t" class="ai-h"><span class="ai-l"><span class="ai-w" style="--i:0">شما</span> <span class="ai-w" style="--i:1">بگویید،</span></span><span class="ai-l ai-grad"><span class="ai-w" style="--i:2">بوملک</span> <span class="ai-w" style="--i:3">می‌نویسد.</span></span></h2>
    <p class="lead">مشخصات ملک یا نیاز مشتری را به فارسی بگویید. بوملک فرم را پر می‌کند و برای انتخاب محله و خیابان از نقشه شهر خودتان پیشنهاد می‌دهد.</p>
  </div>
  <figure class="ai-film">
    <video class="ai-video" muted loop playsinline preload="none" aria-label="نمایش پر کردن فرم فایل با صدا و هوش مصنوعی و پیشنهاد هوشمند محله و خیابان در بوملک">
      <source src="/ai/film-m-av1.mp4?v=f6c923ae843f" type='video/mp4; codecs="av01.0.09M.10"' media="(max-width: 760px)">
      <source src="/ai/film-m-hevc.mp4?v=49fd3e03e1a1" type='video/mp4; codecs="hvc1.2.4.L123.B0"' media="(max-width: 760px)">
      <source src="/ai/film-m.mp4?v=64358f8817e9" type="video/mp4" media="(max-width: 760px)">
      <source src="/ai/film-av1.mp4?v=25c96cad91fb" type='video/mp4; codecs="av01.0.09M.10"'>
      <source src="/ai/film-hevc.mp4?v=7692cfc4c892" type='video/mp4; codecs="hvc1.2.4.L123.B0"'>
      <source src="/ai/film.mp4?v=74ef8cdfbe19" type="video/mp4">
    </video>
    <button class="ai-pp" type="button" aria-pressed="true" aria-label="پخش فیلم"></button>
  </figure>
  <div class="wrap ai-hl">
    <div class="ai-cap">
      <span class="ai-n">${icon('mic', 's')}پر کردن با صدا</span>
      <h3>فقط بگویید. <span>مثل حرف زدن با همکار.</span></h3>
      <p>برای ${guideLink('voice-listing')} دکمه میکروفون را بزنید و مشخصات را به هر ترتیبی که راحتید بگویید. حتی عددها را محاوره‌ای بگویید، مثل «بیست و چهار میلیارد».</p>
    </div>
    <div class="ai-cap">
      <span class="ai-n">${icon('spark', 's')}هوش مصنوعی</span>
      <h3>بوملک می‌فهمد. <span>فرم خودش پر می‌شود.</span></h3>
      <p>بوملک نوع معامله، محله، متراژ و قیمت را از حرف‌هایتان در فرم می‌نویسد. فقط بخش‌هایی که گفتید تغییر می‌کنند. برای ثبت صوتی فایل یا مشتری باید به اینترنت وصل باشید.</p>
    </div>
    <div class="ai-cap">
      <span class="ai-n">${icon('pin', 's')}محله و خیابان هوشمند</span>
      <h3>دو حرف بنویسید. <span>محله و خیابانش می‌آید.</span></h3>
      <p>محله را انتخاب کنید تا خیابان‌های همان محله اول نمایش داده شوند. بعد از بارگیری و ذخیره اطلاعات شهر روی دستگاه، پیشنهادها بدون اینترنت هم در دسترس‌اند.</p>
    </div>
  </div>
  <div class="wrap">
    <ul class="ai-stats" aria-label="محله و خیابان در بوملک">
      <li><b data-n="1010">۱٬۰۱۰</b> <span>شهر ایران</span></li>
      <li><b data-n="6665">۶٬۶۶۵</b> <span>محله</span></li>
      <li><b data-n="377">۳۷۷</b> <span class="ai-unit">هزار</span> <span>خیابان</span></li>
    </ul>
  </div>
</section>

<section class="sec wrap flow" id="how" aria-labelledby="how-t">
  <div class="sec-hd">
    <p class="eb">فایلینگ املاک و مدیریت مشتریان (CRM)</p>
    <h2 id="how-t">از ثبت فایل تا امضای قرارداد، <span class="mute">در چهار قدم.</span></h2>
  </div>
  <ol class="steps">
    <li class="step">
      <div class="step-tx">
        <span class="n">۱</span>
        <h3>ملک را ثبت کنید و پلاک بگیرید</h3>
        <p>در بخش ${guideLink('property-filing')}، نوع معامله، متراژ، محله و قیمت را ثبت کنید. پلاک سبز برای فروش، خردلی برای رهن و اجاره و آبی برای رهن کامل است.</p>
        <ul class="ticks"><li>${icon('check', 's')}کمتر از یک دقیقه</li><li>${icon('check', 's')}شماره مالک محفوظ</li><li>${icon('check', 's')}عکس از گوشی</li></ul>
      </div>
      <div class="step-v v-form">${appShot('step-add')}</div>
    </li>
    <li class="step">
      <div class="step-tx">
        <span class="n">۲</span>
        <h3>بوملک مشتری جورش را پیدا می‌کند</h3>
        <p>در بخش ${guideLink('real-estate-crm')}، نیاز هر مشتری را یک بار بنویسید. بوملک هر فایل تازه را با درخواست‌ها مقایسه می‌کند و موارد مناسب را نشان می‌دهد.</p>
        <ul class="ticks"><li>${icon('check', 's')}درصد جور بودن</li><li>${icon('check', 's')}بودجه، محله، متراژ</li></ul>
      </div>
      <div class="step-v v-clients">${appShot('step-clients')}</div>
    </li>
    <li class="step">
      <div class="step-tx">
        <span class="n">۳</span>
        <h3>بازدید بگذارید، یادتان می‌ماند</h3>
        <p>بازدید، تماس و کارهای فردا در تقویم شمسی دفتر می‌نشیند و پیش از هر قرار یادآوری می‌گیرید.</p>
        <ul class="ticks"><li>${icon('check', 's')}تقویم شمسی</li><li>${icon('check', 's')}یادآوری به وقت تهران</li></ul>
      </div>
      <div class="step-v v-day">${appShot('step-calendar')}</div>
    </li>
    <li class="step">
      <div class="step-tx">
        <span class="n">۴</span>
        <h3>قرارداد ببندید، کمیسیون ثبت شود</h3>
        <p>هر معامله از مذاکره تا امضا دنبال می‌شود و کمیسیون دفتر و سهم هر همکار جایی ثبت می‌شود که گم نشود.</p>
        <ul class="ticks"><li>${icon('check', 's')}مرحله هر معامله</li><li>${icon('check', 's')}کمیسیون و سهم همکار</li></ul>
      </div>
      <div class="step-v v-deal">${appShot('step-deals')}</div>
    </li>
  </ol>
</section>

<section class="sec wrap" id="features" aria-labelledby="feat-t">
  <div class="sec-hd">
    <p class="eb">امکانات نرم‌افزار مشاور املاک</p>
    <h2 id="feat-t">ساده برای امروز، <span class="mute">کامل برای وقتی دفتر بزرگ شد.</span></h2>
  </div>
  <ul class="more">
    <li>${icon('show')}<b>نمایش به مشتری</b><span>عکس‌ها تمام‌صفحه، بی شماره مالک و یادداشت‌های دفتر.</span></li>
    <li>${icon('search')}<b>جستجوی فارسی</b><span>«ي» یا «ی»، نیم‌فاصله یا فاصله، عدد فارسی یا انگلیسی؛ پیدا می‌شود.</span></li>
    <li>${icon('users')}<b>همکاران و دسترسی</b><span>هر کس روی دستگاه خودش؛ مدیر می‌گوید چه کسی شماره مالک را ببیند.</span></li>
    <li>${icon('cam')}<b>عکس فایل‌ها</b><span>از گوشی عکس بگیرید و همان عکس‌ها را روی رایانه ببینید.</span></li>
    <li>${icon('print')}<b>برگه چاپی فایل</b><span>یک برگه مرتب برای دادن به مشتری یا زدن به ویترین.</span></li>
    <li>${icon('sync')}<b>همگام‌سازی خودکار</b><span>با اتصال به اینترنت، تغییرات روی دستگاه‌های دفتر همگام می‌شوند.</span></li>
  </ul>
</section>

<section class="sec wrap security" id="security" aria-labelledby="security-t">
  <div class="security-copy">
    <p class="eb">امنیت اطلاعات و حریم خصوصی</p>
    <h2 id="security-t">اطلاعات دفترتان <span>در اختیار خودتان است.</span></h2>
    <p class="lead">فایل‌های ملکی و فهرست مشتری‌های شما در پنل دفترهای دیگر دیده نمی‌شوند.</p>
    <ul class="security-points">
      <li>${icon('check', 's')}<span><b>فایل و مشتری خصوصی</b> را فقط شما می‌بینید.</span></li>
      <li>${icon('check', 's')}<span><b>شماره مالک</b> با اجازه مدیر دفتر دیده می‌شود.</span></li>
      <li>${icon('check', 's')}<span>در <b>نمای مشتری</b>، مشخصات مالک پنهان است.</span></li>
    </ul>
  </div>
  <div class="security-art">
    <img src="/art/privacy-320.webp" srcset="/art/privacy-320.webp 320w, /art/privacy-640.webp 640w, /art/privacy-960.webp 960w"
      sizes="(max-width: 760px) min(58vw, 260px), (min-width: 1200px) 446px, 38vw"
      width="960" height="960" alt="قفل سبز با نقش خانه" loading="lazy" decoding="async">
  </div>
</section>

<section class="sec wrap" id="cities" aria-labelledby="city-t">
  <div class="sec-hd">
    <p class="eb">از تبریز تا بوشهر</p>
    <h2 id="city-t">دفترتان هر شهری که باشد، <span class="mute">بوملک همان‌جا کنارتان است.</span></h2>
  </div>
  ${cities()}
</section>

<section class="night" id="offline" aria-labelledby="off-t">
  <div class="wrap night-in">
    <div>
      <p class="eb">دسترسی آفلاین به فایل‌های املاک</p>
      <h2 id="off-t">اینترنت قطع شد؟<br><span>کار دفتر قطع نمی‌شود.</span></h2>
      <p class="lead">بعد از ورود و ذخیره اطلاعات دفتر روی دستگاه، بدون اینترنت هم می‌توانید فایل ثبت کنید، مشتری پیدا کنید و بازدید بگذارید. برای ورود به حساب، ثبت صوتی و همگام‌سازی به اینترنت نیاز دارید.</p>
      <ul class="pts">
      ${windows ? `<li>${icon('lock', 'l')}<span><b>رمزگذاری در نسخه دسکتاپ</b>برنامه دسکتاپ پایگاه داده دفتر را روی رایانه شما رمزگذاری می‌کند.</span></li>` : `<li>${icon('cloud', 'l')}<span><b>ذخیره در مرورگر</b>برای دسترسی آفلاین، از همان مرورگر استفاده کنید و داده‌های سایت را پاک نکنید.</span></li>`}
      <li>${icon('sync', 'l')}<span><b>هماهنگی خودکار</b>وقتی دوباره وصل شوید، تغییرات شما به دستگاه‌های آنلاین همکاران می‌رسد.</span></li>
      </ul>
    </div>
    ${offlineArt()}
  </div>
</section>

<section class="sec wrap dlx" id="download" aria-labelledby="dl-t">
  <div class="sec-hd center">
    <p class="eb">${windows ? `دانلود و نصب نرم‌افزار املاک بوملک` : `نسخه وب نرم‌افزار املاک بوملک`}</p>
    <h2 id="dl-t">${windows ? `بوملک را روی همه دستگاه‌های دفتر نصب کنید.` : `بوملک را روی رایانه و گوشی باز کنید.`}</h2>
    <p class="lead"><span data-trial>${trial}</span> روز رایگان، بدون کارت بانکی. با اتصال به اینترنت، فایل‌های رایانه و گوشی همگام می‌شوند.</p>
  </div>
  <!-- کارت و دکمهٔ دستگاه بیننده را اسکریپت سرصفحه (data-os) جلو می‌آورد؛ بی آن ویندوز. -->
  <div class="dlx-grid">
    <article class="dlc dlc-pc">
      <div class="dlc-art" aria-hidden="true">
        ${desktop()}
      </div>
      <div class="dlc-body">
        <h3>برای رایانه دفتر</h3>
        ${windows ? `
        <p>ویندوز ۱۰ و ۱۱ · همه مک‌ها، Apple Silicon و Intel</p>
        <ul class="dlc-pts"><li>${icon('cloud', 's')}دسترسی آفلاین به فایل‌های ذخیره‌شده</li><li>${icon('lock', 's')}رمزگذاری پایگاه داده نسخه دسکتاپ</li><li>${icon('sync', 's')}به‌روزرسانی خودکار</li></ul>
        <div class="dlc-acts">
          <a class="btn btn-lg btn-s dl-win" href="${windows}" download>${brand('win')}دانلود برای ویندوز</a>
          <a class="btn btn-lg btn-s dl-mac" href="${mac}" download>${brand('mac')}دانلود برای مک</a>
        </div>
        ` : `
        <p>نسخهٔ وب بوملک را از مرورگر نصب کنید تا در پنجرهٔ خودش باز شود.</p>
        <ul class="dlc-pts"><li>${icon('cloud', 's')}دسترسی آفلاین به فایل‌های ذخیره‌شده</li><li>${icon('sync', 's')}همگام‌سازی با گوشی بعد از اتصال</li></ul>
        <div class="dlc-acts">
          <a class="btn btn-lg btn-s dl-win" href="${app}/?install=windows">${brand('win')}نصب روی ویندوز</a>
          <a class="btn btn-lg btn-s dl-mac" href="${app}/?install=mac">${brand('mac')}نصب روی مک</a>
        </div>
        `}
      </div>
    </article>
    <article class="dlc dlc-ph" id="download-phone">
      <div class="dlc-art" aria-hidden="true">${iphone()}</div>
      <div class="dlc-body">
        <h3>برای گوشی</h3>
        <p>روی آیفون، نسخه PWA را از طریق Safari به صفحه اصلی اضافه کنید. ${android.note}</p>
        <div class="dlc-qr">${qr(cfg.site + '/download')}<span><b>با دوربین گوشی اسکن کنید</b><small>همین صفحه روی گوشی باز می‌شود و دکمه نصب را نشان می‌دهد.</small></span></div>
        <div class="dlc-acts">
          <button class="btn btn-lg btn-s dl-ios" type="button" popovertarget="ios-guide">${brand('mac')}نصب نسخه PWA</button>
          <a class="btn btn-lg btn-s dl-and" ${android.attributes}>${brand('and')}${android.label}</a>
        </div>
      </div>
    </article>
  </div>
  <a class="dl-web" href="${app}" rel="noopener">${icon('show', 's')}نمی‌خواهید نصب کنید؟ نسخه وب را باز کنید${icon('chl', 's')}</a>
</section>

<section class="sec wrap" id="pricing" aria-labelledby="price-t">
  <div class="sec-hd center">
    <p class="eb">قیمت نرم‌افزار املاک بوملک</p>
    <h2 id="price-t">پلن مناسب <span class="mute">دفترتان را انتخاب کنید.</span></h2>
    <p class="lead">مدت اشتراک را انتخاب کنید و قیمت و امکانات پلن‌ها را مقایسه کنید. <span data-trial>${trial}</span> روز اول رایگان است.</p>
  </div>
  <div class="pricing">
    ${pricing(catalog, cfg.api)}
    <ul class="assure">
      <li>${icon('card')}<span><b>بدون کارت بانکی</b><span data-trial>${trial}</span> روز همه‌چیز رایگان؛ بعد اگر خواستید بخرید.</span></li>
      <li>${icon('shield')}<span><b>اطلاعاتتان می‌ماند</b>اگر تمدید نکنید هم چیزی پاک نمی‌شود.</span></li>
      <li>${icon('lock')}<span><b>پرداخت امن</b>از داخل برنامه، با درگاه زرین‌پال.</span></li>
    </ul>
  </div>
</section>

<section class="sec wrap" id="faq" aria-labelledby="faq-t">
  <div class="faq">
    <div>
      <p class="eb">پرسش‌ها</p>
      <h2 id="faq-t">پرسش‌های پرتکرار</h2>
      <p class="lead">جوابتان را پیدا نکردید؟ بعد از ورود به بوملک، سؤالتان را در بخش «پشتیبانی» بپرسید.</p>
      ${faqArt()}
    </div>
    <div class="qas">${faqHtml(trial)}</div>
  </div>
</section>

<section class="final" aria-labelledby="final-t">
  ${skyline()}
  ${finalArt()}
  <div class="wrap final-in">
    ${mark('x')}
    <h2 id="final-t">امشب که چراغ دفتر را خاموش می‌کنید،<br>همه‌چیز سر جایش است.</h2>
    <div class="cta">
      ${windows ? `
      <a class="btn btn-lg btn-gold os-win" href="${windows}" download>${brand('win')}دانلود رایگان برای ویندوز</a>
      <a class="btn btn-lg btn-gold os-mac" href="${mac}" download>${brand('mac')}دانلود رایگان برای مک</a>
      ` : `<a class="btn btn-lg btn-gold os-win" href="${app}/?install=windows">${brand('win')}نصب روی ویندوز</a><a class="btn btn-lg btn-gold os-mac" href="${app}/?install=mac">${brand('mac')}نصب روی مک</a>`}
      <a class="btn btn-lg btn-gold os-phone" href="#download-phone">نصب رایگان روی گوشی</a>
      <a class="btn btn-lg btn-gold os-ios" href="#download-phone" data-dev="ios">${brand('mac')}نصب رایگان نسخه PWA</a>
      <a class="btn btn-lg btn-gold os-and" ${android.attributes}>${brand('and')}${android.label}</a>
      <a class="btn btn-lg btn-ghost" href="#pricing">دیدن قیمت‌ها</a>
    </div>
  </div>
</section>
</main>`;
}

export const platformScript = `<script>/* دکمهٔ اصلی دانلود را به سیستم‌عامل بیننده می‌سپارد؛ بی آن هم صفحه کامل است. */(function(){var u=navigator.userAgent,p=navigator.platform||'',o=/iPhone|iPad|iPod/.test(u)||(p==='MacIntel'&&navigator.maxTouchPoints>1)?'ios':/Android/.test(u)?'and':/Mac/.test(p)?'mac':/Win/.test(p)?'win':'';if(o)document.documentElement.setAttribute('data-os',o)})()</script>`;
export const homeScripts = `<script>/* بخش هوش مصنوعی: نوشته‌ها وقتی به آن رسیدید جان می‌گیرند و عددها می‌شمارند. بی جاوااسکریپت یا با کاهش حرکت همه‌چیز ثابت و کامل است. */(function(){var s=document.querySelector('.ai');if(!s||!('IntersectionObserver'in window))return;var calm=matchMedia('(prefers-reduced-motion: reduce)').matches;s.classList.add('ai-js');var fa=function(n){return n.toLocaleString('fa-IR')};new IntersectionObserver(function(es,o){es.forEach(function(e){if(!e.isIntersecting)return;e.target.classList.add('in');o.unobserve(e.target)})},{threshold:.35}).observe(s.querySelector('.ai-intro'));['.ai-hl','.ai-stats'].forEach(function(q){var el=s.querySelector(q);if(el)new IntersectionObserver(function(es,o){es.forEach(function(e){if(!e.isIntersecting)return;e.target.classList.add('in');o.unobserve(e.target);if(q==='.ai-stats'&&!calm)count(e.target)})},{threshold:.3}).observe(el)});function count(ul){ul.querySelectorAll('b[data-n]').forEach(function(b){var n=+b.dataset.n,t0=performance.now(),d=1600;(function f(t){var k=Math.min(1,(t-t0)/d),e=1-Math.pow(1-k,4);b.textContent=fa(Math.round(n*e));if(k<1)requestAnimationFrame(f)})(t0)})}})()</script>
<script type="module" src="/src/live.ts"></script>`;
