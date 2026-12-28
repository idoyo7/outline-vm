/**
 * Stands in for cheerio.load. Only the HTML lexer of i18next-parser calls it,
 * and this project extracts translations from TypeScript sources alone.
 *
 * @throws {Error} always.
 */
export function load() {
  throw new Error(
    "cheerio is not installed. Remove the i18next-parser/cheerio resolution in package.json to extract translations from HTML files."
  );
}
