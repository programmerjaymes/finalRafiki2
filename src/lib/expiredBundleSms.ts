import { clipSmsPart, sanitizeSmsMessage } from '@/lib/smsMessage';

export type ExpiredBundleLanguage = 'sw' | 'en';

function paymentLink() {
  const base = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    'https://rafikinisisi.com'
  ).replace(/\/$/, '');
  return `${base}/business-my-businesses`;
}

export function buildExpiredBundleMessage(
  businessName: string,
  language: ExpiredBundleLanguage = 'sw',
) {
  const link = paymentLink();
  const reserved = language === 'sw'
    ? `Rafiki: Bundle ya  imeisha. Lipia kuirejesha: ${link}`
    : `Rafiki: Bundle for  expired. Pay to reactivate: ${link}`;
  const nameMax = Math.max(8, 160 - reserved.length);
  const business = clipSmsPart(businessName || 'business', nameMax);

  const message =
    language === 'en'
      ? `Rafiki: Bundle for ${business} expired. Pay to reactivate: ${link}`
      : `Rafiki: Bundle ya ${business} imeisha. Lipia kuirejesha: ${link}`;

  return sanitizeSmsMessage(message);
}

export function buildExpiredBundlePreview(language: ExpiredBundleLanguage = 'sw') {
  return buildExpiredBundleMessage(
    language === 'sw' ? 'Biashara yako' : 'your business',
    language,
  );
}
