/**
 * True when recognised speech is Amharic (Ethiopic script) or English (plain Latin letters).
 * Any letter from another script or an accented Latin letter (Hindi, Arabic, Spanish...) means
 * the recogniser picked the wrong language, so the text must be ignored.
 */
export function isShopSpeech(text: string): boolean {
  return !/[^\P{L}\p{Script=Ethiopic}A-Za-z]/u.test(text);
}
