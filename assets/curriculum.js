(function () {
  'use strict';
  const key = 'science-nani-curriculum-v1';
  const labels = ['七上', '七下', '八上', '八下', '九上', '九下'];
  const prefix = book => `g${book.grade}s${book.semester}-n-`;
  const newId = (book, kind) => prefix(book) + kind + '-' +
    Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');

  function validate(value, baseline, importing = false) {
    const data = JSON.parse(JSON.stringify(value));
    if (data?.publisher !== '南一' || !Array.isArray(data.books) || data.books.length !== 6 ||
        (data.idVersion !== undefined && data.idVersion !== 1)) throw Error('請使用南一版六學期總表備份。');
    const seen = new Set();
    const legacy = data.idVersion === undefined;
    function identify(row, book, kind, candidates, siblings, position) {
      if (typeof row.name !== 'string' || !row.name.trim() || row.name.length > 200) throw Error('章節名稱須為 1 至 200 字。');
      if (legacy && row.id === undefined) {
        const matches = candidates.filter(item => item.name === row.name);
        row.id = matches.length === 1 && siblings.filter(item => item.name === row.name).length === 1 ? matches[0].id :
          importing ? newId(book, kind) : prefix(book) + 'legacy-' + kind + '-' + position;
      }
      const format = kind === 'c' ? /^(?:\d+|c-[a-z0-9]+|legacy-c-\d+)$/ : /^(?:\d+-s\d+|s-[a-z0-9]+|legacy-s-\d+-\d+)$/;
      if (typeof row.id !== 'string' || !row.id.startsWith(prefix(book)) ||
          !format.test(row.id.slice(prefix(book).length)) || seen.has(row.id)) throw Error('章節識別碼缺漏、重複或冊別不符。');
      seen.add(row.id);
    }
    data.books.forEach((book, i) => {
      if (book.label !== labels[i] || book.grade !== 7 + Math.floor(i / 2) || book.semester !== i % 2 + 1 ||
          !Array.isArray(book.chapters) || book.chapters.length > 50 || typeof book.reference !== 'string' ||
          typeof book.source !== 'string' || !/^https?:\/\//.test(book.source)) throw Error('學期、章節或目錄來源不正確。');
      const originals = baseline?.books[i].chapters || [];
      book.chapters.forEach((chapter, j) => {
        identify(chapter, book, 'c', originals, book.chapters, String(j + 1));
        chapter.code = 'Ch' + String(j + 1).padStart(2, '0');
        if (!Array.isArray(chapter.sections) || chapter.sections.length > 50) throw Error('每章最多可設定 50 節。');
        const sections = originals.find(row => row.id === chapter.id)?.sections || [];
        chapter.sections.forEach((section, k) => {
          identify(section, book, 's', sections, chapter.sections, `${j + 1}-${k + 1}`);
          section.code = `${j + 1}-${k + 1}`;
        });
      });
    });
    data.idVersion = 1;
    return data;
  }

  function load(useDraft = true) {
    const source = window.NANI_CURRICULUM;
    // Older exported website files have chapter names but no permanent IDs.
    const baseline = source.idVersion ? undefined : { books: source.books.map(book => ({
      chapters: window.SCHOOL_SETTINGS.units.filter(unit => unit.publisher === '南一' &&
        unit.grade === book.grade && unit.semester === book.semester && /^g[789]s[12]-n-\d+$/.test(unit.id))
    })) };
    const published = validate(source, baseline);
    if (useDraft) {
      try {
        const raw = localStorage.getItem(key);
        if (raw) return { data: validate(JSON.parse(raw), published), draft: true };
      } catch (error) {
        return { data: published, warning: `本機總表無法載入，已使用網站總表。${error.message}` };
      }
    }
    return { data: published };
  }

  function apply(settings, curriculum) {
    const existing = new Map(settings.units.map(unit => [unit.id, unit]));
    const current = new Set();
    const units = [];
    function add(row, book, parentId) {
      current.add(row.id);
      units.push({ id: row.id, name: row.name, code: row.code, parentId, curriculum: true,
        grade: book.grade, semester: book.semester, publisher: '南一',
        bankTopic: existing.get(row.id)?.bankTopic || '', note: '' });
    }
    for (const book of curriculum.books) {
      for (const chapter of book.chapters) {
        add(chapter, book, '');
        for (const section of chapter.sections) add(section, book, chapter.id);
      }
    }
    const shared = settings.sharedPresets || [];
    const selected = new Set([...settings.exams, ...shared].flatMap(exam => exam.unitIds));
    const retired = new Set();
    for (const unit of settings.units) {
      if (current.has(unit.id)) continue;
      if (unit.curriculum || (unit.publisher === '南一' && /^g[789]s[12]-n-\d+$/.test(unit.id))) {
        if (selected.has(unit.id)) {
          retired.add(unit.id);
          units.push({ ...unit, curriculum: true, retired: true, bankTopic: '' });
        }
      } else units.push(unit);
    }
    const parents = new Map(units.filter(unit => unit.parentId && !unit.retired).map(unit => [unit.id, unit.parentId]));
    function withoutCoveredSections(exam) {
      const ids = new Set(exam.unitIds);
      return { ...exam, unitIds: exam.unitIds.filter(id => !ids.has(parents.get(id))) };
    }
    const exams = settings.exams.map(exam => ({ ...withoutCoveredSections(exam),
      confirmed: exam.confirmed && !exam.unitIds.some(id => retired.has(id)) }));
    return { ...settings, units, exams, sharedPresets: shared.map(withoutCoveredSections) };
  }
  window.ReviewCurriculum = { key, validate, load, apply, newId };
}());
