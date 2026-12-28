import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import { humanizeKey, recordMissingKey } from "./missingKeys";


export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English", flag: "🇬🇧" },
  { code: "th", label: "ภาษาไทย", flag: "🇹🇭" },
  { code: "fr", label: "Français", flag: "🇫🇷" },
  { code: "de", label: "Deutsch", flag: "🇩🇪" },
  { code: "ru", label: "Русский", flag: "🇷🇺" },
  { code: "zh", label: "中文", flag: "🇨🇳" },
  { code: "ja", label: "日本語", flag: "🇯🇵" },
  { code: "ko", label: "한국어", flag: "🇰🇷" },
  { code: "es", label: "Español", flag: "🇪🇸" },
] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]["code"];

function readSavedLanguage(): string {
  if (typeof window === "undefined") return "en";
  try {
    return localStorage.getItem("gs-language") || "en";
  } catch {
    return "en";
  }
}

// Start in English so SSR and initial client hydration match; syncSavedLanguage()
// applies the visitor's stored choice after mount inside a try/catch.
i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: "en",
  fallbackLng: "en",
  interpolation: { escapeValue: false },
  // Safety net: a key missing everywhere must never render as a raw path.
  saveMissing: true,
  missingKeyHandler: (lngs, _ns, key) => {
    recordMissingKey(Array.isArray(lngs) ? lngs : [String(lngs)], key);
  },
  // Honour the inline English default written next to the key; only humanize
  // the raw key when no default was given.
  parseMissingKeyHandler: (key, defaultValue?: string) =>
    typeof defaultValue === "string" && defaultValue && defaultValue !== key ? defaultValue : humanizeKey(key),
});


// Lazy-load non-English languages
async function loadLanguage(code: string) {
  if (code === "en" || i18n.hasResourceBundle(code, "translation")) return;
  try {
    const module = await import(`./locales/${code}.json`);
    i18n.addResourceBundle(code, "translation", module.default, true, true);
  } catch {
    console.warn(`Language ${code} not yet available, falling back to English`);
  }
}

export async function syncSavedLanguage() {
  const saved = readSavedLanguage();
  if (saved !== "en" && saved !== i18n.language) {
    await loadLanguage(saved);
    await i18n.changeLanguage(saved);
  }
}

// Re-export a helper to change language
export async function changeLanguage(code: string) {
  await loadLanguage(code);
  await i18n.changeLanguage(code);
  try {
    localStorage.setItem("gs-language", code);
  } catch {
    /* private mode or blocked storage — ignore */
  }
}

export default i18n;
