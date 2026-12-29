// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const SCRIPTS: Record<string, string> = {
  as: 'Bengali',
  bn: 'Bengali',
  gu: 'Gujarati',
  hi: 'Devanagari',
  kn: 'Kannada',
  ml: 'Malayalam',
  mr: 'Devanagari',
  or: 'Oriya',
  pa: 'Gurmukhi',
  ta: 'Tamil',
  te: 'Telugu',
};
const load = (file: string): Record<string, string> =>
  JSON.parse(readFileSync(`src/locales/${file}`, 'utf8'));
const placeholders = (text = '') => (text.match(/\{\w+\}/g) ?? []).sort().join();
const english = load('en.json');

it.each(readdirSync('src/locales'))(
  '%s has one script, known keys and all placeholders',
  (file) => {
    const own = SCRIPTS[file.replace('.json', '')];
    const foreign = [...new Set(Object.values(SCRIPTS))]
      .filter((script) => script !== own)
      .map((script) => `\\p{Script=${script}}`)
      .join('');
    const broken = Object.entries(load(file)).filter(
      ([key, text]) =>
        !(key in english) ||
        placeholders(text) !== placeholders(english[key]) ||
        new RegExp(`[${foreign}]`, 'u').test(text)
    );
    expect(broken).toEqual([]);
  }
);
