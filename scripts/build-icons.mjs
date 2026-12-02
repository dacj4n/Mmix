/**
 * 从 assets/icon-source.png 生成发布所需的全套图标：
 *
 *   apps/desktop/assets/icon.png              1024×1024 主图标（圆角、透明外角）
 *   apps/desktop/assets/icon-<size>.png       16/24/32/48/64/128/256/512（窗口、托盘、文档用）
 *   apps/desktop/assets/icon.ico              Windows exe / 安装包（内嵌多尺寸 PNG）
 *
 * 设计稿是纯黑底 + 发光字形，直接缩放会得到一个发灰的小方块，
 * 因此这里先按内容包围盒裁剪成正方形（留一点呼吸空间），再套圆角遮罩。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngToIco from 'png-to-ico';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = join(root, 'apps/desktop/assets');
const sourcePath = join(assetsDir, 'icon-source.png');
const masterSize = 1024;
const pngSizes = [16, 24, 32, 48, 64, 128, 256, 512];
const icoSizes = [16, 24, 32, 48, 64, 128, 256];
// 字形四周留白比例：0.08 表示每侧 8%
const paddingRatio = 0.08;
// 圆角半径（相对边长）
const radiusRatio = 0.22;
const luminanceThreshold = 24;

async function findContentBox() {
  const { data, info } = await sharp(sourcePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let minX = info.width;
  let minY = info.height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const offset = (y * info.width + x) * 4;
      const luminance = Math.max(data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0);
      if (luminance <= luminanceThreshold) {
        continue;
      }
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < 0) {
    throw new Error('图标母版看起来是全黑的，请检查 icon-source.png');
  }

  return {
    left: minX,
    top: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    canvasWidth: info.width,
    canvasHeight: info.height,
  };
}

function squareCrop(box) {
  const side = Math.round(Math.max(box.width, box.height) * (1 + paddingRatio * 2));
  const centerX = box.left + box.width / 2;
  const centerY = box.top + box.height / 2;

  let left = Math.round(centerX - side / 2);
  let top = Math.round(centerY - side / 2);
  // 越界时整体平移回来，避免裁出黑边
  left = Math.min(Math.max(0, left), Math.max(0, box.canvasWidth - side));
  top = Math.min(Math.max(0, top), Math.max(0, box.canvasHeight - side));

  return {
    left,
    top,
    side: Math.min(side, Math.min(box.canvasWidth - left, box.canvasHeight - top)),
  };
}

function roundedMask(size) {
  const radius = Math.max(3, Math.round(size * radiusRatio));
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<rect x="0" y="0" width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="#ffffff"/>` +
      '</svg>',
  );
}

async function main() {
  mkdirSync(assetsDir, { recursive: true });

  const box = await findContentBox();
  const crop = squareCrop(box);
  console.log(
    '[icons] content %dx%d at (%d,%d) -> square crop %d at (%d,%d)',
    box.width,
    box.height,
    box.left,
    box.top,
    crop.side,
    crop.left,
    crop.top,
  );

  const master = await sharp(sourcePath)
    .extract({ left: crop.left, top: crop.top, width: crop.side, height: crop.side })
    .resize(masterSize, masterSize, { fit: 'cover', kernel: 'lanczos3' })
    .composite([{ input: roundedMask(masterSize), blend: 'dest-in' }])
    .png({ compressionLevel: 9 })
    .toBuffer();

  writeFileSync(join(assetsDir, 'icon.png'), master);
  console.log('[icons] icon.png %d×%d', masterSize, masterSize);

  // 渲染层品牌标识（头部 30px、启动屏 54px，128px 足够覆盖高 DPI）
  const logoDir = join(root, 'apps/desktop/src/renderer/src/assets');
  mkdirSync(logoDir, { recursive: true });
  writeFileSync(
    join(logoDir, 'logo.png'),
    await sharp(master).resize(128, 128, { fit: 'cover', kernel: 'lanczos3' }).png().toBuffer(),
  );
  console.log('[icons] renderer logo 128×128');

  for (const size of pngSizes) {
    const buffer = await sharp(master)
      .resize(size, size, { fit: 'cover', kernel: 'lanczos3' })
      .png({ compressionLevel: 9 })
      .toBuffer();
    writeFileSync(join(assetsDir, `icon-${size}.png`), buffer);
  }
  console.log('[icons] png sizes %s', pngSizes.join(', '));

  const icoBuffers = [];
  for (const size of icoSizes) {
    icoBuffers.push(
      await sharp(master).resize(size, size, { fit: 'cover', kernel: 'lanczos3' }).png().toBuffer(),
    );
  }
  const ico = await pngToIco(icoBuffers);
  writeFileSync(join(assetsDir, 'icon.ico'), ico);
  console.log(
    '[icons] icon.ico sizes %s (%s KB)',
    icoSizes.join(', '),
    (ico.length / 1024).toFixed(0),
  );
}

main().catch((error) => {
  console.error('[icons] build failed:', error);
  process.exit(1);
});
