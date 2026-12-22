import { describe, expect, it } from 'vitest';

import page from '../index.html?raw';

/**
 * The page's Content Security Policy. Before the Python Challenge, script-src pinned the two inline
 * scripts by their SHA-256 hashes. The Challenge runs Python (WebAssembly) inside the page, so the
 * policy was loosened in exactly four places, and these tests pin the new policy as a whole.
 * frame-ancestors was taken out: browsers ignore it in a meta element and report an error for it.
 * Protection against framing would need an HTTP header, which GitHub Pages cannot send.
 */
function directives(): Record<string, string[]> {
  const metas = page.match(/<meta http-equiv="Content-Security-Policy"\s+content="[^"]*"/g) ?? [];
  expect(metas).toHaveLength(1);
  const content = /content="([^"]*)"/.exec(metas[0]!)![1]!;
  const out: Record<string, string[]> = {};
  for (const part of content.split(';').map((item) => item.trim()).filter(Boolean)) {
    const [name, ...sources] = part.split(/\s+/);
    out[name!] = sources;
  }
  return out;
}

describe('Content Security Policy', () => {
  it('is the policy before the Challenge with the four permissions that Python needs and no frame-ancestors', () => {
    expect(directives()).toEqual({
      'default-src': ["'self'"],
      'script-src': ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", 'blob:'],
      'style-src': ["'self'", "'unsafe-inline'"],
      'img-src': ["'self'", 'data:'],
      'font-src': ["'self'"],
      'connect-src': ["'self'"],
      'worker-src': ["'self'", 'blob:'],
      'object-src': ["'none'"],
      'base-uri': ["'self'"],
      'form-action': ["'none'"],
      'upgrade-insecure-requests': [],
    });
  });

  it('allows no other host, no eval and no request to another site', () => {
    const all = Object.values(directives()).flat();
    // Only keywords and the two schemes the page uses. A host name or a wildcard would be neither.
    expect(all.filter((source) => !/^'[a-z-]+'$/.test(source) && !['blob:', 'data:'].includes(source))).toEqual([]);
    expect(all.some((source) => source.includes('*') || source.includes('://') || source.includes('sha256-'))).toBe(false);
    // 'wasm-unsafe-eval' contains the text unsafe-eval; the keyword 'unsafe-eval' itself must not appear.
    expect(all).not.toContain("'unsafe-eval'");
    expect(directives()['connect-src']).toEqual(["'self'"]);
  });

  it('keeps the two inline scripts that the old hashes allowed', () => {
    const inline = page.match(/<script>[\s\S]*?<\/script>/g) ?? [];
    expect(inline).toHaveLength(2);
    expect(inline[0]).toContain("localStorage.setItem('theme', 'dark')");
    expect(inline[1]).toContain('function dedupeBanner()');
  });
});
