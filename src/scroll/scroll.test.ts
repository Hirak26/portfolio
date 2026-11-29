import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { realm } from '../content';
import { Margins } from './Margins';

describe('the scroll, rendered ahead of time', () => {
  afterEach(() => vi.restoreAllMocks());

  it('gives React nothing to complain of in the margins', () => {
    // A complaint here has meant a page that the browser could not attach to: the chart's titles were once given
    // their text in three pieces, which the server and the browser render differently, and every visit logged an error.
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const html = renderToString(createElement(Margins));
    expect(complaints).not.toHaveBeenCalled();
    for (const place of realm) expect(html).toContain(`<title>${place.name.replace(/'/g, '&#x27;')}: ${place.plain}</title>`);
  });
});
