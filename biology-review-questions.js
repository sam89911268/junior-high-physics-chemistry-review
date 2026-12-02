window.quizQuestions = [
  ['bio-1', window.biologyPlantQuestions],
  ['bio-2', window.biologyAnimalQuestions],
  ['bio-3', window.biologyEcosystemQuestions],
  ['bio-4', window.biologyHumanEnvironmentQuestions]
].flatMap(([bankId, questions]) => (questions || []).map(question => ({ ...question, bankId })));
