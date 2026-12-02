/* eslint-disable @typescript-eslint/no-require-imports -- electron-builder 以 CJS 方式加载 hook */
const { cpSync, existsSync } = require('node:fs');
const { join } = require('node:path');

/**
 * electron-builder 会强制排除 `**\/node_modules/**`，
 * 因此 Core Service 的运行时目录（含 native 模块与真实依赖树）
 * 在这里整目录拷贝到 resources/server。
 */
module.exports = async function afterPack(context) {
  const source = join(context.packager.projectDir, 'resources', 'server');
  if (!existsSync(source)) {
    throw new Error(`missing server bundle: ${source} (run "pnpm build:server" first)`);
  }

  const target = join(context.appOutDir, 'resources', 'server');
  cpSync(source, target, { recursive: true, dereference: true });
  console.log(`[mmix] copied server runtime -> ${target}`);
};
