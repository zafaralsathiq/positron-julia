import assert from 'node:assert/strict';
import Module from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let currentConfig = {};
const infoLogs = [];
const debugLogs = [];

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
	if (request === 'vscode') {
		return {
			version: '2026.12.0',
			workspace: {
				getConfiguration(section) {
					return {
						get(key, defaultValue) {
							const full = `${section}.${key}`;
							return full in currentConfig ? currentConfig[full] : defaultValue;
						},
					};
				},
			},
		};
	}
	if (request === './extension') {
		return {
			LOGGER: {
				info: (msg) => infoLogs.push(msg),
				debug: (msg) => debugLogs.push(msg),
			},
		};
	}
	return originalLoad.call(this, request, parent, isMain);
};

const { createJuliaKernelSpec } = Module.createRequire(import.meta.url)(
	path.join(rootDir, 'out', 'kernel-spec.js'),
);

const install = { binpath: '/usr/bin/julia', version: '1.12.7' };

// 1. Default backend keeps TidierOrg IJulia launch args untouched
currentConfig = {};
const defSpec = createJuliaKernelSpec(install);
assert.equal(defSpec.argv[0], '/usr/bin/julia');
assert.equal(defSpec.argv[1], '-i');
assert.equal(defSpec.argv[2], '--color=yes');
assert.equal(defSpec.argv[3], '-e');
assert.equal(defSpec.argv[5], '{connection_file}');
assert.equal(defSpec.argv[6], '--logfile');
assert.equal(defSpec.argv[7], '{log_file}');

// 2. Unknown backend value safely falls back to default
currentConfig = { 'positron.julia.backend': 'unknown-value' };
const fallbackSpec = createJuliaKernelSpec(install);
assert.equal(fallbackSpec.argv[1], '-i');
assert.equal(fallbackSpec.argv[3], '-e');

// 3. Superkernel backend uses --threads=auto,1, -m JuliaSuperKernel, --connection-file, and logs to LOGGER.info
infoLogs.length = 0;
currentConfig = {
	'positron.julia.backend': 'superkernel',
	'positron.julia.superkernelPath': '/opt/JuliaSuperKernel.jl',
};
const skSpec = createJuliaKernelSpec(install, '/tmp/user-proj');
assert.deepEqual(skSpec.argv, [
	'/usr/bin/julia',
	'--threads=auto,1',
	'--color=yes',
	'--project=/opt/JuliaSuperKernel.jl',
	'-m',
	'JuliaSuperKernel',
	'--connection-file',
	'{connection_file}',
	'--logfile',
	'{log_file}',
	'--project',
	'/tmp/user-proj',
]);
assert.ok(infoLogs.some((m) => m.includes('/opt/JuliaSuperKernel.jl')));
assert.ok(infoLogs.some((m) => m.includes('superkernel argv:')));

console.log('kernel-spec backend regression test passed (3/3)');
