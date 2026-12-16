import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KOFI_URL,
  KOFI_URL,
  TIP_JAR_COPY,
  resolveKofiUrl,
} from '../tipJar';

describe('tipJar configuration and copy', () => {
  describe('resolveKofiUrl', () => {
    it('falls back to DEFAULT_KOFI_URL when rawUrl is undefined, empty, or whitespace', () => {
      expect(resolveKofiUrl()).toBe(DEFAULT_KOFI_URL);
      expect(resolveKofiUrl(undefined)).toBe(DEFAULT_KOFI_URL);
      expect(resolveKofiUrl('')).toBe(DEFAULT_KOFI_URL);
      expect(resolveKofiUrl('   \t\n  ')).toBe(DEFAULT_KOFI_URL);
    });

    it('accepts valid https://ko-fi.com and https://www.ko-fi.com creator URLs', () => {
      expect(resolveKofiUrl('https://ko-fi.com/sthefanoc')).toBe(
        'https://ko-fi.com/sthefanoc',
      );
      expect(resolveKofiUrl('  https://ko-fi.com/dundermifflindev/  ')).toBe(
        'https://ko-fi.com/dundermifflindev',
      );
      expect(resolveKofiUrl('https://www.ko-fi.com/sthefanoc')).toBe(
        'https://www.ko-fi.com/sthefanoc',
      );
      expect(resolveKofiUrl('https://KO-FI.COM/sthefanoc')).toBe(
        'https://ko-fi.com/sthefanoc',
      );
      expect(
        resolveKofiUrl('https://ko-fi.com/sthefanoc?utm_source=test#modal'),
      ).toBe('https://ko-fi.com/sthefanoc');
    });

    it('rejects unsafe or non-HTTPS protocols by falling back to DEFAULT_KOFI_URL', () => {
      expect(resolveKofiUrl('javascript:alert(1)')).toBe(DEFAULT_KOFI_URL);
      expect(resolveKofiUrl('http://ko-fi.com/sthefanoc')).toBe(
        DEFAULT_KOFI_URL,
      );
      expect(resolveKofiUrl('data:text/html,<script>alert(1)</script>')).toBe(
        DEFAULT_KOFI_URL,
      );
      expect(resolveKofiUrl('ftp://ko-fi.com/sthefanoc')).toBe(
        DEFAULT_KOFI_URL,
      );
    });

    it('rejects non-Ko-fi domains, credential spoofing, custom ports, bare root URLs, and malformed strings', () => {
      expect(resolveKofiUrl('https://example.com/sthefanoc')).toBe(
        DEFAULT_KOFI_URL,
      );
      expect(resolveKofiUrl('https://ko-fi.com.evil.example/sthefanoc')).toBe(
        DEFAULT_KOFI_URL,
      );
      expect(resolveKofiUrl('https://evil.ko-fi.com/sthefanoc')).toBe(
        DEFAULT_KOFI_URL,
      );
      expect(resolveKofiUrl('https://evil.com@ko-fi.com/sthefanoc')).toBe(
        DEFAULT_KOFI_URL,
      );
      expect(resolveKofiUrl('https://ko-fi.com:8443/sthefanoc')).toBe(
        DEFAULT_KOFI_URL,
      );
      expect(resolveKofiUrl('https://ko-fi.com')).toBe(DEFAULT_KOFI_URL);
      expect(resolveKofiUrl('https://ko-fi.com/')).toBe(DEFAULT_KOFI_URL);
      expect(resolveKofiUrl('https://www.ko-fi.com///')).toBe(
        DEFAULT_KOFI_URL,
      );
      expect(resolveKofiUrl('https://ko-fi.com/%20')).toBe(DEFAULT_KOFI_URL);
      expect(resolveKofiUrl('https://ko-fi.com/%20/sthefanoc')).toBe(
        DEFAULT_KOFI_URL,
      );
      expect(resolveKofiUrl('https://ko-fi.com/%E0%A4%A')).toBe(
        DEFAULT_KOFI_URL,
      );
      expect(resolveKofiUrl('https://ko-fi.com/sthefanoc/..')).toBe(
        DEFAULT_KOFI_URL,
      );
      expect(resolveKofiUrl('/sthefanoc')).toBe(DEFAULT_KOFI_URL);
      expect(resolveKofiUrl('not a valid url')).toBe(DEFAULT_KOFI_URL);
    });

    it('exports a resolved KOFI_URL pointing to a safe HTTPS Ko-fi page', () => {
      expect(KOFI_URL).toMatch(/^https:\/\/(www\.)?ko-fi\.com\/.+/);
    });
  });

  describe('TIP_JAR_COPY fan-project safety', () => {
    it('frames support strictly around voluntary hosting and creator upkeep while affirming gameplay stays 100% free', () => {
      expect(TIP_JAR_COPY.badge).toContain('Voluntary Tip Jar');
      expect(TIP_JAR_COPY.heading).toBe('Enjoying the daily memos?');
      expect(TIP_JAR_COPY.footerPrefix).toBe('Enjoying the game?');
      expect(TIP_JAR_COPY.footerLinkLabel).toBe(
        'Buy me a coffee from the Dunder Mifflin break room.',
      );
      expect(TIP_JAR_COPY.linkLabel).toBe(
        'Buy the developer a coffee on Ko-fi',
      );
      expect(TIP_JAR_COPY.description).toMatch(/voluntary support/i);
      expect(TIP_JAR_COPY.description).toMatch(/hosting/i);
      expect(TIP_JAR_COPY.description).toMatch(/creator/i);
      expect(TIP_JAR_COPY.description).toMatch(/daily puzzle/i);
      expect(TIP_JAR_COPY.description).toMatch(/streak/i);
      expect(TIP_JAR_COPY.description).toMatch(/archiv/i);
      expect(TIP_JAR_COPY.description).toContain('100% free');
    });

    it('never mentions paid tiers, memberships, unlocked perks, paywalls, or official IP affiliation', () => {
      const combinedCopy = Object.values(TIP_JAR_COPY).join(' ');
      expect(combinedCopy).not.toMatch(
        /\b(tier|tiers|membership|memberships|subscribe|subscription|unlock|unlocked|perk|perks|paywall|premium|vip|exclusive|official|nbc|peacock|universal)\b/i,
      );
    });
  });
});
