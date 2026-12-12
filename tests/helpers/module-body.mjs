import { parse } from 'acorn';

// VM tests provide imported bindings through their own context.
export function moduleBody(source) {
  const { body } = parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  return body
    .filter((node) => node.type !== 'ImportDeclaration')
    .map((node) => (node.type === 'ExportNamedDeclaration' ? node.declaration : node))
    .filter(Boolean)
    .map((node) => source.slice(node.start, node.end))
    .join('\n');
}
