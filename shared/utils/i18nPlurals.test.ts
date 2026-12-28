import i18next from "i18next";
import { getPluralSuffix, legacyPlurals } from "./i18nPlurals";

describe("legacyPlurals", () => {
  it("should resolve v3 plural keys", async () => {
    const instance = i18next.createInstance().use(legacyPlurals);
    await instance.init({
      lng: "en-US",
      keySeparator: false,
      resources: {
        "en-US": {
          translation: {
            "{{ count }} days": "{{ count }} day",
            "{{ count }} days_plural": "{{ count }} days",
          },
        },
      },
    });

    expect(instance.t("{{ count }} days", { count: 0 })).toBe("0 days");
    expect(instance.t("{{ count }} days", { count: 1 })).toBe("1 day");
    expect(instance.t("{{ count }} days", { count: 2 })).toBe("2 days");
  });
});

describe("getPluralSuffix", () => {
  it.each([
    ["de-DE", [0, 2], [1]],
    ["pt-PT", [0, 2], [1]],
    ["pt-BR", [1.5, 2], [0, 1]],
    ["tr-TR", [2], [0, 1]],
    ["fr-FR", [2], [0, 1, 1.5]],
    ["ko-KR", [], [0, 1, 2]],
    ["pl-PL", [], [0, 1, 2, 5]],
  ])("should follow the v3 rules of %s", (language, plural, base) => {
    for (const count of plural) {
      expect(getPluralSuffix(language, count)).toBe("_plural");
    }
    for (const count of base) {
      expect(getPluralSuffix(language, count)).toBe("");
    }
  });
});
