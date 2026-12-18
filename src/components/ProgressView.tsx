import { ArrowRight, BookOpen, CheckCircle2, Target } from 'lucide-react';
import type {
  DifficultyLevel,
  LanguageCode,
  LearningSessionRecord,
  TopicMasteryRecord,
} from '../types/learning';

interface ProgressViewProps {
  language: LanguageCode;
  isSignedIn: boolean;
  sessions: LearningSessionRecord[];
  mastery: TopicMasteryRecord[];
  isLoading: boolean;
  onPracticeTopic: (topicName: string) => void;
  onOpenSession: (session: LearningSessionRecord) => void;
  onSignIn: () => void;
}

const TIER_LABEL: Record<DifficultyLevel, { en: string; hi: string }> = {
  foundation: { en: 'Foundation', hi: 'बुनियादी' },
  standard: { en: 'Standard', hi: 'मानक' },
  challenge: { en: 'Challenge', hi: 'उच्च' },
};

export function ProgressView({
  language,
  isSignedIn,
  sessions,
  mastery,
  isLoading,
  onPracticeTopic,
  onOpenSession,
  onSignIn,
}: ProgressViewProps) {
  const avgMastery =
    mastery.length > 0
      ? Math.round(mastery.reduce((sum, item) => sum + item.masteryScore, 0) / mastery.length)
      : 0;
  const completedQuizzes = sessions.filter((s) => s.quizStatus === 'completed').length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            {language === 'hi' ? 'मेरी सीखने की प्रगति' : 'My Learning Progress'}
          </h2>
          <p className="text-sm text-slate-600">
            {isSignedIn
              ? language === 'hi'
                ? 'आपका अभ्यास डेटा आपके खाते में सुरक्षित रूप से सहेजा गया है।'
                : 'Synced to your account across devices.'
              : language === 'hi'
                ? 'अभी गेस्ट मोड में सहेजा जा रहा है। क्लाउड सिंक के लिए साइन इन करें।'
                : 'Saved locally in Guest Mode. Sign in with Google to sync across devices.'}
          </p>
        </div>
        {!isSignedIn && (
          <button
            type="button"
            onClick={onSignIn}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            {language === 'hi' ? 'Google से सिंक करें' : 'Sign In to Sync'}
          </button>
        )}
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {language === 'hi' ? 'कुल विषय अभ्यास' : 'Topics Practiced'}
          </p>
          <p className="text-3xl font-bold text-slate-900 mt-1 tabular-nums">{mastery.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {language === 'hi' ? 'औसत दक्षता (Mastery)' : 'Average Mastery'}
          </p>
          <p className="text-3xl font-bold text-blue-700 mt-1 tabular-nums">{avgMastery}%</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {language === 'hi' ? 'पूर्ण किए गए क्विज़' : 'Quizzes Completed'}
          </p>
          <p className="text-3xl font-bold text-slate-900 mt-1 tabular-nums">
            {completedQuizzes}
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          {language === 'hi' ? 'प्रगति लोड हो रही है...' : 'Loading your learning records...'}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Mastery List */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Target className="w-4 h-4 text-blue-700" />
                <span>{language === 'hi' ? 'विषयवार दक्षता' : 'Concept Mastery'}</span>
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {mastery.length} {language === 'hi' ? 'विषय' : 'topics'}
              </span>
            </div>

            {mastery.length === 0 ? (
              <p className="text-sm text-slate-600 py-6">
                {language === 'hi'
                  ? 'किसी प्रश्न का स्पष्टीकरण देखने के बाद 3-प्रश्न क्विज़ पूरा करें ताकि यहाँ आपकी दक्षता दिखाई दे।'
                  : 'Complete a 3-question quiz after asking a question to start tracking your mastery here.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {mastery.map((item) => {
                  const statusText =
                    item.masteryScore >= 80
                      ? language === 'hi'
                        ? 'मजबूत पकड़'
                        : 'Strong'
                      : item.masteryScore >= 50
                        ? language === 'hi'
                          ? 'प्रगति पर'
                          : 'Developing'
                        : language === 'hi'
                          ? 'अभ्यास आवश्यक'
                          : 'Needs Focus';
                  return (
                    <div key={item.topicId} className="py-4 first:pt-1 last:pb-1 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {item.topicName}
                          </p>
                          <p className="text-xs text-slate-500">
                            <span className="capitalize">{item.subject}</span>
                            {' · '}
                            <span>{TIER_LABEL[item.difficultyLevel][language]}</span>
                            {' · '}
                            <span>{statusText}</span>
                          </p>
                        </div>
                        <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                          {item.masteryScore}%
                        </span>
                      </div>

                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            item.masteryScore >= 80
                              ? 'bg-emerald-600'
                              : item.masteryScore >= 50
                                ? 'bg-blue-600'
                                : 'bg-amber-500'
                          }`}
                          style={{ width: `${item.masteryScore}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {item.weakConcepts.length > 0 ? (
                          <p className="text-xs text-amber-800">
                            {language === 'hi' ? 'ध्यान दें:' : 'Focus:'}{' '}
                            {item.weakConcepts.join(', ')}
                          </p>
                        ) : (
                          <p className="text-xs text-emerald-700 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {language === 'hi' ? 'सभी मुख्य बिंदु स्पष्ट' : 'Core concepts clear'}
                            </span>
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => onPracticeTopic(item.topicName)}
                          className="min-h-[36px] px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap"
                        >
                          <span>{language === 'hi' ? 'अभ्यास करें' : 'Practice'}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Recent Sessions */}
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-700" />
              <span>{language === 'hi' ? 'हाल के प्रश्न' : 'Recent Sessions'}</span>
            </h3>

            {sessions.length === 0 ? (
              <p className="text-sm text-slate-600 py-6">
                {language === 'hi'
                  ? 'अभी कोई सत्र सहेजा नहीं गया है।'
                  : 'No learning sessions recorded yet.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {sessions.slice(0, 8).map((sess) => (
                  <button
                    key={sess.id}
                    type="button"
                    onClick={() => onOpenSession(sess)}
                    className="w-full text-left py-3.5 first:pt-1 last:pb-1 hover:bg-slate-50 rounded-xl px-2 -mx-2 transition-colors space-y-1"
                  >
                    <p className="text-sm font-medium text-slate-900 line-clamp-2">
                      {sess.questionSummary}
                    </p>
                    <p className="text-xs text-slate-500">
                      <span>{sess.topicName}</span>
                      {' · '}
                      <span>{sess.language === 'hi' ? 'हिन्दी' : 'English'}</span>
                      {' · '}
                      <span className="tabular-nums">
                        {sess.quizStatus === 'completed'
                          ? `${language === 'hi' ? 'क्विज़' : 'Quiz'} ${sess.quizScore ?? 0}%`
                          : language === 'hi'
                            ? 'क्विज़ बाकी'
                            : 'Quiz pending'}
                      </span>
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
