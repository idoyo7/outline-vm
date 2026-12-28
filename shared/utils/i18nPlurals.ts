import type { i18n, ThirdPartyModule } from "i18next";

// Languages that use the `_plural` entry for every count other than one.
const pluralUnlessOne = [
  "ca",
  "da",
  "de",
  "el",
  "en",
  "es",
  "hu",
  "it",
  "nb",
  "nl",
  "pt-PT",
  "sv",
];

/**
 * Returns the plural suffix of the i18next v3 JSON format, which the translation
 * catalogs use. Languages with more than two plural forms have only the base and
 * `_plural` entries, and have always shown the base entry.
 *
 * @param language a language in BCP 47 format (en-US).
 * @param count the number of items.
 * @returns "_plural" or an empty string.
 */
export function getPluralSuffix(language: string, count: number) {
  const value = Math.abs(count);
  const [base] = language.split("-");

  if (base === "fr") {
    return value >= 2 ? "_plural" : "";
  }

  if (base === "tr" || language === "pt-BR") {
    return value > 1 ? "_plural" : "";
  }

  if (pluralUnlessOne.includes(base) || pluralUnlessOne.includes(language)) {
    return value !== 1 ? "_plural" : "";
  }

  return "";
}

/**
 * i18next 24 removed support for the v3 JSON format, so this plugin resolves
 * plural keys the way that format names them. It relies on the internal
 * `services.pluralResolver`, which `i18nPlurals.test.ts` guards.
 */
export const legacyPlurals: ThirdPartyModule = {
  type: "3rdParty",
  init(instance: i18n) {
    instance.services.pluralResolver.getSuffix = getPluralSuffix;
  },
};
