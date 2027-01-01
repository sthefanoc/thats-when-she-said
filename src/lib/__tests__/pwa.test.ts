import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('PWA manifest, assets and installation', () => {
  it('ships a valid installable web app manifest, service worker, and all required raster/vector icons', () => {
    const publicDir = resolve(process.cwd(), 'public');
    const manifestRaw = readFileSync(
      resolve(publicDir, 'manifest.webmanifest'),
      'utf-8',
    );
    const manifest = JSON.parse(manifestRaw) as {
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      icons: Array<{ src: string; sizes: string; purpose: string }>;
    };

    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(4);

    for (const icon of manifest.icons) {
      const filePath = resolve(publicDir, icon.src.replace(/^\//, ''));
      expect(existsSync(filePath)).toBe(true);
    }
    expect(existsSync(resolve(publicDir, 'icons/apple-touch-icon.png'))).toBe(
      true,
    );
    expect(existsSync(resolve(publicDir, 'sw.js'))).toBe(true);
  });
});
