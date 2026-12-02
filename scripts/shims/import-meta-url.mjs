// esbuild 以 cjs 输出时 `import.meta.url` 不可用，构建脚本用 define 把它指向该标识符。
import { pathToFileURL } from 'node:url';

export const importMetaUrl = pathToFileURL(__filename ?? '').href;
