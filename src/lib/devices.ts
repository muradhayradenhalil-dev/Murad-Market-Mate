/** "Chrome · Android" from a browser's own description; empty when it cannot be recognised. */
export function deviceName(ua: string | null | undefined) {
  if (!ua) return "";
  const browser = /SamsungBrowser/i.test(ua) ? "Samsung Internet" : /EdgA?\//i.test(ua) ? "Edge" : /OPR\/|Opera/i.test(ua) ? "Opera" : /Firefox|FxiOS/i.test(ua) ? "Firefox" : /Chrome|CriOS/i.test(ua) ? "Chrome" : /Safari/i.test(ua) ? "Safari" : "";
  const system = /Android/i.test(ua) ? "Android" : /iPhone/i.test(ua) ? "iPhone" : /iPad/i.test(ua) ? "iPad" : /Windows/i.test(ua) ? "Windows" : /Mac OS X/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "";
  return [browser, system].filter(Boolean).join(" · ");
}
