/**
 * 把 Core Service 打包成可随桌面端分发的独立产物：
 *
 *   apps/desktop/resources/server/
 *     index.cjs                          esbuild 打成的单文件（除了两个必须真实的依赖）
 *     package.json                       声明 commonjs
 *     node_modules/better-sqlite3/        N-API 预编译二进制，Node 与 Electron 通用
 *     node_modules/netease-cloud-music-api-alger/  依赖目录结构 + vm2，无法打包
 *
 * 说明：
 * - better-sqlite3 13 起改为 N-API + 自带 prebuilds，因此不需要为 Electron 重新编译。
 * - 网易云 API 包内部大量动态 require 与 plugins 目录扫描，只能原样拷贝。
 */
import { build } from 'esbuild';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'apps/desktop/resources/server');
const serverEntry = join(root, 'packages/server/src/index.ts');
const runtimeTarget = process.platform === 'win32' ? 'win32' : process.platform;
const runtimeArch = process.arch === 'x64' ? 'x64' : process.arch;

function resolvePackageDir(name, workspaceDir) {
  const requireFrom = createRequire(join(root, 'packages', workspaceDir, 'package.json'));
  return dirname(requireFrom.resolve(`${name}/package.json`));
}

const PRUNE_PATTERN = /(^|[\\/])(test|tests|__tests__|example|examples|docs|\.github)([\\/]|$)/;
const PRUNE_FILE = /\.(md|markdown|map|ts|d\.ts)$/i;
const PRUNE_FILE_ALLOW = /(^|[\\/])(package\.json|LICENSE|LICENCE)(\.\w+)?$/i;

function nearestPackageDir(filePath) {
  let current = dirname(filePath);
  for (let depth = 0; depth < 12; depth += 1) {
    if (existsSync(join(current, 'package.json'))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return undefined;
}

/** 依赖目录解析：部分包没有导出 package.json，只能从入口文件反查。 */
function resolveDependencyDir(dep, fromDir) {
  const requireFrom = createRequire(join(fromDir, 'package.json'));
  try {
    return dirname(requireFrom.resolve(`${dep}/package.json`));
  } catch {
    /* exports 未暴露 package.json */
  }
  try {
    return nearestPackageDir(requireFrom.resolve(dep));
  } catch {
    return undefined;
  }
}

/**
 * 把一个依赖包及其运行时依赖闭包，按 npm 扁平结构复制到输出目录。
 * pnpm 的符号链接布局无法直接分发，这里按 require 真实路径逐个搬运。
 */
function copyPackageClosure(packageDir, outModules, seen = new Set()) {
  let pkgJson;
  try {
    pkgJson = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
  } catch {
    return;
  }

  const name = pkgJson?.name;
  if (typeof name !== 'string' || seen.has(name)) {
    return;
  }
  seen.add(name);

  copyPackage(packageDir, join(outModules, name), {
    filter: (source) => {
      const rel = relative(packageDir, source);
      if (!rel) {
        return true;
      }
      if (rel.split(/[\\/]/).includes('node_modules')) {
        return false;
      }
      if (PRUNE_PATTERN.test(rel)) {
        return false;
      }
      return !PRUNE_FILE.test(rel) || PRUNE_FILE_ALLOW.test(rel);
    },
  });

  const deps = Object.keys({
    ...(pkgJson.dependencies ?? {}),
    ...(pkgJson.optionalDependencies ?? {}),
  });

  for (const dep of deps) {
    const depDir = resolveDependencyDir(dep, packageDir);
    if (!depDir) {
      console.warn('[server] skip missing dependency %s (required by %s)', dep, name);
      continue;
    }
    copyPackageClosure(depDir, outModules, seen);
  }
}

function copyPackage(source, target, options = {}) {
  if (!existsSync(source)) {
    throw new Error(`缺少依赖目录: ${source}`);
  }

  cpSync(source, target, {
    recursive: true,
    dereference: true,
    filter: options.filter,
  });
}

function totalSize(dir) {
  let size = 0;
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        size += statSync(full).size;
      }
    }
  };
  walk(dir);
  return size;
}

async function main() {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, 'node_modules'), { recursive: true });

  console.log('[server] bundling %s', relative(root, serverEntry));
  await build({
    entryPoints: [serverEntry],
    outfile: join(outDir, 'index.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    // 这两个必须保持真实目录：原生模块 / 动态 require 的第三方包。
    external: [
      'better-sqlite3',
      'netease-cloud-music-api-alger',
      // ws 的可选原生加速依赖，缺失时 ws 会自行降级。
      'bufferutil',
      'utf-8-validate',
    ],
    // createRequire(import.meta.url) 在 cjs 产物里需要显式替换。
    define: { 'import.meta.url': 'importMetaUrl' },
    inject: [join(root, 'scripts/shims/import-meta-url.mjs')],
    legalComments: 'none',
    logLevel: 'warning',
    metafile: true,
  });

  const betterSqlite = resolvePackageDir('better-sqlite3', 'database');
  const sqliteTarget = join(outDir, 'node_modules/better-sqlite3');
  mkdirSync(join(sqliteTarget, 'prebuilds'), { recursive: true });
  for (const file of ['package.json', 'LICENSE']) {
    cpSync(join(betterSqlite, file), join(sqliteTarget, file));
  }
  cpSync(join(betterSqlite, 'lib'), join(sqliteTarget, 'lib'), {
    recursive: true,
    dereference: true,
  });
  const binding = `prebuilds/${runtimeTarget}-${runtimeArch}.node`;
  cpSync(join(betterSqlite, binding), join(sqliteTarget, binding));

  const neteaseApi = resolvePackageDir('netease-cloud-music-api-alger', 'provider-netease');
  copyPackageClosure(neteaseApi, join(outDir, 'node_modules'));

  // 迁移文件必须在运行时可见，由 MMIX_MIGRATIONS_DIR 指向这里。
  cpSync(join(root, 'packages/database/migrations'), join(outDir, 'migrations'), {
    recursive: true,
    dereference: true,
  });

  writeFileSync(
    join(outDir, 'package.json'),
    `${JSON.stringify(
      {
        name: 'mmix-server-bundle',
        private: true,
        type: 'commonjs',
        main: 'index.cjs',
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  console.log(
    '[server] output %s (%s MB)',
    relative(root, outDir),
    (totalSize(outDir) / 1024 / 1024).toFixed(1),
  );
}

main().catch((error) => {
  console.error('[server] build failed:', error);
  process.exit(1);
});
