/* AI PPT Studio —— 页面交互（依赖 vendor/pptxgen.bundle.js 与 generator.js） */
(function () {
  'use strict';

  const form = document.getElementById('form');
  const submit = document.getElementById('submit');
  const statusEl = document.getElementById('status');
  const resultEl = document.getElementById('result');
  const recentEl = document.getElementById('recent');
  const recentList = document.getElementById('recent-list');
  const themeNames = { midnight: '午夜蓝', paper: '纸张白', ocean: '深海青' };

  function setStatus(text, kind) {
    statusEl.textContent = text;
    statusEl.className = 'status' + (kind ? ' ' + kind : '');
  }

  function filenameFor(topic) {
    const safe = topic.replace(/[\\/:*?"<>|]/g, '').slice(0, 24) || '演示稿';
    return safe + '.pptx';
  }

  function makeDownload(url, filename) {
    const link = document.createElement('a');
    link.className = 'download';
    link.href = url;
    link.download = filename;
    link.textContent = '下载 PPTX';
    return link;
  }

  function renderResult(config, count, url, filename) {
    const title = document.createElement('div');
    title.className = 'result-title';
    title.textContent = config.topic;

    const chips = document.createElement('div');
    chips.className = 'chips';
    [count + ' 页', themeNames[config.theme] || config.theme, '浏览器内生成'].forEach(function (text) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = text;
      chips.appendChild(chip);
    });

    resultEl.replaceChildren(title, chips, makeDownload(url, filename));
  }

  function addRecent(topic, count, url, filename) {
    recentEl.hidden = false;
    const li = document.createElement('li');
    li.textContent = topic + ' · ' + count + ' 页 · ';
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.textContent = '下载';
    li.appendChild(link);
    recentList.prepend(li);
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    const config = {
      topic: document.getElementById('topic').value.trim(),
      audience: document.getElementById('audience').value.trim(),
      slides: Number(document.getElementById('slides').value) || 8,
      theme: document.getElementById('theme').value
    };
    if (!config.topic) {
      setStatus('请先填写演示主题', 'err');
      return;
    }

    submit.disabled = true;
    submit.textContent = '生成中…';
    setStatus('正在浏览器内生成，请稍候…', '');

    try {
      const result = await window.AIPptGenerator.generate(window.PptxGenJS, config);
      const filename = filenameFor(config.topic);
      const url = URL.createObjectURL(result.blob);
      renderResult(config, result.count, url, filename);
      addRecent(config.topic, result.count, url, filename);
      setStatus('生成完成，点「下载 PPTX」保存', 'ok');
    } catch (error) {
      console.error(error);
      setStatus('生成失败：' + (error && error.message ? error.message : '未知错误'), 'err');
    } finally {
      submit.disabled = false;
      submit.textContent = '生成演示稿';
    }
  });

  document.getElementById('fill-demo').addEventListener('click', function () {
    document.getElementById('topic').value = '新能源车充电网络规划';
    document.getElementById('audience').value = '公司管理层';
  });
})();
