// Reads a JavaScript file of the game and finds its texts: the ones passed to t('...') and the
// Russian string literals that are not. The parser is the one of ESLint (a tool the project already
// has), so comments, regular expressions and nested template literals are told apart properly.
//
//   scanFile(path) -> {
//     calls:    [{ text, line }]   every t('<text>', ...) call
//     bare:     [{ text, line }]   a Russian string literal or template literal outside t()
//     problems: [{ what, line }]   a t() call that cannot be collected or would not work
//   }
import { readFileSync } from 'node:fs';
import { Linter } from 'eslint';

// Cyrillic letters, and the Russian quotation marks: a text in them is written for a Russian reader
const RU = /[А-Яа-яЁё«»]/;
const linter = new Linter({ configType: 'flat' });

export function parse(code, filename = 'file.js') {
  const messages = linter.verify(code, [{ languageOptions: { ecmaVersion: 'latest', sourceType: 'module' } }], { filename });
  const fatal = messages.find((m) => m.fatal);
  if (fatal) throw new Error(`${filename}:${fatal.line}: ${fatal.message}`);
  return linter.getSourceCode();
}

// Calls visit(node, parent) for every node of the tree.
export function walk(ast, visit) {
  const go = (node, parent) => {
    if (!node || typeof node.type !== 'string') return;
    visit(node, parent);
    for (const key of Object.keys(node)) {
      if (key === 'parent' || key === 'loc' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) for (const item of child) go(item, node);
      else if (child && typeof child === 'object') go(child, node);
    }
  };
  go(ast, null);
}

const isT = (node) => node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 't';

// The text of a string literal or of a template literal without values; null for anything else.
export function plainText(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
  return null;
}

export function scanSource(code, filename = 'file.js') {
  const source = parse(code, filename);
  const calls = [];
  const bare = [];
  const problems = [];
  const translated = new Set(); // the first arguments of t()
  walk(source.ast, (node) => {
    if (!isT(node)) return;
    const line = node.loc.start.line;
    // `t` must be the imported function, not a local variable that happens to have the same name
    let scope = source.getScope(node);
    let found = null;
    while (scope && !found) {
      found = scope.set.get('t') || null;
      scope = scope.upper;
    }
    const imported = found && found.defs.some((d) => d.type === 'ImportBinding');
    if (!imported) {
      // a local function or callback named t is not a text call; only say so when a text is passed
      if (plainText(node.arguments[0]) !== null && RU.test(plainText(node.arguments[0])))
        problems.push({ what: 't() here is a local variable, not the imported function', line });
      return;
    }
    const text = plainText(node.arguments[0]);
    if (text === null) {
      problems.push({ what: 'the first argument of t() must be a plain string: values go into {0}, {1} ...', line });
      return;
    }
    translated.add(node.arguments[0]);
    calls.push({ text, line });
    const markers = new Set([...text.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1])));
    const values = node.arguments.length - 1;
    const spread = node.arguments.some((a) => a.type === 'SpreadElement');
    if (!spread) for (const i of markers) if (i >= values) problems.push({ what: `marker {${i}} has no value`, line });
  });
  walk(source.ast, (node, parent) => {
    if (translated.has(node)) return;
    if (node.type === 'Literal' && typeof node.value === 'string' && RU.test(node.value)) bare.push({ text: node.value, line: node.loc.start.line });
    else if (node.type === 'TemplateElement' && RU.test(node.value.cooked || '') && !translated.has(parent))
      bare.push({ text: node.value.cooked, line: node.loc.start.line });
  });
  return { calls, bare, problems };
}

export function scanFile(path) {
  return scanSource(readFileSync(path, 'utf8'), path);
}
