import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml } from '../src/utils/html.js';
import { createDetailsState } from '../src/components/details-state.js';

test('plain text stays safe inside quoted attributes and element content', () => {
  assert.equal(escapeHtml(`<&>"'`), '&lt;&amp;&gt;&quot;&#39;');
  assert.equal(escapeHtml(0), '0');
});

test('disclosure state is page-local and ignores late events from replaced nodes', () => {
  const page = createDetailsState();
  const el = { id: 'job', open: true, isConnected: true };
  const root = (node) => ({ querySelectorAll: () => [node] });
  page.restoreDetails(root(el));
  page.rememberDetails(root(el));
  el.isConnected = false;
  el.open = false;
  el.ontoggle();
  const next = { ...el, isConnected: true };
  createDetailsState().restoreDetails(root(next));
  assert.equal(next.open, false);
  page.restoreDetails(root(next));
  assert.equal(next.open, true);
});
