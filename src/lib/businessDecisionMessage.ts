import { clipSmsPart, sanitizeSmsMessage } from '@/lib/smsMessage';

export type BusinessDecision = 'APPROVED' | 'DISAPPROVED';
export type BusinessDecisionLanguage = 'sw' | 'en';

type BusinessDecisionMessageInput = {
  decision: BusinessDecision;
  language: BusinessDecisionLanguage;
  ownerName: string;
  businessName: string;
  bundleName?: string;
  bundleDuration?: number;
  disapprovalReason?: string;
};

export function buildBusinessDecisionMessage({
  decision,
  language,
  ownerName,
  businessName,
  bundleName = '',
  bundleDuration = 0,
  disapprovalReason = '',
}: BusinessDecisionMessageInput) {
  const owner = clipSmsPart(ownerName || 'Customer', 24);
  const business = clipSmsPart(businessName || 'business', 28);
  const bundle = clipSmsPart(bundleName || 'bundle', 18);
  const days = Number.isFinite(bundleDuration) ? bundleDuration : 0;
  const reason = clipSmsPart(
    disapprovalReason || (language === 'sw' ? 'Haijatajwa' : 'Not specified'),
    40,
  );

  let message = '';

  if (language === 'en') {
    if (decision === 'APPROVED') {
      message = `Rafiki: Congrats ${owner}. ${business} is approved. Bundle ${bundle} for ${days} days. Renew after ${days} days. Call 0736333111.`;
    } else {
      message = `Rafiki: ${business} was not approved. Reason: ${reason}. Call 0736333111 or WhatsApp 0799100500.`;
    }
  } else if (decision === 'APPROVED') {
    message = `Rafiki: Hongera ${owner}. ${business} imeidhinishwa. Kifurushi ${bundle}, siku ${days}. Huisha baada ya siku ${days}. Simu 0736333111.`;
  } else {
    message = `Rafiki: ${business} haijaidhinishwa. Sababu: ${reason}. Simu 0736333111 au WhatsApp 0799100500.`;
  }

  return sanitizeSmsMessage(message);
}
