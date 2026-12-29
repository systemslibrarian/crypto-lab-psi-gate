import { describe, expect, it } from 'vitest';

import page from '../index.html?raw';
import sandbox from '../node_modules/crypto-lab-hidden-bit/src/student/python/sandbox.ts?raw';

/**
 * The page's Content Security Policy. script-src pins the two inline scripts by their SHA-256
 * hashes. The Challenge runs Python (WebAssembly) inside the page, so the policy also names the one
 * inline script of the runner's frame by its hash and allows WebAssembly and blob: scripts and
 * workers. These tests pin the policy as a whole and recompute the hashes from the scripts.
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

const inlineScripts = (): string[] => [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!);

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
}

/** The hash that the pinned shared component publishes for the script of its runner's frame. */
const SANDBOX_HASH = `'${/PYTHON_SANDBOX_SCRIPT_HASH = '(sha256-[^']+)'/.exec(sandbox)![1]!}'`;

describe('Content Security Policy', () => {
  it('is the policy before the Challenge with what Python needs and no frame-ancestors', async () => {
    expect(directives()).toEqual({
      'default-src': ["'self'"],
      'script-src': ["'self'", ...(await Promise.all(inlineScripts().map(sha256))), SANDBOX_HASH, "'wasm-unsafe-eval'", 'blob:'],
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
    // Only keywords, script hashes and the two schemes the page uses. A host name or a wildcard would be none of them.
    expect(all.filter((source) => !/^'([a-z-]+|sha256-[A-Za-z0-9+/]{43}=)'$/.test(source) && !['blob:', 'data:'].includes(source))).toEqual([]);
    expect(all.some((source) => source.includes('*') || source.includes('://'))).toBe(false);
    // Only styles may be inline without a hash; scripts may not.
    expect(directives()['script-src']).not.toContain("'unsafe-inline'");
    // 'wasm-unsafe-eval' contains the text unsafe-eval; the keyword 'unsafe-eval' itself must not appear.
    expect(all).not.toContain("'unsafe-eval'");
    expect(directives()['connect-src']).toEqual(["'self'"]);
  });

  it('has only the two inline scripts that the hashes name', () => {
    const inline = inlineScripts();
    expect(inline).toHaveLength(2);
    expect(inline[0]).toContain("localStorage.setItem('theme', 'dark')");
    expect(inline[1]).toContain('function dedupeBanner()');
  });
});
