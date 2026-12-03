import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checkLegacyStyles } from './check-legacy-styles.mjs';

function inspect(files) {
  const root = mkdtempSync(join(tmpdir(), 'tb-gym-style-check-'));
  try {
    for (const [name, content] of Object.entries(files)) {
      const path = join(root, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
    return checkLegacyStyles(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('rejects old variables, including definitions and fallbacks, with source locations', () => {
  const findings = inspect({
    'theme.scss': ':root {\n --surface: white;\n color: var( --accent, red);\n}',
    'app/core/api/generated/types.gen.ts': 'const example = "var(--surface)";',
  });
  assert.equal(findings.length, 2);
  assert.match(findings[0], /theme\.scss:3/);
  assert.match(findings[1], /theme\.scss:2/);
});

test('a class, binding, or CSS-looking comment cannot hide a default button or old class', () => {
  const findings = inspect({
    'page.ts': `@Component({
      template: '<button class="made-up">Save</button><p class="muted">Help</p>',
      styles: '/* .muted {} button {} */ .other { color: red; }'
    }) class Page { example = 'button {}'; }`,
  });
  assert.equal(findings.length, 2);
  assert.match(findings.join('\n'), /class "muted"/);
  assert.match(findings.join('\n'), /<button>/);
});

test('reads external templates, every styleUrl, and shared styles through a re-export', () => {
  assert.deepEqual(
    inspect({
      'shared.ts': 'export const SHARED = `.muted { color: var(--tb-muted); }`;',
      'bridge.ts': "export { SHARED } from './shared';",
      'page.ts': `import { SHARED } from './bridge';
      @Component({ templateUrl: './page.html', styleUrls: ['./first.scss', './second.scss'],
        styles: [SHARED + ' .extra { color: blue; }'] }) class Page {}`,
      'page.html': '<p class="muted">Help</p><button class="save">Save</button>',
      'first.scss': ':host { display: block; }',
      'second.scss': '.save { background: var(--tb-accent); }',
    }),
    [],
  );
});

test('styles from a sibling component do not hide an unstyled component', () => {
  const findings = inspect({
    'pages.ts': `@Component({ template: '<button>Save</button>', styles: 'button { color: red; }' }) class Styled {}
      @Component({ template: '<button>Save</button>' }) class Unstyled {}`,
  });
  assert.equal(findings.length, 1);
  assert.match(findings[0], /<button>/);
});

test('accepts kit controls and styled tabs; ignores commented examples', () => {
  assert.deepEqual(
    inspect({
      'page.ts': `@Component({ template: \`<button appButton>Save</button><button appIconButton>Close</button>
      <button ngTab>Overview</button><!-- <button>Example</button> -->\`,
      styles: '[ngTab] { background: transparent; }' }) class Page {}`,
      'theme.scss': '// var(--surface) is gone\n:root { color: var(--tb-ink); }',
    }),
    [],
  );
});

test('the prototype lab exemption never permits a legacy variable', () => {
  const findings = inspect({
    'app/dev/hero-lab/hero-lab.ts': `@Component({ template: '<button>Demo</button>', styles: 'button { color: var(--surface); }' }) class Lab {}`,
  });
  assert.equal(findings.length, 1);
  assert.match(findings[0], /pre-brand-v2/);
});

test('rejects the pickers the browser draws, never the kit, a text box or a commented example', () => {
  const findings = inspect({
    'page.ts': `@Component({ template: \`<select name="unit"><option>g</option></select>
      <input type="date"><input type='time'><input class="x" type="datetime-local">
      <input type="text" appTimeInput><input type="number"><app-select label="Unit" />
      <!-- <select></select> <input type="date"> -->\` }) class Page {}`,
  });
  assert.equal(findings.length, 4);
  assert.match(findings[0], /page\.ts:1 {2}<select>/);
  assert.match(findings[1], /page\.ts:2 {2}<input type="date">/);
  assert.match(findings[2], /<input type="time">/);
  assert.match(findings[3], /<input type="datetime-local">/);
});

test('finds a picker however its tag and type are written, never a type it cannot know', () => {
  const findings = inspect({
    'page.ts': `@Component({ template: \`<SELECT></SELECT>
      <input [type]="'date'"><input [attr.type]="'time'"><input type="{{ 'week' }}">
      <input TYPE="Date"><input [type]="kind"><input [type]="single ? 'radio' : 'checkbox'">\` }) class Page {}`,
  });
  assert.equal(findings.length, 5);
  assert.match(findings[0], /<select>/);
  assert.match(findings[1], /<input type="date">/);
  assert.match(findings[2], /<input type="time">/);
  assert.match(findings[3], /<input type="week">/);
  assert.match(findings[4], /<input type="date">/);
});

test('excuses no template, the check-in pages audit A14b rebuilt included', () => {
  const findings = inspect({
    'app/features/checkins/checkin-forms.ts': `@Component({ templateUrl: './checkin-forms.html' }) class Forms {}`,
    'app/features/checkins/checkin-forms.html': '<select><option>Text</option></select>',
    'app/features/checkins/checkin-form.ts': `@Component({ template: '<input type="date">' }) class Form {}`,
  });
  assert.equal(findings.length, 2);
  assert.ok(findings.some((finding) => /checkin-forms\.html:1 {2}<select>/.test(finding)));
  assert.ok(findings.some((finding) => /checkin-form\.ts:1 {2}<input type="date">/.test(finding)));
});

test('rejects "Pro+" on screen under app/, never in a comment, a spec, generated code or outside app/', () => {
  const findings = inspect({
    'app/plans/plans.html':
      '<p i18n>Pro+ until Fri</p>\n<!-- Pro+ was its name -->\n<p>Pro until Fri</p>',
    'app/plans/plans.ts': [
      '// Pro+ in a line comment',
      '/** Pro+ in a document comment */ const said = $localize`your Pro+ plan ends on ${day}:day:`; /* Pro+ */',
      "const url = 'https://example.test // Pro+';",
      "@Component({ template: '<p>Pro+</p><!-- Pro+ -->' }) class Plans {}",
      "const glob = 'src/**/*.ts'; const after = 'Pro+ after a glob';",
      'const fine = $localize`your Pro plan`;',
    ].join('\n'),
    'app/plans/plans.spec.ts': "expect(text).toContain('Pro+');",
    'app/core/api/generated/types.gen.ts': "export const tier = 'Pro+';",
    'testing/fixtures.ts': "export const plan = 'Pro+ Programs';",
  });
  assert.equal(findings.length, 5);
  assert.ok(findings.every((finding) => /"Pro\+" is the code's ProPlus/.test(finding)));
  assert.deepEqual(findings.map((finding) => finding.split('  ')[0]).sort(), [
    'app/plans/plans.html:1',
    'app/plans/plans.ts:2',
    'app/plans/plans.ts:3',
    'app/plans/plans.ts:4',
    'app/plans/plans.ts:5',
  ]);
});
