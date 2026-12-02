/* eslint-disable @typescript-eslint/no-require-imports -- 打包脚本以 CJS 方式运行 */
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

/**
 * electron-builder 只接受严格 semver（0.1.0），但对外展示要的是 v0.1。
 * 这里统一把 package.json 的版本降级成展示用 tag，再通过
 * MMIX_VERSION_TAG 环境变量喂给 artifactName / uninstallDisplayName。
 */
const projectDir = join(__dirname, '..');
const pkg = JSON.parse(readFileSync(join(projectDir, 'package.json'), 'utf8'));
const versionTag = String(pkg.version).replace(/\.0$/, '');
const env = { ...process.env, MMIX_VERSION_TAG: versionTag };

const dirOnly = process.argv.includes('--dir');
const builderArgs = dirOnly ? ['--win', '--dir'] : ['--win'];

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: projectDir,
    env,
    stdio: 'inherit',
    shell: true,
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

console.log(`[package] Mmix v${versionTag} (${pkg.version})`);
run('electron-vite', ['build']);
run('electron-builder', builderArgs);
