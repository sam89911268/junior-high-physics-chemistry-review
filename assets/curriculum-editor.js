(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const model = window.ReviewCurriculum;
  const loaded = model.load();
  let data = loaded.data;
  let dirty = false;
  function status(text, error = false) { $('curriculumStatus').textContent = text; $('curriculumStatus').classList.toggle('error', error); }
  function mark() { dirty = true; status('總表有尚未儲存的修改。'); }
  function number() {
    data.books.forEach(book => book.chapters.forEach((chapter, i) => {
      chapter.code = `Ch${String(i + 1).padStart(2, '0')}`;
      chapter.sections.forEach((section, j) => { section.code = `${i + 1}-${j + 1}`; });
    }));
  }
  function newSection(book) { return { id: model.newId(book, 's'), name: '新小節' }; }
  function newChapter(book) { return { id: model.newId(book, 'c'), name: '新章節', sections: [newSection(book)] }; }
  function button(text, action, label) {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'secondary curriculum-action'; el.textContent = text;
    if (label) el.setAttribute('aria-label', label);
    el.onclick = action; return el;
  }
  function field(value, label, update, chapter = false) {
    const el = document.createElement('textarea'); el.rows = chapter ? 2 : 3; el.maxLength = 200; el.value = value;
    el.className = chapter ? 'chapter-name' : 'section-name'; el.setAttribute('aria-label', label);
    el.oninput = () => { update(el.value); mark(); }; return el;
  }
  function render() {
    number();
    $('curriculumHead').replaceChildren(); $('curriculumBody').replaceChildren(); $('curriculumSources').replaceChildren();
    const columns = Math.max(1, ...data.books.map(book => book.chapters.length));
    $('curriculumTable').style.minWidth = `${120 + columns * 230}px`;
    const corner = document.createElement('th'); corner.scope = 'col'; corner.textContent = '學期'; $('curriculumHead').append(corner);
    for (let i = 0; i < columns; i++) {
      const th = document.createElement('th'); th.scope = 'col'; th.textContent = `Ch${String(i + 1).padStart(2, '0')}`; $('curriculumHead').append(th);
    }
    data.books.forEach(book => {
      const tr = document.createElement('tr');
      const th = document.createElement('th'); th.scope = 'row';
      const title = document.createElement('div'); title.textContent = book.label;
      th.append(title, button('新增章', () => { book.chapters.push(newChapter(book)); mark(); render(); }, `${book.label}新增章`));
      tr.append(th);
      const li = document.createElement('li'); const link = document.createElement('a'); link.href = book.source; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = `${book.label}目錄來源`;
      li.append(link, `：${book.reference}`); $('curriculumSources').append(li);
      for (let i = 0; i < columns; i++) {
        const td = document.createElement('td'); const chapter = book.chapters[i];
        if (!chapter) { td.textContent = '—'; td.className = 'curriculum-empty'; }
        else {
          const code = document.createElement('span'); code.className = 'chapter-code'; code.textContent = chapter.code;
          td.append(code, field(chapter.name, `${book.label} ${chapter.code} 章名`, value => { chapter.name = value; }, true));
          const list = document.createElement('ul');
          chapter.sections.forEach((section, j) => {
            const li = document.createElement('li'); const label = document.createElement('span'); label.className = 'section-code'; label.textContent = section.code;
            const body = document.createElement('div'); body.className = 'section-editor';
            body.append(field(section.name, `${book.label} ${section.code} 小節名稱`, value => { section.name = value; }), button('刪除', () => {
              if (!confirm(`刪除 ${book.label} ${section.code}「${section.name}」？`)) return;
              chapter.sections.splice(j, 1); mark(); render();
            }, `刪除${book.label} ${section.code}小節`));
            li.append(label, body); list.append(li);
          });
          const actions = document.createElement('div'); actions.className = 'chapter-actions';
          actions.append(button('新增小節', () => { chapter.sections.push(newSection(book)); mark(); render(); }, `${book.label} ${chapter.code}新增小節`), button('新增章節', () => {
            book.chapters.splice(i + 1, 0, newChapter(book)); mark(); render();
          }, `${book.label} ${chapter.code}後新增章節`), button('刪除章', () => {
            if (!confirm(`刪除 ${book.label} ${chapter.code}「${chapter.name}」及其全部小節？`)) return;
            book.chapters.splice(i, 1); mark(); render();
          }, `刪除${book.label} ${chapter.code}章`));
          td.append(list, actions);
        }
        tr.append(td);
      }
      $('curriculumBody').append(tr);
    });
    const chapters = data.books.reduce((sum, book) => sum + book.chapters.length, 0);
    const sections = data.books.reduce((sum, book) => sum + book.chapters.reduce((n, chapter) => n + chapter.sections.length, 0), 0);
    $('curriculumCount').textContent = `南一版 · 6 個學期 · ${chapters} 章 · ${sections} 節`;
  }
  $('saveCurriculum').onclick = () => {
    try { number(); const clean = model.validate(data); localStorage.setItem(model.key, JSON.stringify(clean)); window.dispatchEvent(new Event('curriculumsaved')); dirty = false; status('已儲存總表到這台瀏覽器。'); }
    catch (error) { status(`尚未儲存：${error.message}；可匯出備份保留修改。`, true); }
  };
  function download(js) {
    try {
      number(); const text = JSON.stringify(model.validate(data), null, 2);
      const blob = new Blob([js ? `window.NANI_CURRICULUM = ${text};\n` : text], { type: js ? 'text/javascript' : 'application/json' });
      const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = js ? 'nani-curriculum.js' : 'nani-curriculum-backup.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      status(js ? '已匯出總表網站檔，替換 assets/nani-curriculum.js 並發布後才會供其他裝置使用。' : '已匯出總表備份，包含目前修改。');
    } catch (error) { status(error.message, true); }
  }
  $('exportCurriculum').onclick = () => download(false);
  $('exportCurriculumSite').onclick = () => download(true);
  $('importCurriculum').onchange = async () => {
    const file = $('importCurriculum').files[0]; if (!file) return;
    try {
      if (file.size > 2000000) throw Error('備份檔過大。');
      const incoming = model.validate(JSON.parse(await file.text()), model.load(false).data, true);
      if (!confirm('匯入將取代目前總表，確定繼續？')) return;
      data = incoming; mark(); render(); status('已匯入總表，請按「儲存總表」保留。');
    } catch (error) { status(`匯入失敗，總表未變更：${error.message}`, true); }
    finally { $('importCurriculum').value = ''; }
  };
  window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
  render(); if (loaded.warning) status(loaded.warning, true);
}());
