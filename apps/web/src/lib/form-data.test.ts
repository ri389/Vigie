import { describe, expect, it } from 'vitest';
import { formText, formTexts } from './form-data';

describe('form data helpers', () => {
  const data = new FormData();
  data.set('name', 'API');
  data.set('upload', new File(['x'], 'x.txt'));
  data.append('ids', 'a');
  data.append('ids', 'b');
  data.append('ids', new File(['x'], 'y.txt'));

  it('reads text and ignores files or missing fields', () => {
    expect(formText(data, 'name')).toBe('API');
    expect(formText(data, 'upload')).toBe('');
    expect(formText(data, 'missing')).toBe('');
  });

  it('reads repeated text fields', () => {
    expect(formTexts(data, 'ids')).toEqual(['a', 'b']);
  });
});
