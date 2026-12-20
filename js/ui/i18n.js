// Minimal i18n: t(key, englishDefault, vars). English text lives next to the code; hi/mr come from JSON files.
export const LANGS = { en: 'English', hi: 'हिन्दी', mr: 'मराठी' };
let dict = {}, lang = 'en';
export const getLang = () => lang;
export async function setLang(l) {
  lang = LANGS[l] ? l : 'en';
  dict = lang === 'en' ? {} : await (await fetch(new URL(`../../i18n/${lang}.json`, import.meta.url))).json();
  document.documentElement.lang = lang; localStorage.setItem('cl_lang', lang);
}
export async function initLang() { await setLang(localStorage.getItem('cl_lang') || 'en'); }
export function t(key, en, vars) {
  let s = dict[key] ?? en ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
  return s;
}
