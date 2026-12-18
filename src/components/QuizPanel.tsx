import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  DifficultyLevel,
  LanguageCode,
  QuizEvaluationResult,
  QuizQuestion,
} from '../types/learning';

interface QuizPanelProps {
  language: LanguageCode;
  topicName: string;
  difficultyLevel: DifficultyLevel;
  questions: QuizQuestion[];
  isLoadingQuiz: boolean;
  isEvaluating: boolean;
  evaluation: QuizEvaluationResult | null;
  onStartQuiz: () => void;
  onSubmitAnswers: (answers: number[]) => void;
  onPracticeSuggested: (suggestedPrompt: string) => void;
}

const DIFFICULTY_LABELS: Record<DifficultyLevel, { en: string; hi: string }> = {
  foundation: { en: 'Foundation Level', hi: 'बुनियादी स्तर' },
  standard: { en: 'Standard Level', hi: 'मानक स्तर' },
  challenge: { en: 'Challenge Level', hi: 'उच्च स्तर' },
};

export function QuizPanel({
  language,
  topicName,
  difficultyLevel,
  questions,
  isLoadingQuiz,
  isEvaluating,
  evaluation,
  onStartQuiz,
  onSubmitAnswers,
  onPracticeSuggested,
}: QuizPanelProps) {
  const [selected, setSelected] = useState<Record<number, number>>({});
  const [revealedHints, setRevealedHints] = useState<Record<number, boolean>>({});

  const allAnswered =
    questions.length > 0 && questions.every((_, idx) => typeof selected[idx] === 'number');

  const handleSelect = (qIdx: number, optIdx: number) => {
    if (evaluation) return;
    setSelected((prev) => ({ ...prev, [qIdx]: optIdx }));
  };

  if (isLoadingQuiz) {
    return (
      <aside className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-3 text-slate-700">
          <Loader2 className="w-5 h-5 animate-spin text-blue-700 shrink-0" />
          <p className="text-sm font-medium">
            {language === 'hi'
              ? 'आपकी समझ जांचने के लिए प्रश्न तैयार हो रहे हैं...'
              : 'Preparing an adaptive 3-question check for you...'}
          </p>
        </div>
      </aside>
    );
  }

  if (questions.length === 0) {
    return (
      <aside className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-500">
            {language === 'hi' ? 'अभ्यास और मूल्यांकन' : 'Check Understanding'}
            {' · '}
            {DIFFICULTY_LABELS[difficultyLevel][language]}
          </p>
          <h3 className="text-lg font-semibold text-slate-900">
            {language === 'hi'
              ? 'क्या आप इस विषय को आज़माने के लिए तैयार हैं?'
              : 'Ready to check what you learned?'}
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            {language === 'hi'
              ? `${topicName} पर 3 छोटे बहुविकल्पीय प्रश्नों का उत्तर दें ताकि हम आपकी कमियों को पहचानकर अगला कदम सुझा सकें।`
              : `Answer 3 quick questions on ${topicName} so we can measure your mastery and tailor what to learn next.`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSelected({});
            setRevealedHints({});
            onStartQuiz();
          }}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{language === 'hi' ? '3-प्रश्न क्विज़ शुरू करें' : 'Start 3-Question Quiz'}</span>
        </button>
      </aside>
    );
  }

  return (
    <aside className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {DIFFICULTY_LABELS[difficultyLevel][language]}
            {' · '}
            <span className="tabular-nums">{questions.length} Qs</span>
          </p>
          <h3 className="text-base font-semibold text-slate-900 mt-0.5">
            {language === 'hi' ? 'अभ्यास प्रश्नोत्तरी' : 'Adaptive Mastery Quiz'}
          </h3>
        </div>
        {evaluation && (
          <div className="text-right">
            <p className="text-xs text-slate-500">{language === 'hi' ? 'स्कोर' : 'Score'}</p>
            <p className="text-lg font-bold text-blue-700 tabular-nums">
              {evaluation.scorePercent}%
            </p>
          </div>
        )}
      </div>

      <div className="space-y-5">
        {questions.map((q, qIdx) => {
          const outcome = evaluation?.questionOutcomes.find((o) => o.id === q.id);
          return (
            <div key={q.id} className="space-y-2.5 pb-4 border-b border-slate-100 last:border-b-0 last:pb-0">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium text-slate-900 leading-relaxed">
                  <span className="tabular-nums text-slate-500 mr-1.5">{qIdx + 1}.</span>
                  {q.prompt}
                </p>
                {!evaluation && (
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedHints((prev) => ({ ...prev, [qIdx]: !prev[qIdx] }))
                    }
                    className="min-h-[36px] px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>{language === 'hi' ? 'संकेत' : 'Hint'}</span>
                  </button>
                )}
              </div>

              {revealedHints[qIdx] && !evaluation && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  {q.hint}
                </p>
              )}

              <div className="space-y-2">
                {q.options.map((opt, optIdx) => {
                  const isPicked = selected[qIdx] === optIdx;
                  const isCorrectOpt = outcome?.correctIndex === optIdx;

                  let stateClass =
                    'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300';
                  if (!evaluation && isPicked) {
                    stateClass = 'bg-blue-50 border-blue-600 text-slate-900 font-medium';
                  } else if (evaluation && isCorrectOpt) {
                    stateClass = 'bg-emerald-50 border-emerald-600 text-emerald-950 font-medium';
                  } else if (evaluation && isPicked && !outcome?.isCorrect) {
                    stateClass = 'bg-red-50 border-red-500 text-red-950';
                  }

                  return (
                    <button
                      key={`${q.id}-opt-${optIdx}`}
                      type="button"
                      disabled={Boolean(evaluation)}
                      onClick={() => handleSelect(qIdx, optIdx)}
                      className={`w-full text-left min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm transition-colors flex items-center justify-between gap-3 ${stateClass}`}
                    >
                      <span className="leading-snug">{opt}</span>
                      {evaluation && isCorrectOpt && (
                        <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{language === 'hi' ? 'सही' : 'Correct'}</span>
                        </span>
                      )}
                      {evaluation && isPicked && !outcome?.isCorrect && (
                        <span className="flex items-center gap-1 text-xs font-semibold text-red-700 shrink-0">
                          <XCircle className="w-4 h-4" />
                          <span>{language === 'hi' ? 'गलत' : 'Incorrect'}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {evaluation && outcome && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 leading-relaxed">
                  {outcome.explanation}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {!evaluation ? (
        <button
          type="button"
          disabled={!allAnswered || isEvaluating}
          onClick={() => {
            const answers = questions.map((_, idx) => selected[idx] ?? -1);
            onSubmitAnswers(answers);
          }}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
        >
          {isEvaluating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{language === 'hi' ? 'जाँच हो रही है...' : 'Checking Answers...'}</span>
            </>
          ) : (
            <span>{language === 'hi' ? 'उत्तर जमा करें' : 'Submit Answers'}</span>
          )}
        </button>
      ) : (
        <div className="space-y-4 pt-2 border-t border-slate-200">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-500">
              {language === 'hi' ? 'प्रगति विश्लेषण' : 'Mentor Feedback'}
              {' · '}
              {DIFFICULTY_LABELS[evaluation.recommendedDifficulty][language]}
            </p>
            <p className="text-sm text-slate-800 leading-relaxed">{evaluation.feedbackMessage}</p>
          </div>

          {evaluation.identifiedGaps.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  {language === 'hi' ? 'सुधार के क्षेत्र:' : 'Concepts to strengthen:'}
                </span>
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                {evaluation.identifiedGaps.join(' · ')}
              </p>
            </div>
          )}

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
            <p className="text-xs font-medium text-slate-500">
              {language === 'hi' ? 'अगला सुझाया गया कदम' : 'Recommended Next Step'}
            </p>
            <p className="text-sm font-semibold text-slate-900">
              {evaluation.nextRecommendation.topicName}
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              {evaluation.nextRecommendation.reason}
            </p>
            <button
              type="button"
              onClick={() => onPracticeSuggested(evaluation.nextRecommendation.suggestedPrompt)}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-white border border-slate-300 text-sm font-medium text-slate-900 hover:bg-slate-100 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <span>{language === 'hi' ? 'इसे अभी अभ्यास करें' : 'Practice This Next'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
