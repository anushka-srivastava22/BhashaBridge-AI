import type { DifficultyLevel, QuizQuestion } from '../types/learning.ts';

export interface DeterministicQuizScore {
  scorePercent: number;
  correctCount: number;
  totalQuestions: number;
  questionOutcomes: Array<{
    id: string;
    isCorrect: boolean;
    selectedIndex: number;
    correctIndex: number;
    explanation: string;
    conceptTag: string;
  }>;
  identifiedGaps: string[];
  recommendedDifficulty: DifficultyLevel;
}

export function computeQuizScoreAndGaps(
  questions: QuizQuestion[],
  studentAnswers: number[],
): DeterministicQuizScore {
  const questionOutcomes = questions.map((q, idx) => {
    const rawAns = studentAnswers[idx];
    const selectedIndex =
      typeof rawAns === 'number' && Number.isInteger(rawAns) && rawAns >= 0 && rawAns <= 3
        ? rawAns
        : -1;
    const isCorrect = selectedIndex === q.correctIndex;
    return {
      id: q.id,
      isCorrect,
      selectedIndex,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      conceptTag: q.conceptTag,
    };
  });

  const correctCount = questionOutcomes.filter((o) => o.isCorrect).length;
  const totalQuestions = Math.max(1, questionOutcomes.length);
  const scorePercent = Math.round((correctCount / totalQuestions) * 100);
  const identifiedGaps = Array.from(
    new Set(questionOutcomes.filter((o) => !o.isCorrect).map((o) => o.conceptTag)),
  ).slice(0, 5);

  const recommendedDifficulty: DifficultyLevel =
    scorePercent >= 80 ? 'challenge' : scorePercent >= 50 ? 'standard' : 'foundation';

  return {
    scorePercent,
    correctCount,
    totalQuestions,
    questionOutcomes,
    identifiedGaps,
    recommendedDifficulty,
  };
}
