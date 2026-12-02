(function () {
  'use strict';
  const KEY = 'science-review-settings-v1';
  const BANKS = ['植物界', '動物界', '生態系', '人類與環境'];
  // Original chapter IDs remain stable when the maintenance table is renumbered.
  const presetChapters = {
    g7s1: [[1], [2, 3], [4, 5]],
    g7s2: [[1, 2], [3], [4, 5]],
    g8s1: [[1, 2], [3, 4], [5, 6]],
    g8s2: [[1, 2], [3, 4], [5, 6]],
    g9s1: [[1, 2, 5], [3, 6], [4, 7]],
    g9s2: [[1, 3], [2, 4]]
  };
  const curriculumTopics = {
    'g7s2-n-3-s4': '植物界', 'g7s2-n-3-s5': '動物界',
    'g7s2-n-4': '生態系', 'g7s2-n-5': '人類與環境'
  };
  const clone = value => JSON.parse(JSON.stringify(value));
  function validate(data) {
    if (!data || data.schemaVersion !== 1 || !Array.isArray(data.schools) || !Array.isArray(data.units) || !Array.isArray(data.exams)) throw Error('設定檔格式或版本不正確。');
    const ids = rows => {
      const result = new Set();
      for (const row of rows) {
        if (!row || typeof row.id !== 'string' || !/^[a-z0-9-]+$/.test(row.id) || result.has(row.id)) throw Error('識別碼無效或重複。');
        result.add(row.id);
      }
      return result;
    };
    const schools = ids(data.schools), units = ids(data.units);
    ids(data.exams);
    const named = row => typeof row.name === 'string' && row.name.trim() && row.name.length <= (row.curriculum ? 200 : 120);
    const course = row => [7, 8, 9].includes(row.grade) && [1, 2].includes(row.semester);
    if (data.schools.length !== 3 || !['danfeng', 'fuying', 'xinzhuang'].every(id => schools.has(id)) || data.schools.some(row => !named(row))) throw Error('請保留丹鳳、福營、新莊三校設定。');
    for (const unit of data.units) {
      if (!named(unit) || !course(unit) || typeof unit.publisher !== 'string' || !unit.publisher.trim() || typeof unit.note !== 'string' || !['', ...BANKS].includes(unit.bankTopic)) throw Error('單元名稱、冊別或題庫對應無效。');
      if (unit.bankTopic && (unit.grade !== 7 || unit.semester !== 2)) throw Error('現有生物題庫只能對應七下單元。');
    }
    const shared = data.sharedPresets === undefined ? [] : data.sharedPresets;
    if (!Array.isArray(shared)) throw Error('共用預習範圍格式無效。');
    ids(shared);
    for (const row of shared) {
      if (row.id !== `g${row.grade}s${row.semester}-e${row.number}`) throw Error('共用預習考次識別無效。');
    }
    for (const exam of data.exams) {
      for (const [key, limit] of [['rangeNote', 2000], ['source', 500]]) {
        if (exam[key] !== undefined && (typeof exam[key] !== 'string' || exam[key].length > limit)) throw Error('範圍備註或公告來源格式不正確。');
      }
      if (exam.checkedOn !== undefined && exam.checkedOn !== '') {
        const date = exam.checkedOn;
        if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
            !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw Error('核對日期無效。');
      }
      if (!schools.has(exam.schoolId) || typeof exam.confirmed !== 'boolean') throw Error('考次設定無效。');
      if (exam.id !== examId(exam.schoolId, exam.grade, exam.semester, exam.number)) throw Error('考次識別與學校、冊別不一致。');
    }
    for (const exam of [...data.exams, ...shared]) {
      if (!course(exam) || ![1, 2, 3].includes(exam.number) || !Array.isArray(exam.unitIds) || new Set(exam.unitIds).size !== exam.unitIds.length) throw Error('考次設定無效。');
      for (const id of exam.unitIds) {
        const unit = data.units.find(row => row.id === id);
        if (!units.has(id) || unit.grade !== exam.grade || unit.semester !== exam.semester) throw Error('段考範圍包含不存在或不同冊別的單元。');
      }
      const topics = exam.unitIds.map(id => data.units.find(row => row.id === id).bankTopic).filter(Boolean);
      for (const unit of data.units.filter(unit => exam.unitIds.includes(unit.id))) {
        if (unit.retired && exam.confirmed) throw Error('請先取消已移除的章節並重新選擇範圍。');
        if (unit.parentId && exam.unitIds.includes(unit.parentId)) throw Error('已選全章時不需重複選擇其中的小節。');
      }
      if (new Set(topics).size !== topics.length) throw Error('同一考次不可重複指定相同題庫。');
      if (exam.confirmed && exam.unitIds.length === 0) throw Error('請先選擇段考單元，再確認範圍。');
    }
    return clone(data);
  }
  function examId(school, grade, semester, number) { return `${school}-g${grade}s${semester}-e${number}`; }
  function load(useDraft = true) {
    const curriculum = window.ReviewCurriculum.load(useDraft);
    function resolved(raw, draft, warning) {
      const data = window.ReviewCurriculum.apply(validate(raw), curriculum.data);
      return { data: validate(data), draft: Boolean(draft || curriculum.draft), warning: [warning, curriculum.warning].filter(Boolean).join(' ') };
    }
    if (useDraft) {
      try {
        const hash = typeof location !== 'undefined' ? new URLSearchParams(location.hash.slice(1)).get('draft') : null;
        if (hash) return { data: validate(JSON.parse(hash)), draft: true, warning: '' };
        const raw = localStorage.getItem(KEY);
        if (raw) return resolved(JSON.parse(raw), true);
      } catch (error) {
        return resolved(window.SCHOOL_SETTINGS, false, `本機草稿無法讀取，已使用網站設定。${error.message}`);
      }
    }
    return resolved(window.SCHOOL_SETTINGS, false);
  }
  function save(data) {
    const clean = validate(data);
    localStorage.setItem(KEY, JSON.stringify(clean));
    return clean;
  }
  function preset(data, id) {
    const match = /^(danfeng|fuying|xinzhuang)-g([789])s([12])-e([123])$/.exec(id);
    if (!match) return null;
    const [, schoolId, g, s, n] = match;
    const book = 'g' + g + 's' + s;
    const chapters = presetChapters[book][Number(n) - 1];
    const custom = data.sharedPresets?.find(row => row.id === book + '-e' + n);
    if (!custom && !chapters) return null;
    const unitIds = custom ? [...custom.unitIds] : chapters.map(ch => book + '-n-' + ch);
    if (!unitIds.every(uid => data.units.some(u => u.id === uid && (custom || !u.retired)))) return null;
    return { id, schoolId, grade: Number(g), semester: Number(s), number: Number(n), unitIds, confirmed: false };
  }
  function effectiveExam(data, id) {
    return data.exams.find(row => row.id === id) || preset(data, id);
  }
  function practiceUnits(data, unit) {
    if (!unit || unit.retired) return [];
    const rows = [unit, ...data.units.filter(child => child.parentId === unit.id && !child.retired)];
    const result = [];
    for (const row of rows) {
      if (row.bankTopic) result.push(row);
      else if (curriculumTopics[row.id]) {
        const bank = data.units.find(u => !u.curriculum && u.grade === 7 && u.semester === 2 && u.bankTopic === curriculumTopics[row.id]);
        if (bank) result.push(bank);
      }
    }
    return result;
  }
  function scope(data, id) {
    const exam = effectiveExam(data, id);
    if (!exam) return null;
    const units = new Map();
    for (const uid of exam.unitIds) {
      const unit = data.units.find(row => row.id === uid);
      if (!unit || unit.retired) return null;
      for (const bank of practiceUnits(data, unit)) units.set(bank.bankTopic, bank);
    }
    return units.size ? { exam, units: [...units.values()] } : null;
  }
  function unitLabel(unit) { return [unit.code, unit.name].filter(Boolean).join(' '); }
  window.ReviewSettings = { validate, load, save, scope, examId, clone, unitLabel, preset, effectiveExam, practiceUnits };
}());
