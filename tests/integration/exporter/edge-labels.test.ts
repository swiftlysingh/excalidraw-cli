import { describe, it, expect } from 'vitest';
import { createFlowchartFromDSL } from '../../../src/index.js';
import type { ExcalidrawFile } from '../../../src/types/excalidraw.js';

describe('edge label integration', () => {
  it('binds escaped edge labels to arrows in generated Excalidraw output', async () => {
    const dsl = String.raw`[API] -> "GET /users?name=\"pp\" \\ path" -> [Client]`;
    const raw = await createFlowchartFromDSL(dsl);
    const file: ExcalidrawFile = JSON.parse(raw);

    const arrow = file.elements.find((element) => element.type === 'arrow');
    const text = file.elements.find(
      (element) => element.type === 'text' && element.containerId === arrow?.id
    );
    if (!arrow || !text || text.type !== 'text') throw new Error('expected a labeled arrow');

    expect(arrow.boundElements).toEqual([{ id: text.id, type: 'text' }]);
    expect(text.text).toBe('GET /users?name="pp" \\ path');
    expect(text.containerId).toBe(arrow.id);
  });
});
