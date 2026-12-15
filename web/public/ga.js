// Google Analytics 4. Consent defaults come before the tag loads, and this file loads it. The page address and referrer sent with every event are
// origin and path only, and the title is the one the HTML ships with: queries, hashes and the Journey title can carry
// words the visitor chose.
// Only the production site reports. Anywhere else (previews, localhost, test runs) this file defines nothing and loads nothing, so track() stays a no-op.
if (['adaptiveweights.com', 'www.adaptiveweights.com'].includes(location.hostname)) {
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    dataLayer.push(arguments);
  }
  window.gtag = gtag;
  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
  gtag('consent', 'default', {
    analytics_storage: 'denied',
    region: 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH'.split(' '),
  });
  const bare = (url) => {
    try {
      const u = new URL(url);
      return u.origin + u.pathname;
    } catch {
      return '';
    }
  };
  gtag('set', { page_location: bare(location.href), page_referrer: bare(document.referrer), page_title: document.title });
  gtag('js', new Date());
  gtag('config', 'G-R48SCN885F', {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const tag = document.createElement('script');
  tag.async = true;
  tag.src = 'https://www.googletagmanager.com/gtag/js?id=G-R48SCN885F';
  document.head.appendChild(tag);
}
