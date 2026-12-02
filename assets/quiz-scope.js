(function () {
  const params = new URLSearchParams(location.search);
  const id = params.get('exam');
  if (!id) return;
  const loaded = ReviewSettings.load();
  const scope = ReviewSettings.scope(loaded.data, id);
  const container = document.getElementById('topicOptions');
  container.replaceChildren();
  if (!scope) {
    window.quizQuestions = [];
    document.getElementById('scopeNotice').textContent = '這個考次尚未開放或設定已變更，請返回學校入口重新選擇。';
    return;
  }
  const topics = scope.units.map(unit => unit.bankTopic);
  const selected = new Set(params.getAll('unit'));
  window.quizQuestions = window.quizQuestions.filter(question => topics.includes(question.category));
  scope.units.forEach(unit => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'count-option topic-option';
    button.dataset.topic = unit.bankTopic; button.textContent = unit.name; container.append(button);
    button.classList.toggle('selected', selected.has(unit.id));
  });
  const school = loaded.data.schools.find(row => row.id === scope.exam.schoolId);
  const title = `${school.name}｜${scope.exam.grade}年級${scope.exam.semester === 1 ? '上' : '下'}學期第${scope.exam.number}次段考複習`;
  document.getElementById('title').textContent = title; document.title = title;
  const status = scope.exam.confirmed ? '已確認範圍' : '暫定預習範圍，待學校公告';
  document.getElementById('scopeNotice').textContent = `${status}｜可練單元：${scope.units.map(unit => unit.name).join('、')}${loaded.draft ? '（本機草稿預覽）' : ''}` +
    (scope.exam.rangeNote ? '。範圍備註：' + scope.exam.rangeNote : '');
}());
