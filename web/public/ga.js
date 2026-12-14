// Google Analytics 4. Consent defaults come before the tag loads. The page address sent with every event is origin and path
// only: the query and hash can carry words the visitor chose.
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
gtag('set', { page_location: location.origin + location.pathname });
gtag('js', new Date());
gtag('config', 'G-R48SCN885F', {
  allow_google_signals: false,
  allow_ad_personalization_signals: false,
});
