/** Single GSM-7 SMS segment length. Keep outbound texts within this. */
export const SMS_SINGLE_SEGMENT_LIMIT = 160;

/**
 * Strip emojis/symbols and normalize punctuation so messages stay GSM-7
 * friendly and count as one SMS where possible.
 */
export function sanitizeSmsMessage(
  message: string,
  maxLength = SMS_SINGLE_SEGMENT_LIMIT,
): string {
  let text = message
    .normalize('NFKC')
    .replace(
      /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}\u{2100}-\u{214F}]/gu,
      '',
    )
    .replace(/[“”„‟]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/[…]/g, '...')
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length > maxLength) {
    text = `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}.`;
  }

  return text;
}

export function clipSmsPart(text: string, max: number) {
  const value = text.trim().replace(/\s+/g, ' ');
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trimEnd()}.`;
}
