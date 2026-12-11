import type { VisualLibrary } from '../../src/shared/visual-library';

export function libraryFixture(): VisualLibrary {
  return { characters: [{ id: crypto.randomUUID(), revision: 1, name: '小林', description: '短发，蓝色外套', tags: ['主角'], referencePaths: ['/local/reference.png'] }], templates: [{ id: crypto.randomUUID(), revision: 2, name: '水彩', prompt: '柔和水彩，保持简洁' }] };
}
