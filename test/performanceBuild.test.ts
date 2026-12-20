import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Performance & Build-Time Tailwind CSS Architecture (479.5ms INP Fix)', () => {
  it('removes runtime cdn.tailwindcss.com and stale AI Studio importmap from index.html', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    expect(html).not.toContain('cdn.tailwindcss.com');
    expect(html).not.toContain('type="importmap"');
    expect(html).not.toContain('aistudiocdn.com');
    expect(html).toContain('/icon-192.png');
  });

  it('configures build-time Tailwind CSS v3 and imports index.css in index.tsx', () => {
    expect(existsSync(resolve(process.cwd(), 'tailwind.config.js'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'postcss.config.js'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'index.css'))).toBe(true);

    const css = readFileSync(resolve(process.cwd(), 'index.css'), 'utf8');
    expect(css).toContain('@tailwind base;');
    expect(css).toContain('@tailwind components;');
    expect(css).toContain('@tailwind utilities;');
    expect(css).toContain('color-scheme: dark');
    expect(css).not.toContain('blur(90px)');

    const entry = readFileSync(resolve(process.cwd(), 'index.tsx'), 'utf8');
    expect(entry).toContain("import './index.css'");
  });

  it('removes heavy GPU blur-[90px]/blur-[150px] backdrop layers from App and AuthView', () => {
    const appSource = readFileSync(resolve(process.cwd(), 'App.tsx'), 'utf8');
    const authSource = readFileSync(resolve(process.cwd(), 'views/AuthView.tsx'), 'utf8');
    expect(appSource).not.toContain('blur-[90px]');
    expect(appSource).not.toContain('blur-[150px]');
    expect(authSource).not.toContain('blur-[150px]');
    expect(authSource).not.toContain('blur-[100px]');
  });
});
