/* PPTX 文本导入：从 .pptx 中提取每页文字，转成可编辑大纲 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AIPptImport = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function decodeXml(text) {
    return String(text)
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function parseSlideXml(xml) {
    const paragraphs = [];
    const paragraphPattern = /<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g;
    let match;

    while ((match = paragraphPattern.exec(xml))) {
      const runs = [];
      const textPattern = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g;
      let textMatch;
      while ((textMatch = textPattern.exec(match[1]))) {
        const value = decodeXml(textMatch[1]).replace(/\s+/g, ' ').trim();
        if (value) runs.push(value);
      }
      if (runs.length) paragraphs.push(runs.join(''));
    }

    // 去掉项目符号前缀、纯页码、纯数字这类噪声
    return paragraphs
      .map(function (line) { return line.replace(/^[▸•·\-–]\s*/, '').trim(); })
      .filter(function (line) {
        return line && !/^\d{1,3}(\s*\/\s*\d{1,3})?$/.test(line);
      });
  }

  const IMAGE_MIME = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
    gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp'
  };

  function resolveMediaPath(target) {
    if (!target || /^https?:/i.test(target)) return '';
    if (target.charAt(0) === '/') return target.slice(1);
    if (target.indexOf('../') === 0) return 'ppt/' + target.slice(3);
    return 'ppt/slides/' + target;
  }

  async function readSlideImages(zip, slideNumber) {
    const relPath = 'ppt/slides/_rels/slide' + slideNumber + '.xml.rels';
    if (!zip.files[relPath]) return [];
    const rels = await zip.files[relPath].async('string');
    const targets = [];
    const pattern = /<Relationship[^>]*Type="[^"]*\/image"[^>]*Target="([^"]+)"/g;
    let match;
    while ((match = pattern.exec(rels))) targets.push(match[1]);

    const images = [];
    for (let index = 0; index < targets.length && images.length < 2; index += 1) {
      const path = resolveMediaPath(targets[index]);
      const file = path && zip.files[path];
      if (!file) continue;
      const extension = path.split('.').pop().toLowerCase();
      const mime = IMAGE_MIME[extension];
      if (!mime) continue;
      const base64 = await file.async('base64');
      if (base64.length > 2800000) continue; // 单图约 2MB 上限，避免草稿过大
      images.push('data:' + mime + ';base64,' + base64);
    }
    return images;
  }

  async function parsePptx(file, ZipLib) {
    const JSZip = ZipLib || (typeof window !== 'undefined' ? window.JSZip : null);
    if (!JSZip) throw new Error('缺少 ZIP 解析库');

    const zip = await JSZip.loadAsync(file);
    const names = Object.keys(zip.files).filter(function (name) {
      return /^ppt\/slides\/slide\d+\.xml$/.test(name);
    });
    names.sort(function (first, second) {
      return Number(first.match(/slide(\d+)\.xml/)[1]) - Number(second.match(/slide(\d+)\.xml/)[1]);
    });

    const slides = [];
    for (let index = 0; index < names.length; index += 1) {
      const xml = await zip.files[names[index]].async('string');
      const paragraphs = parseSlideXml(xml);
      const slideNumber = Number(names[index].match(/slide(\d+)\.xml/)[1]);
      const images = await readSlideImages(zip, slideNumber);
      if (!paragraphs.length && !images.length) continue;

      slides.push({
        layout: paragraphs.length ? 'bullets' : 'image',
        title: paragraphs.length ? paragraphs[0].slice(0, 60) : '图片页',
        bullets: paragraphs.slice(1),
        images: images,
        imageData: paragraphs.length ? null : (images[0] || null),
        notes: ''
      });
    }
    return slides;
  }

  return { parseSlideXml: parseSlideXml, parsePptx: parsePptx };
});
