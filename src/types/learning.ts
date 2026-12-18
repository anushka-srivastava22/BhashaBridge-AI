export type LanguageCode = 'en' | 'hi';
export type SubjectCode = 'math' | 'science' | 'english' | 'social' | 'general';
export type PaceLevel = 'simple' | 'standard' | 'challenge';
export type DifficultyLevel = 'foundation' | 'standard' | 'challenge';
export type InputMode = 'text' | 'image' | 'voice';

export interface ExplanationStep {
  title: string;
  detail: string;
  formulaOrExample?: string;
}

export interface VisualDiagramNode {
  label: string;
  sublabel: string;
}

export interface VisualDiagramSpec {
  kind: 'process_flow' | 'formula_breakdown' | 'comparison';
  title: string;
  nodes: VisualDiagramNode[];
  caption: string;
}

export interface ExplainResponse {
  refusal: boolean;
  refusalReason?: string;
  subject: SubjectCode;
  topicId: string;
  topicName: string;
  questionSummary: string;
  analogy: string;
  steps: ExplanationStep[];
  visualDiagram: VisualDiagramSpec;
  keyTakeaway: string;
  encouragement: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  hint: string;
  explanation: string;
  conceptTag: string;
}

export interface QuizGenerateResponse {
  difficultyLevel: DifficultyLevel;
  questions: QuizQuestion[];
}

export interface QuizEvaluationResult {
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
  feedbackMessage: string;
  recommendedDifficulty: DifficultyLevel;
  nextRecommendation: {
    topicName: string;
    reason: string;
    suggestedPrompt: string;
  };
}

export interface SampleProblem {
  id: string;
  subject: SubjectCode;
  grade: number;
  language: LanguageCode;
  title: string;
  question: string;
}

export interface TopicMasteryRecord {
  uid: string;
  subject: SubjectCode;
  topicId: string;
  topicName: string;
  masteryScore: number;
  difficultyLevel: DifficultyLevel;
  weakConcepts: string[];
  attemptsCount: number;
  lastPracticedAtMs: number;
}

export interface LearningSessionRecord {
  id: string;
  language: LanguageCode;
  inputMode: InputMode;
  questionSummary: string;
  subject: SubjectCode;
  topicId: string;
  topicName: string;
  paceLevel: PaceLevel;
  analogy: string;
  keyTakeaway: string;
  steps: ExplanationStep[];
  visualAidTitle?: string;
  visualAidCaption?: string;
  visualDiagram?: VisualDiagramSpec;
  quizStatus: 'pending' | 'completed';
  quizScore?: number;
  createdAtMs: number;
}
