(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const api = window.ReviewSettings;
  const loaded = api.load();
  let data = loaded.data;
  let rangeDirty = false;
  const message = (text, error = false) => { $('status').textContent = text; $('status').classList.toggle('error', error); };
  const mark = () => { rangeDirty = true; message("段考範圍有尚未儲存的修改。"); };
  function course() { return { grade: Number($('grade').value), semester: Number($('semester').value) }; }
  function currentId() { const c = course(); return api.examId($('school').value, c.grade, c.semester, Number($('exam').value)); }
  function editingShared() { return $('rangeMode').value === 'shared'; }
  function stageRange(edited = false) {
    const unitIds = Array.from($('range').querySelectorAll('input:checked'), input => input.value);
    const number = Number($('exam').value);
    if (editingShared()) {
      if (edited) {
        const { grade, semester } = course();
        const id = `g${grade}s${semester}-e${number}`;
        data.sharedPresets = (data.sharedPresets || []).filter(row => row.id !== id);
        data.sharedPresets.push({ id, grade, semester, number, unitIds });
      }
      return;
    }
    const exam = { id: currentId(), schoolId: $('school').value, ...course(), number, confirmed: $('confirmed').checked, unitIds };
    exam.rangeNote = $('rangeNote').value.trim();
    exam.source = $('source').value.trim();
    exam.checkedOn = $('checkedOn').value;
    const existed = data.exams.some(row => row.id === exam.id);
    data.exams = data.exams.filter(row => row.id !== exam.id);
    if (edited || existed || exam.unitIds.length || exam.confirmed || exam.rangeNote || exam.source || exam.checkedOn) data.exams.push(exam);
  }
  function examFor(schoolId) {
    const c = course();
    return data.exams.find(exam => exam.id === api.examId(schoolId, c.grade, c.semester, Number($('exam').value)));
  }
  function renderComparison() {
    const { grade, semester } = course();
    const overrides = data.schools.map(school => examFor(school.id));
    const exams = data.schools.map((school, i) => overrides[i] || api.preset(data, api.examId(school.id, grade, semester, Number($('exam').value))));
    const selections = exams.map(exam => new Set(exam?.unitIds));
    const active = examFor($('school').value);
    $('confirmed').disabled = !active?.unitIds.length || data.units.some(unit => unit.retired && active.unitIds.includes(unit.id));
    $('comparisonTitle').textContent = `${$('grade').selectedOptions[0].text}・${$('semester').selectedOptions[0].text}・${$('exam').selectedOptions[0].text}`;
    const head = document.createElement('tr');
    for (const title of ['單元', ...data.schools.map((school, i) => {
      const exam = exams[i];
      return school.name + '｜' + (!exam ? '未設定' : !overrides[i] ? '預習' : exam.confirmed ? '已確認' : '草稿');
    })]) {
      const th = document.createElement('th'); th.scope = 'col'; th.textContent = title; head.append(th);
    }
    $('comparisonHead').replaceChildren(head);
    const body = document.createDocumentFragment();
    function row(label, values) {
      const tr = document.createElement('tr');
      const th = document.createElement('th'); th.scope = 'row'; th.textContent = label; tr.append(th);
      for (const value of values) {
        const td = document.createElement('td'); td.textContent = value;
        if (value === '列入') td.className = 'included';
        tr.append(td);
      }
      body.append(tr);
    }
    const units = data.units.filter(unit => unit.grade === grade && unit.semester === semester);
    const parents = new Set(units.filter(unit => !unit.retired).map(unit => unit.parentId));
    for (const unit of units) {
      const selected = selections.some(ids => ids.has(unit.id));
      if (unit.retired || !unit.curriculum) {
        if (!selected) continue;
      } else if (parents.has(unit.id)) continue;
      const label = api.unitLabel(unit) + (unit.curriculum ? '' : `（${unit.publisher}）`);
      row(label + (unit.retired ? '（已移除）' : ''), selections.map((ids, i) => {
        if (!exams[i]?.unitIds.length) return '待設定';
        return ids.has(unit.id) || (!unit.retired && ids.has(unit.parentId)) ? '列入' : '—';
      }));
    }
    if (exams.some(exam => exam?.rangeNote)) row('範圍備註', exams.map(exam => exam?.rangeNote || '—'));
    $('comparisonBody').replaceChildren(body);
    const previous = $('copyFrom').value;
    const sources = data.schools.filter((school, i) => school.id !== $('school').value && overrides[i]?.unitIds.length);
    $('copyFrom').replaceChildren(...sources.map(school => option(school.id, school.name)));
    if (sources.some(school => school.id === previous)) $('copyFrom').value = previous;
    if (!sources.length) $('copyFrom').append(option('', '其他學校尚無可複製的範圍'));
    $('copyFrom').disabled = $('copyRange').disabled = !sources.length;
    $('copyRange').textContent = '複製到' + $('school').selectedOptions[0].text + '為草稿';
    const preset = api.preset(data, currentId());
    $('usePreset').hidden = editingShared() || !!active || !preset?.unitIds.length;
    $('presetHint').textContent = editingShared() ? '三校尚未個別設定此考次時，會採用這組預習範圍。' : active ? '學生使用本校設定的範圍。' : preset?.unitIds.length ?
      '學生目前使用預習範圍：' + preset.unitIds.map(id => api.unitLabel(data.units.find(unit => unit.id === id))).join('、') :
      '此考次尚無預習範圍，可直接勾選單元。';
  }
  function editRange() {
    $('confirmed').checked = false;
    stageRange(true); mark(); renderComparison();
  }
  function option(value, text) { const el = document.createElement('option'); el.value = value; el.textContent = text; return el; }
  function renderRange() {
    const c = course();
    const groupOrder = unit => unit.retired ? 0 : unit.curriculum ? 1 : 2;
    const units = data.units.filter(unit => unit.grade === c.grade && unit.semester === c.semester)
      .sort((left, right) => groupOrder(left) - groupOrder(right));
    const exam = editingShared() ? api.preset(data, currentId()) : examFor($('school').value);
    $('schoolDetails').hidden = $('schoolCopy').hidden = $('school').disabled = editingShared();
    $('save').textContent = editingShared() ? '儲存共用預習範圍' : '儲存範圍設定';
    for (const key of ['rangeNote', 'source', 'checkedOn']) $(key).value = exam?.[key] || '';
    $('copyStatus').textContent = '';
    $('confirmed').checked = Boolean(exam && exam.confirmed);
    $('range').replaceChildren();
    const selected = new Set(exam?.unitIds);
    const children = new Map();
    const headings = new Set();
    for (const unit of units) {
      if (unit.retired && !selected.has(unit.id)) continue;
      const group = unit.retired ? '已從總表移除，請取消勾選並重選' : unit.curriculum ? '南一章節總表' : '其他版本與既有題庫';
      if (!headings.has(group)) {
        headings.add(group);
        const heading = document.createElement('h3'); heading.textContent = group; $('range').append(heading);
      }
      const label = document.createElement('label'); label.className = 'unit-row';
      const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.value = unit.id;
      checkbox.checked = selected.has(unit.id);
      if (unit.parentId && !unit.retired) {
        label.classList.add('range-section');
        checkbox.disabled = selected.has(unit.parentId);
        if (!children.has(unit.parentId)) children.set(unit.parentId, []);
        children.get(unit.parentId).push(checkbox);
      }
      checkbox.onchange = () => {
        for (const child of children.get(unit.id) || []) {
          if (checkbox.checked) child.checked = false;
          child.disabled = checkbox.checked;
        }
        editRange();
        if (unit.retired) renderRange();
      };
      const title = document.createElement('span');
      title.textContent = unit.curriculum ? api.unitLabel(unit) + (!unit.parentId && !unit.retired ? '（全章）' : '') : `${unit.name}（${unit.publisher}）`;
      const bank = document.createElement('small');
      const available = api.practiceUnits(data, unit);
      bank.textContent = unit.retired ? '已移除，需重新確認範圍' : available.length ? '可練習：' + available.map(u => u.name).join('、') : '題庫準備中'; title.append(bank);
      label.append(checkbox, title); $('range').append(label);
    }
    if (!units.length) $('range').textContent = '這個冊別還沒有單元，請先新增。';
    $('preview').href = `catalog.html?school=${encodeURIComponent($('school').value)}&grade=${c.grade}&semester=${c.semester}&exam=${$('exam').value}`;
    renderComparison();
  }
  for (const key of ['rangeNote', 'source', 'checkedOn']) $(key).addEventListener('input', editRange);
  $('usePreset').onclick = () => {
    const exam = api.preset(data, currentId());
    if (!exam || examFor($('school').value)) return;
    data.exams.push(exam); renderRange(); mark();
  };
  $('copyRange').onclick = () => {
    const from = examFor($('copyFrom').value);
    if (!from?.unitIds.length || from.schoolId === $('school').value) return;
    const target = $('school').selectedOptions[0].text;
    if (examFor($('school').value) && !window.confirm(`取代${target}這次的範圍與備註，並清空公告來源及核對日期？`)) return;
    const id = currentId();
    data.exams = data.exams.filter(exam => exam.id !== id);
    data.exams.push({ ...from, id, schoolId: $('school').value, unitIds: [...from.unitIds], confirmed: false, source: '', checkedOn: '' });
    renderRange(); mark();
    $('copyStatus').textContent = `已複製到${target}草稿。請依該校公告核對範圍與備註，再儲存。`;
  };
  function refreshCurriculum() {
    data = window.ReviewCurriculum.apply(data, window.ReviewCurriculum.load().data);
    renderRange();
  }
  window.addEventListener('curriculumsaved', refreshCurriculum);
  window.addEventListener('storage', event => {
    if (event.key === window.ReviewCurriculum.key || event.key === null) refreshCurriculum();
  });
  data.schools.forEach(school => $('school').append(option(school.id, school.name)));
  ['rangeMode', 'school', 'grade', 'semester', 'exam'].forEach(id => $(id).addEventListener('change', () => {
    if (rangeDirty) message('未儲存的範圍已保留在本頁，離開前請儲存。');
    renderRange();
  }));
  $('preview').onclick = event => {
    try {
      stageRange();
      const clean = api.validate(data);
      const selected = new Set([...clean.exams, ...(clean.sharedPresets || [])].flatMap(exam => exam.unitIds));
      clean.units = clean.units.filter(unit => selected.has(unit.id) || unit.bankTopic ||
        (unit.curriculum && (!unit.parentId || api.practiceUnits(clean, unit).length)));
      $('preview').href = $('preview').href.split('#')[0] + '#draft=' + encodeURIComponent(JSON.stringify(clean));
    } catch (error) { event.preventDefault(); message(error.message, true); }
  };
  $('confirmed').onchange = () => { stageRange(); mark(); renderComparison(); };
  $('save').onclick = () => {
    stageRange();
    const candidate = api.clone(data);
    try { data = api.save(candidate); rangeDirty = false; message('已儲存範圍設定。'); renderRange(); }
    catch (error) { message(`範圍尚未儲存：${error.message}`, true); }
  };
  function download(filename, content, type) {
    const blob = new Blob([content], { type }); const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportData(js) {
    try {
      stageRange();
      const text = JSON.stringify(api.validate(data), null, 2);
      download(js ? 'school-settings.js' : 'school-settings-backup.json', js ? `window.SCHOOL_SETTINGS = ${text};\n` : text, js ? 'text/javascript' : 'application/json');
      message(js ? '已匯出網站設定。將 school-settings.js 交給網站維護者替換並發布，其他裝置才會更新。' : '已匯出設定備份。');
    } catch (error) { message(error.message, true); }
  }
  $('exportSite').onclick = () => exportData(true);
  $('exportBackup').onclick = () => exportData(false);
  $('import').onchange = async () => {
    const file = $('import').files[0]; if (!file) return;
    try {
      if (file.size > 2000000) throw Error('設定檔過大。');
      const incoming = api.validate(JSON.parse(await file.text()));
      if (!window.confirm('匯入會取代目前本機設定，建議先匯出備份。確定匯入？')) return;
      data = api.save(window.ReviewCurriculum.apply(incoming, window.ReviewCurriculum.load().data)); rangeDirty = false; renderRange(); message('已匯入並儲存本機草稿。');
    } catch (error) { message(`匯入失敗，原設定未變更：${error.message}`, true); }
    finally { $('import').value = ''; }
  };
  window.addEventListener('beforeunload', event => { if (rangeDirty) { event.preventDefault(); event.returnValue = ''; } });
  renderRange(); message(loaded.warning || (loaded.draft ? '已載入這台瀏覽器的草稿。' : '已載入網站設定；各校段考範圍等待設定。'));
}());
