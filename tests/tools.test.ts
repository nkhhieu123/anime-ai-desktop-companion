import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { offeredTools, parseToolCall } from '../src/main/tools/registry';
import { searchFiles } from '../src/main/tools/search';

describe('desktop tool registry', () => {
  it('only offers enabled tools and requires a separate desktop opt-in', () => {
    expect(offeredTools({enabled:false, desktop:true})).toEqual([]);
    const basic = offeredTools({enabled:true, desktop:false}).map(t => t.function.name);
    expect(basic).toContain('open_app');
    expect(basic).not.toContain('capture_screen');
  });
  it.each([
    ['open_url', {url:'file:///C:/Windows'}], ['open_url', {url:'https://a:b@example.com'}],
    ['open_app', {app_id:'cmd'}], ['search_files', {query:'../'}], ['press_key', {key:'Enter'}],
    ['type_text', {text:'a\nb'}], ['click_screen', {x:Infinity,y:0}],
    ['get_system_info', {extra:true}], ['unknown', {}],
  ])('refuses invalid %s arguments', (name, args) => {
    expect(parseToolCall({name, arguments:args})).toBeNull();
  });
  it('accepts a typed model proposal, never a textual imitation', () => {
    const call = {name:'open_app', arguments:{app_id:'notepad'}};
    expect(parseToolCall(call)?.name).toBe('open_app');
    expect(parseToolCall(JSON.stringify(call))).toBeNull();
  });
  it('searches only filenames inside the picked directory, excluding linked folders', async () => {
    const temp = await mkdtemp(join(tmpdir(),'companion-search-'));
    try {
      const root = join(temp,'allowed'), outside = join(temp,'other');
      await mkdir(root); await mkdir(outside);
      await writeFile(join(root,'Note.txt'),''); await writeFile(join(outside,'another-note.txt'),'');
      await symlink(outside, join(root,'link'), process.platform === 'win32' ? 'junction' : 'dir');
      expect(await searchFiles(root,'note',new AbortController().signal)).toEqual(['Note.txt']);
    } finally { await rm(temp,{recursive:true,force:true}); }
  });
});
