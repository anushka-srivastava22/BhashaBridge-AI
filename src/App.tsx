import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  Compass,
  ImagePlus,
  Loader2,
  Mic,
  Send,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { ProgressView } from './components/ProgressView';
import { QuizPanel } from './components/QuizPanel';
import { VisualDiagramCard } from './components/VisualDiagramCard';
import { SAMPLE_PROBLEMS } from './data/samples';
import { auth, googleProvider, testFirestoreConnection } from './lib/firebase';
import { blobToBase64, compressQuestionImage } from './lib/imageUtils';
import {
  ensureUserProfile,
  fetchStudentProgress,
  loadPreferences,
  recordQuizCompletion,
  saveLearningSession,
  savePreferences,
} from './lib/learningStore';
import type {
  DifficultyLevel,
  ExplainResponse,
  InputMode,
  LanguageCode,
  LearningSessionRecord,
  PaceLevel,
  QuizEvaluationResult,
  QuizQuestion,
  TopicMasteryRecord,
} from './types/learning';

type ActiveTab = 'learn' | 'progress' | 'samples';

const STUDY_DESK_IMAGE = '/src/assets/images/bhashabridge_study_desk_1797587211828.jpg';

export default function App() {
  const initialPrefs = loadPreferences();
  const [activeTab, setActiveTab] = useState<ActiveTab>('learn');
  const [language, setLanguage] = useState<LanguageCode>(initialPrefs.language);
  const [grade, setGrade] = useState<number>(initialPrefs.grade);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [questionText, setQuestionText] = useState('');
  const [attachedImage, setAttachedImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
    compressedKb: number;
  } | null>(null);
  const [inputMode, setInputMode] = useState<InputMode>('text');

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const [isExplaining, setIsExplaining] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [currentExplanation, setCurrentExplanation] = useState<ExplainResponse | null>(null);
  const [currentSession, setCurrentSession] = useState<LearningSessionRecord | null>(null);
  const [currentPace, setCurrentPace] = useState<PaceLevel>('standard');

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizDifficulty, setQuizDifficulty] = useState<DifficultyLevel>('standard');
  const [isLoadingQuiz, setIsLoadingQuiz] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [quizEvaluation, setQuizEvaluation] = useState<QuizEvaluationResult | null>(null);

  const [sessions, setSessions] = useState<LearningSessionRecord[]>([]);
  const [mastery, setMastery] = useState<TopicMasteryRecord[]>([]);
  const [isLoadingProgress, setIsLoadingProgress] = useState(false);
  const [heroImageBroken, setHeroImageBroken] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshProgress = useCallback(async (activeUser: User | null) => {
    setIsLoadingProgress(true);
    try {
      const data = await fetchStudentProgress(activeUser);
      setSessions(data.sessions);
      setMastery(data.mastery);
    } finally {
      setIsLoadingProgress(false);
    }
  }, []);

  useEffect(() => {
    void testFirestoreConnection();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        await ensureUserProfile(nextUser, { language, grade });
      }
      await refreshProgress(nextUser);
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    savePreferences({ language, grade });
    if (authReady && user && user.emailVerified) {
      void ensureUserProfile(user, { language, grade });
    }
  }, [language, grade, authReady, user]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setExplainError(
        err instanceof Error ? err.message : 'Google Sign-In could not be completed.',
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    await refreshProgress(null);
  };

  const handleImagePick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setExplainError(null);
    try {
      const compressed = await compressQuestionImage(file);
      setAttachedImage(compressed);
      setInputMode('image');
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : 'Could not load image.');
    }
  };

  const startVoiceRecording = async () => {
    setExplainError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setExplainError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size < 256) return;
        setIsTranscribing(true);
        try {
          const base64 = await blobToBase64(blob);
          const res = await fetch('/api/learn/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64,
              audioMimeType: blob.type || 'audio/webm',
              language,
            }),
          });
          const data = (await res.json()) as { transcript?: string; error?: string };
          if (!res.ok) {
            throw new Error(data.error || 'Voice transcription failed.');
          }
          if (data.transcript) {
            setQuestionText((prev) => (prev ? `${prev} ${data.transcript}` : data.transcript!));
            setInputMode('voice');
          }
        } catch (err) {
          setExplainError(err instanceof Error ? err.message : 'Voice transcription failed.');
        } finally {
          setIsTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setExplainError('Microphone permission was denied or unavailable.');
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const askQuestion = async (options?: {
    overrideText?: string;
    overrideLang?: LanguageCode;
    overridePace?: PaceLevel;
  }) => {
    const promptText = (options?.overrideText ?? questionText).trim();
    const targetLang = options?.overrideLang ?? language;
    const targetPace = options?.overridePace ?? 'standard';

    if (!promptText && !attachedImage) {
      setExplainError(
        targetLang === 'hi'
          ? 'कृपया अपना प्रश्न लिखें, बोलें या फोटो अपलोड करें।'
          : 'Please type a question, record your voice, or upload a textbook photo.',
      );
      return;
    }

    setActiveTab('learn');
    setIsExplaining(true);
    setExplainError(null);
    setTtsError(null);
    setCurrentPace(targetPace);
    setQuizQuestions([]);
    setQuizEvaluation(null);

    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
      setIsSpeaking(false);
    }

    try {
      const response = await fetch('/api/learn/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: promptText || undefined,
          imageBase64: attachedImage?.base64,
          imageMimeType: attachedImage?.mimeType,
          language: targetLang,
          grade,
          paceLevel: targetPace,
        }),
      });
      const data = (await response.json()) as ExplainResponse & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Could not generate explanation.');
      }

      if (data.refusal) {
        setCurrentExplanation(null);
        setCurrentSession(null);
        setExplainError(
          data.refusalReason ||
            'Please ask an educational question related to your school subjects.',
        );
        return;
      }

      setCurrentExplanation(data);
      const existingMastery = mastery.find((m) => m.topicId === data.topicId);
      setQuizDifficulty(existingMastery?.difficultyLevel ?? 'standard');

      const savedSession = await saveLearningSession({
        user,
        language: targetLang,
        inputMode: attachedImage ? 'image' : inputMode,
        paceLevel: targetPace,
        explanation: data,
      });
      setCurrentSession(savedSession);
      await refreshProgress(user);
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setIsExplaining(false);
    }
  };

  const handleReadAloud = async () => {
    if (!currentExplanation) return;
    if (isSpeaking && audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
      setIsSpeaking(false);
      return;
    }

    setTtsError(null);
    setIsSpeaking(true);
    const speechText = [
      currentExplanation.topicName,
      currentExplanation.analogy,
      ...currentExplanation.steps.map((s) => `${s.title}. ${s.detail}`),
      currentExplanation.keyTakeaway,
    ].join('. ');

    try {
      const res = await fetch('/api/learn/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: speechText.slice(0, 1150),
          language,
        }),
      });
      const data = (await res.json()) as { mimeType?: string; data?: string; error?: string };
      if (!res.ok || !data.data) {
        throw new Error(data.error || 'Audio read-aloud is currently unavailable.');
      }
      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.data}`);
      audioElRef.current = audio;
      audio.onended = () => setIsSpeaking(false);
      audio.onerror = () => {
        setIsSpeaking(false);
        setTtsError('Could not play audio in this browser.');
      };
      await audio.play();
    } catch (err) {
      setIsSpeaking(false);
      setTtsError(err instanceof Error ? err.message : 'Read-aloud failed.');
    }
  };

  const handleStartQuiz = async () => {
    if (!currentExplanation) return;
    setIsLoadingQuiz(true);
    setExplainError(null);
    setQuizEvaluation(null);
    try {
      const res = await fetch('/api/learn/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicName: currentExplanation.topicName,
          questionSummary: currentExplanation.questionSummary,
          language,
          grade,
          difficultyLevel: quizDifficulty,
        }),
      });
      const data = (await res.json()) as {
        difficultyLevel?: DifficultyLevel;
        questions?: QuizQuestion[];
        error?: string;
      };
      if (!res.ok || !data.questions) {
        throw new Error(data.error || 'Could not generate quiz.');
      }
      setQuizQuestions(data.questions);
      if (data.difficultyLevel) {
        setQuizDifficulty(data.difficultyLevel);
      }
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : 'Could not load quiz.');
    } finally {
      setIsLoadingQuiz(false);
    }
  };

  const handleSubmitQuiz = async (answers: number[]) => {
    if (!currentExplanation || !currentSession) return;
    setIsEvaluating(true);
    setExplainError(null);
    try {
      const res = await fetch('/api/learn/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicName: currentExplanation.topicName,
          language,
          grade,
          questions: quizQuestions,
          studentAnswers: answers,
        }),
      });
      const result = (await res.json()) as QuizEvaluationResult & { error?: string };
      if (!res.ok) {
        throw new Error(result.error || 'Could not evaluate answers.');
      }
      setQuizEvaluation(result);
      await recordQuizCompletion({
        user,
        session: currentSession,
        studentAnswers: answers,
        evaluation: result,
      });
      await refreshProgress(user);
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleOpenSavedSession = (sess: LearningSessionRecord) => {
    setLanguage(sess.language);
    setCurrentPace(sess.paceLevel);
    setQuestionText(sess.questionSummary);
    setAttachedImage(null);
    setQuizQuestions([]);
    setQuizEvaluation(null);
    setCurrentSession(sess);
    setCurrentExplanation({
      refusal: false,
      subject: sess.subject,
      topicId: sess.topicId,
      topicName: sess.topicName,
      questionSummary: sess.questionSummary,
      analogy: sess.analogy,
      steps: sess.steps,
      visualDiagram: sess.visualDiagram || {
        kind: 'process_flow',
        title: sess.visualAidTitle || sess.topicName,
        nodes: sess.steps.slice(0, 4).map((s) => ({ label: s.title, sublabel: s.detail })),
        caption: sess.visualAidCaption || '',
      },
      keyTakeaway: sess.keyTakeaway,
      encouragement:
        sess.language === 'hi'
          ? 'शाबाश! आप अपनी गति से सीख रहे हैं।'
          : 'Great job revisiting this concept!',
    });
    setActiveTab('learn');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 md:pb-12">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 h-14">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('learn')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            BhashaBridge AI
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('learn')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'learn'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {language === 'hi' ? 'पूछें और सीखें' : 'Ask & Learn'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('progress')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'progress'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {language === 'hi' ? 'मेरी प्रगति' : 'My Progress'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('samples')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'samples'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {language === 'hi' ? 'उदाहरण पाठ' : 'Sample Lessons'}
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[40px] px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                {language === 'hi' ? 'साइन आउट' : 'Sign Out'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="min-h-[40px] px-4 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-xl hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                {language === 'hi' ? 'Google से साइन इन' : 'Sign In'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        {activeTab === 'learn' && (
          <>
            {/* Workspace Toolbar: Language + Grade */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-0.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                  {language === 'hi'
                    ? 'अपनी भाषा में, अपनी गति से सीखें'
                    : 'Your Language. Your Pace. Your Future.'}
                </h1>
                <p className="text-sm text-slate-600">
                  {language === 'hi'
                    ? 'पाठ्यपुस्तक की फोटो, आवाज़ या टेक्स्ट से कोई भी प्रश्न पूछें।'
                    : 'Ask any school question by text, voice, or a photo of your textbook or notebook.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div
                  role="group"
                  aria-label="Language"
                  className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl"
                >
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    className={`min-h-[36px] px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      language === 'en'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('hi')}
                    className={`min-h-[36px] px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      language === 'hi'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    हिन्दी
                  </button>
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <span>{language === 'hi' ? 'कक्षा' : 'Class'}</span>
                  <select
                    value={grade}
                    onChange={(e) => setGrade(Number(e.target.value))}
                    className="min-h-[40px] px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 tabular-nums"
                  >
                    {[6, 7, 8, 9, 10, 11, 12].map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {/* Two-Zone Desktop Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Zone: Multimodal Input + Step-by-Step Explanation */}
              <div className="lg:col-span-7 space-y-6">
                <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <textarea
                    value={questionText}
                    onChange={(e) => {
                      setQuestionText(e.target.value);
                      if (!attachedImage) setInputMode('text');
                    }}
                    rows={3}
                    maxLength={1500}
                    placeholder={
                      language === 'hi'
                        ? 'अपना प्रश्न लिखें (जैसे: द्विघात समीकरण x² - 5x + 6 = 0 को कैसे हल करें?) या नीचे से फोटो अपलोड करें...'
                        : 'Type your textbook or homework question here, or upload a photo / record voice below...'
                    }
                    className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                  />

                  {attachedImage && (
                    <div className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={attachedImage.previewUrl}
                          alt="Uploaded problem preview"
                          className="w-14 h-14 object-cover rounded-lg border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 truncate">
                            {language === 'hi' ? 'फोटो संलग्न है' : 'Problem photo attached'}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {attachedImage.compressedKb} KB · JPEG
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAttachedImage(null)}
                        aria-label="Remove attached photo"
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    onChange={handleImagePick}
                    className="hidden"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
                      >
                        <Camera className="w-4 h-4 text-slate-600" />
                        <span>{language === 'hi' ? 'फोटो अपलोड' : 'Upload Photo'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
                        disabled={isTranscribing}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 ${
                          isRecording
                            ? 'bg-red-50 border-red-400 text-red-700'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {isTranscribing ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isRecording ? (
                          <Square className="w-4 h-4" />
                        ) : (
                          <Mic className="w-4 h-4 text-slate-600" />
                        )}
                        <span>
                          {isTranscribing
                            ? language === 'hi'
                              ? 'सुन रहा हूँ...'
                              : 'Transcribing...'
                            : isRecording
                              ? language === 'hi'
                                ? 'रोकें'
                                : 'Stop Mic'
                              : language === 'hi'
                                ? 'आवाज़ से पूछें'
                                : 'Voice Ask'}
                        </span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={isExplaining}
                      onClick={() => void askQuestion()}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 disabled:opacity-50 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      {isExplaining ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>{language === 'hi' ? 'समझाएं' : 'Explain Step by Step'}</span>
                    </button>
                  </div>
                </section>

                {explainError && (
                  <div
                    role="alert"
                    className="bg-red-50 border border-red-200 text-red-900 rounded-2xl p-4 text-sm"
                  >
                    {explainError}
                  </div>
                )}

                {isExplaining && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 flex items-center gap-3 text-slate-700">
                    <Loader2 className="w-5 h-5 animate-spin text-blue-700 shrink-0" />
                    <p className="text-sm font-medium">
                      {language === 'hi'
                        ? 'आसान उदाहरण और चरण तैयार किए जा रहे हैं...'
                        : 'Breaking this down into clear steps and everyday examples...'}
                    </p>
                  </div>
                )}

                {!isExplaining && currentExplanation && (
                  <article className="space-y-5">
                    {/* Explanation Header & Controls */}
                    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-slate-500">
                            <span className="capitalize">{currentExplanation.subject}</span>
                            {' · '}
                            <span>
                              {language === 'hi' ? `कक्षा ${grade}` : `Class ${grade}`}
                            </span>
                            {' · '}
                            <span>
                              {currentPace === 'simple'
                                ? language === 'hi'
                                  ? 'सरल मोड'
                                  : 'Simple Pace'
                                : currentPace === 'challenge'
                                  ? language === 'hi'
                                    ? 'गहन मोड'
                                    : 'Deep Pace'
                                  : language === 'hi'
                                    ? 'मानक मोड'
                                    : 'Standard Pace'}
                            </span>
                          </p>
                          <h2 className="text-xl font-bold text-slate-900">
                            {currentExplanation.topicName}
                          </h2>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleReadAloud}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Volume2 className="w-4 h-4 text-blue-700" />
                            <span>
                              {isSpeaking
                                ? language === 'hi'
                                  ? 'रोकें'
                                  : 'Stop Audio'
                                : language === 'hi'
                                  ? 'सुनें'
                                  : 'Listen'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void askQuestion({
                                overrideText: currentExplanation.questionSummary,
                                overridePace: 'simple',
                              })
                            }
                            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                          >
                            {language === 'hi' ? 'और सरल समझाएं' : 'Explain Simpler'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const flipped: LanguageCode = language === 'en' ? 'hi' : 'en';
                              setLanguage(flipped);
                              void askQuestion({
                                overrideText: currentExplanation.questionSummary,
                                overrideLang: flipped,
                                overridePace: currentPace,
                              });
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                          >
                            {language === 'en' ? 'हिन्दी में देखें' : 'View in English'}
                          </button>
                        </div>
                      </div>

                      {ttsError && (
                        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                          {ttsError}
                        </p>
                      )}

                      {/* Everyday Indian Analogy */}
                      <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-4 space-y-1">
                        <p className="text-xs font-semibold text-amber-900">
                          {language === 'hi'
                            ? 'रोज़मर्रा का उदाहरण'
                            : 'Everyday Real-World Analogy'}
                        </p>
                        <p className="text-sm text-slate-800 leading-relaxed">
                          {currentExplanation.analogy}
                        </p>
                      </div>

                      {/* Step-by-Step Breakdown */}
                      <div className="space-y-3 pt-1">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {language === 'hi' ? 'चरण-दर-चरण हल' : 'Step-by-Step Explanation'}
                        </h3>
                        <ol className="space-y-3">
                          {currentExplanation.steps.map((step, index) => (
                            <li
                              key={`${step.title}-${index}`}
                              className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5"
                            >
                              <p className="text-sm font-semibold text-slate-900">
                                <span className="tabular-nums text-blue-700 mr-2">
                                  0{index + 1}.
                                </span>
                                {step.title}
                              </p>
                              <p className="text-sm text-slate-700 leading-relaxed">
                                {step.detail}
                              </p>
                              {step.formulaOrExample && (
                                <p className="text-xs font-mono-math bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-800 mt-1.5">
                                  {step.formulaOrExample}
                                </p>
                              )}
                            </li>
                          ))}
                        </ol>
                      </div>

                      {/* Key Takeaway */}
                      <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-emerald-900">
                            {language === 'hi' ? 'मुख्य सारांश' : 'Key Takeaway'}
                          </p>
                          <p className="text-sm text-slate-800 leading-relaxed">
                            {currentExplanation.keyTakeaway}
                          </p>
                        </div>
                      </div>
                    </section>

                    <VisualDiagramCard
                      diagram={currentExplanation.visualDiagram}
                      language={language}
                    />
                  </article>
                )}
              </div>

              {/* Right Zone: Welcome Illustration + Samples OR Adaptive Quiz */}
              <div className="lg:col-span-5 space-y-6">
                {currentExplanation ? (
                  <QuizPanel
                    language={language}
                    topicName={currentExplanation.topicName}
                    difficultyLevel={quizDifficulty}
                    questions={quizQuestions}
                    isLoadingQuiz={isLoadingQuiz}
                    isEvaluating={isEvaluating}
                    evaluation={quizEvaluation}
                    onStartQuiz={handleStartQuiz}
                    onSubmitAnswers={handleSubmitQuiz}
                    onPracticeSuggested={(suggestedPrompt) => {
                      setQuestionText(suggestedPrompt);
                      setAttachedImage(null);
                      void askQuestion({ overrideText: suggestedPrompt });
                    }}
                  />
                ) : (
                  <div className="space-y-5">
                    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                      {!heroImageBroken ? (
                        <img
                          src={STUDY_DESK_IMAGE}
                          alt="Open notebook showing geometry triangles and light prism diagram"
                          referrerPolicy="no-referrer"
                          onError={() => setHeroImageBroken(true)}
                          className="w-full aspect-[4/3] object-cover"
                        />
                      ) : (
                        <div className="w-full aspect-[4/3] bg-slate-100 flex flex-col items-center justify-center p-6 text-center gap-2">
                          <ImagePlus className="w-8 h-8 text-blue-700" />
                          <p className="text-sm font-semibold text-slate-800">
                            BhashaBridge AI Study Desk
                          </p>
                        </div>
                      )}
                      <div className="p-5 space-y-1.5">
                        <p className="text-xs font-medium text-slate-500">
                          {language === 'hi'
                            ? 'कक्षा 6–12 · हिन्दी और अंग्रेज़ी'
                            : 'Classes 6–12 · Hindi & English'}
                        </p>
                        <h2 className="text-base font-semibold text-slate-900">
                          {language === 'hi'
                            ? 'केवल उत्तर नहीं, पूरी समझ'
                            : 'Built for understanding, not shortcuts'}
                        </h2>
                        <p className="text-sm text-slate-600 leading-relaxed">
                          {language === 'hi'
                            ? 'हर प्रश्न के बाद भारतीय उदाहरण, दृश्य मानचित्र और 3-प्रश्न क्विज़ से अपनी प्रगति जाँचें।'
                            : 'Every explanation pairs relatable Indian analogies with an interactive visual map and a 3-question check.'}
                        </p>
                      </div>
                    </div>

                    <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {language === 'hi' ? 'आज के अभ्यास प्रश्न' : 'Try a Sample Question'}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('samples')}
                          className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                        >
                          {language === 'hi' ? 'सभी देखें' : 'View all'}
                        </button>
                      </div>
                      <div className="space-y-2">
                        {SAMPLE_PROBLEMS.filter((s) => s.language === language)
                          .slice(0, 3)
                          .map((sample) => (
                            <button
                              key={sample.id}
                              type="button"
                              onClick={() => {
                                setQuestionText(sample.question);
                                setGrade(sample.grade);
                                setAttachedImage(null);
                                void askQuestion({
                                  overrideText: sample.question,
                                  overrideLang: sample.language,
                                });
                              }}
                              className="w-full text-left p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white hover:border-blue-600 transition-colors space-y-1"
                            >
                              <p className="text-xs text-slate-500">
                                <span className="capitalize">{sample.subject}</span>
                                {' · '}
                                <span className="tabular-nums">Class {sample.grade}</span>
                              </p>
                              <p className="text-sm font-medium text-slate-900">{sample.title}</p>
                            </button>
                          ))}
                      </div>
                    </section>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {activeTab === 'progress' && (
          <ProgressView
            language={language}
            isSignedIn={Boolean(user && user.emailVerified)}
            sessions={sessions}
            mastery={mastery}
            isLoading={isLoadingProgress}
            onPracticeTopic={(topicName) => {
              const prompt =
                language === 'hi'
                  ? `${topicName} को आसान उदाहरण और चरणों के साथ फिर से समझाइए।`
                  : `Explain ${topicName} step by step with a fresh everyday example.`;
              setQuestionText(prompt);
              void askQuestion({ overrideText: prompt });
            }}
            onOpenSession={handleOpenSavedSession}
            onSignIn={handleSignIn}
          />
        )}

        {activeTab === 'samples' && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  {language === 'hi' ? 'चयनित अभ्यास पाठ' : 'Curated Sample Lessons'}
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {language === 'hi'
                    ? 'तुरंत शुरू करने के लिए नीचे से कोई भी प्रश्न चुनें।'
                    : 'Tap any question below to see step-by-step tutoring in Hindi or English.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {SAMPLE_PROBLEMS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => {
                    setLanguage(sample.language);
                    setGrade(sample.grade);
                    setQuestionText(sample.question);
                    setAttachedImage(null);
                    void askQuestion({
                      overrideText: sample.question,
                      overrideLang: sample.language,
                    });
                  }}
                  className="text-left bg-white border border-slate-200 hover:border-blue-600 rounded-2xl p-5 space-y-2.5 transition-colors flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <p className="text-xs text-slate-500">
                      <span className="capitalize">{sample.subject}</span>
                      {' · '}
                      <span className="tabular-nums">Class {sample.grade}</span>
                      {' · '}
                      <span>{sample.language === 'hi' ? 'हिन्दी' : 'English'}</span>
                    </p>
                    <h3 className="text-base font-semibold text-slate-900">{sample.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                      {sample.question}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-blue-700 pt-2">
                    {sample.language === 'hi' ? 'सीखना शुरू करें →' : 'Start Lesson →'}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Mobile Bottom Navigation (within 15% sticky height cap) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 h-16 grid grid-cols-3 items-center"
      >
        <button
          type="button"
          onClick={() => setActiveTab('learn')}
          className={`h-full flex flex-col items-center justify-center gap-1 ${
            activeTab === 'learn' ? 'text-blue-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <BookOpen className="w-5 h-5" />
          <span className="text-[11px]">{language === 'hi' ? 'सीखें' : 'Learn'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('progress')}
          className={`h-full flex flex-col items-center justify-center gap-1 ${
            activeTab === 'progress' ? 'text-blue-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <Compass className="w-5 h-5" />
          <span className="text-[11px]">{language === 'hi' ? 'प्रगति' : 'Progress'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('samples')}
          className={`h-full flex flex-col items-center justify-center gap-1 ${
            activeTab === 'samples' ? 'text-blue-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <CheckCircle2 className="w-5 h-5" />
          <span className="text-[11px]">{language === 'hi' ? 'पाठ' : 'Samples'}</span>
        </button>
      </nav>
    </div>
  );
}
