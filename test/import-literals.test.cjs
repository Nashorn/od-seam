const assert = require('node:assert/strict');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const config = require('../-appconfig.js');
config.ROOTPATH = '/';
global.BUILDCONFIG = { Prefabs: { Enabled: false } };
const Transpiler = require('../Ecmascript6ClassTranspiler.js');

test('import expansion preserves literal replacement tokens byte for byte', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'seam-literals-'));
    try {
        const file = path.join(directory, 'payload.js');
        const tokens = ['$1', '$2', '$&', '$$', '$`', "$'", '$<name>'];
        const payload = `globalThis.tokens = ${JSON.stringify(tokens)};`;
        await writeFile(file, payload);
        const prefix = '// Before import\n';
        const suffix = '\n// After import';
        let output;
        await new Transpiler().Build(`${prefix}import '${file}';${suffix}`, code => { output = code; });
        assert.equal(output, prefix + payload + suffix);
        const context = {};
        vm.runInNewContext(output, context);
        assert.deepEqual(Array.from(context.tokens), tokens);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});

test('nested imports preserve regex capture replacements and execute correctly', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'seam-nested-'));
    try {
        const leaf = path.join(directory, 'leaf.js');
        const middle = path.join(directory, 'middle.js');
        await writeFile(leaf, 'function normalize(value) { return value.replace(/\\[(\\d+)\\]/g, ".$1"); }');
        await writeFile(middle, `import '${leaf}';\nglobalThis.marker = "$1";`);
        let output;
        await new Transpiler().Build(`import '${middle}';\nglobalThis.result = normalize('chapters[2].scenes[0]');`, code => { output = code; });
        const context = {};
        vm.runInNewContext(output, context);
        assert.equal(context.result, 'chapters.2.scenes.0');
        assert.equal(context.marker, '$1');
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});

test('duplicate imports are still included only once', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'seam-duplicates-'));
    try {
        const file = path.join(directory, 'once.js');
        await writeFile(file, 'globalThis.count = (globalThis.count || 0) + 1;');
        let output;
        await new Transpiler().Build(`import '${file}';\nimport '${file}';`, code => { output = code; });
        const context = {};
        vm.runInNewContext(output, context);
        assert.equal(context.count, 1);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});
