(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const loaded = ReviewSettings.load(); const data = loaded.data;
  let sheetText = '';
  for (const school of data.schools) {
    const option = document.createElement('option'); option.value = school.id; option.textContent = school.name; $('school').append(option);
  }
  for (const key of ['school', 'grade', 'semester', 'exam']) {
    const wanted = params.get(key);
    if (wanted && Array.from($(key).options).some(option => option.value === wanted)) $(key).value = wanted;
    $(key).addEventListener('change', render);
  }
  function renderPicker(id, units) {
    const boxes = units.map(unit => {
      const label = document.createElement('label'); label.className = 'unit-row';
      const box = document.createElement('input'); box.type = 'checkbox'; box.value = unit.id;
      label.append(box, unit.name); $('practiceUnits').append(label);
      box.onchange = update;
      return box;
    });
    function update() {
      const checked = boxes.filter(box => box.checked);
      $('practiceCount').textContent = `已選 ${checked.length}／${boxes.length} 個可練單元`;
      $('allPractice').disabled = checked.length === boxes.length;
      $('practice').setAttribute('aria-disabled', String(!checked.length));
      if (!checked.length) { $('practice').removeAttribute('href'); return; }
      const query = new URLSearchParams({ exam: id });
      checked.forEach(box => query.append('unit', box.value));
      $('practice').href = 'index.html?' + query + location.hash;
    }
    $('allPractice').onclick = () => { boxes.forEach(box => { box.checked = true; }); update(); };
    $('practicePicker').hidden = $('practice').hidden = false;
    update();
  }
  function render() {
    sheetText = '';
    $('scope').replaceChildren(); $('scopeDetails').replaceChildren();
    $('scopeSheet').hidden = $('sheetActions').hidden = $('manualCopy').hidden = $('practice').hidden = true;
    $('practicePicker').hidden = true; $('practiceUnits').replaceChildren(); $('practice').removeAttribute('href');
    $('sheetStatus').textContent = $('sheetText').value = '';
    document.body.classList.remove('printable-scope');
    if (!$('school').value) { $('summary').textContent = '請先選擇你的學校。'; return; }
    const id = ReviewSettings.examId($('school').value, Number($('grade').value), Number($('semester').value), Number($('exam').value));
    const exam = ReviewSettings.effectiveExam(data, id);
    if (!exam || !exam.unitIds.length) { $('summary').textContent = '老師尚未設定這次段考範圍，可先使用下方生物練習。'; return; }
    const title = ['school', 'grade', 'semester', 'exam'].map(key => $(key).selectedOptions[0].text).join('・') + '範圍';
    const sharedId = `g${exam.grade}s${exam.semester}-e${exam.number}`;
    const presetLabel = data.sharedPresets?.some(row => row.id === sharedId) ? '三校共用預習' : '南一預習';
    const status = exam.confirmed ? '已確認' : data.exams.some(row => row.id === id) ? '本校暫定' : presetLabel;
    $('scopeTitle').textContent = title + '｜' + status;
    $('scopeSheet').hidden = false;
    const lines = [title];
    for (const unitId of exam.unitIds) {
      const unit = data.units.find(row => row.id === unitId);
      const item = document.createElement('li'); item.className = 'unit-row';
      const label = ReviewSettings.unitLabel(unit) + (unit.curriculum && !unit.parentId ? '（全章）' : '') + `（${unit.publisher}）`;
      item.textContent = label; lines.push('• ' + label);
      if (unit.retired || !ReviewSettings.practiceUnits(data, unit).length) {
        const state = document.createElement('small'); state.className = 'bank-state';
        state.textContent = unit.retired ? '章節已移除，待老師重選' : '題庫準備中'; item.append(state);
      }
      $('scope').append(item);
    }
    const ready = ReviewSettings.scope(data, id);
    if (ready) renderPicker(id, ready.units);
    $('summary').textContent = (exam.confirmed ? '學校範圍已確認。' : status + '範圍，學校公告後會更新。') +
      (ready ? '可全選或勾選想加強的單元。' : '目前尚無可開放的練習。');
    if (!exam.confirmed) {
      if (exam.rangeNote) $('summary').textContent += ' 範圍備註：' + exam.rangeNote;
      return;
    }
    for (const [field, label] of [['rangeNote', '範圍備註與排除內容'], ['source', '公告來源'], ['checkedOn', '核對日期']]) {
      if (!exam[field]) continue;
      const text = label + '：' + exam[field];
      const p = document.createElement('p'); p.textContent = text; $('scopeDetails').append(p);
      lines.push(text);
    }
    sheetText = lines.join('\n');
    $('sheetActions').hidden = false;
    document.body.classList.add('printable-scope');
  }
  $('printSheet').onclick = () => { if (sheetText) window.print(); };
  $('copySheet').onclick = async () => {
    const text = sheetText;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (sheetText === text) {
        $('manualCopy').hidden = true;
        $('sheetStatus').textContent = '已複製段考範圍清單。';
      }
    } catch {
      if (sheetText !== text) return;
      $('manualCopy').hidden = false;
      $('sheetText').value = text;
      $('sheetText').focus(); $('sheetText').select();
      if (document.execCommand?.('copy')) {
        $('manualCopy').hidden = true;
        $('copySheet').focus();
        $('sheetStatus').textContent = '已複製段考範圍清單。';
      } else {
        $('sheetStatus').textContent = '清單文字已選取，請使用裝置的複製功能。';
      }
    }
  };
  $('draft').textContent = loaded.warning || (loaded.draft ? '正在預覽這台瀏覽器的設定草稿。' : '');
  render();
}());
