import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  DifficultyLevel,
  ExplainResponse,
  InputMode,
  LanguageCode,
  LearningSessionRecord,
  PaceLevel,
  QuizEvaluationResult,
  TopicMasteryRecord,
} from '../types/learning';
import { db, handleFirestoreError, OperationType } from './firebase';

const GUEST_SESSIONS_KEY = 'bhashabridge_guest_sessions_v1';
const GUEST_MASTERY_KEY = 'bhashabridge_guest_mastery_v1';
const PREF_KEY = 'bhashabridge_preferences_v1';

export interface LocalPreferences {
  language: LanguageCode;
  grade: number;
}

export function loadPreferences(): LocalPreferences {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (!raw) return { language: 'en', grade: 8 };
    const parsed = JSON.parse(raw) as Partial<LocalPreferences>;
    return {
      language: parsed.language === 'hi' ? 'hi' : 'en',
      grade: typeof parsed.grade === 'number' && parsed.grade >= 6 && parsed.grade <= 12 ? parsed.grade : 8,
    };
  } catch {
    return { language: 'en', grade: 8 };
  }
}

export function savePreferences(prefs: LocalPreferences): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now()}-${rand}`;
}

export async function ensureUserProfile(
  user: User,
  prefs: LocalPreferences,
): Promise<void> {
  if (!user.emailVerified) return;
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = (user.displayName || 'Student').trim().slice(0, 80) || 'Student';
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        preferredLanguage: prefs.language,
        gradeLevel: prefs.grade,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        preferredLanguage: prefs.language,
        gradeLevel: prefs.grade,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function saveLearningSession(params: {
  user: User | null;
  language: LanguageCode;
  inputMode: InputMode;
  paceLevel: PaceLevel;
  explanation: ExplainResponse;
}): Promise<LearningSessionRecord> {
  const sessionId = makeSafeId('sess');
  const nowMs = Date.now();
  const safeSummary = params.explanation.questionSummary.slice(0, 500) || 'Study Question';
  const safeTopicName = params.explanation.topicName.slice(0, 140) || 'Concept';
  const safeAnalogy = params.explanation.analogy.slice(0, 1200) || 'Everyday example';
  const safeTakeaway = params.explanation.keyTakeaway.slice(0, 800) || 'Key concept';
  const safeSteps = params.explanation.steps.slice(0, 8).map((s) => ({
    title: s.title.slice(0, 140),
    detail: s.detail.slice(0, 600),
    ...(s.formulaOrExample ? { formulaOrExample: s.formulaOrExample.slice(0, 240) } : {}),
  }));

  const localRecord: LearningSessionRecord = {
    id: sessionId,
    language: params.language,
    inputMode: params.inputMode,
    questionSummary: safeSummary,
    subject: params.explanation.subject,
    topicId: params.explanation.topicId,
    topicName: safeTopicName,
    paceLevel: params.paceLevel,
    analogy: safeAnalogy,
    keyTakeaway: safeTakeaway,
    steps: safeSteps,
    visualAidTitle: params.explanation.visualDiagram?.title?.slice(0, 160),
    visualAidCaption: params.explanation.visualDiagram?.caption?.slice(0, 400),
    visualDiagram: params.explanation.visualDiagram,
    quizStatus: 'pending',
    createdAtMs: nowMs,
  };

  if (params.user && params.user.emailVerified) {
    const uid = params.user.uid;
    const sessionPath = `users/${uid}/sessions/${sessionId}`;
    try {
      await setDoc(doc(db, 'users', uid, 'sessions', sessionId), {
        uid,
        language: params.language,
        inputMode: params.inputMode,
        questionSummary: safeSummary,
        subject: params.explanation.subject,
        topicId: params.explanation.topicId,
        topicName: safeTopicName,
        paceLevel: params.paceLevel,
        analogy: safeAnalogy,
        keyTakeaway: safeTakeaway,
        steps: safeSteps,
        visualAidTitle: (params.explanation.visualDiagram?.title || safeTopicName).slice(0, 160),
        visualAidCaption: (params.explanation.visualDiagram?.caption || '').slice(0, 400),
        quizStatus: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, sessionPath);
    }
    return localRecord;
  }

  // Guest mode local persistence
  try {
    const existing = loadGuestSessions();
    const updated = [localRecord, ...existing].slice(0, 20);
    localStorage.setItem(GUEST_SESSIONS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage limits
  }
  return localRecord;
}

export async function recordQuizCompletion(params: {
  user: User | null;
  session: LearningSessionRecord;
  studentAnswers: number[];
  evaluation: QuizEvaluationResult;
}): Promise<void> {
  const { user, session, studentAnswers, evaluation } = params;
  const quizId = makeSafeId('quiz');
  const clampedScore = Math.max(0, Math.min(100, Math.round(evaluation.scorePercent)));
  const cleanGaps = evaluation.identifiedGaps.map((g) => g.slice(0, 120)).slice(0, 10);
  const cleanRec = `${evaluation.nextRecommendation.topicName}: ${evaluation.nextRecommendation.reason}`.slice(0, 400);

  if (user && user.emailVerified) {
    const uid = user.uid;
    const quizPath = `users/${uid}/sessions/${session.id}/quizzes/${quizId}`;
    try {
      await setDoc(doc(db, 'users', uid, 'sessions', session.id, 'quizzes', quizId), {
        uid,
        sessionId: session.id,
        scorePercent: clampedScore,
        studentAnswers: studentAnswers.slice(0, 5),
        identifiedGaps: cleanGaps,
        nextRecommendation: cleanRec,
        completedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'users', uid, 'sessions', session.id), {
        quizStatus: 'completed',
        quizScore: clampedScore,
        updatedAt: serverTimestamp(),
      });

      const masteryRef = doc(db, 'users', uid, 'topicMastery', session.topicId);
      const existingMastery = await getDoc(masteryRef);
      const prevScore = existingMastery.exists()
        ? (existingMastery.data().masteryScore as number)
        : clampedScore;
      const prevAttempts = existingMastery.exists()
        ? (existingMastery.data().attemptsCount as number)
        : 0;
      const nextScore = existingMastery.exists()
        ? Math.round(prevScore * 0.4 + clampedScore * 0.6)
        : clampedScore;
      const nextDifficulty: DifficultyLevel =
        nextScore >= 80 ? 'challenge' : nextScore >= 50 ? 'standard' : 'foundation';

      if (!existingMastery.exists()) {
        await setDoc(masteryRef, {
          uid,
          subject: session.subject,
          topicId: session.topicId,
          topicName: session.topicName.slice(0, 140),
          masteryScore: nextScore,
          difficultyLevel: nextDifficulty,
          weakConcepts: cleanGaps,
          attemptsCount: 1,
          lastPracticedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(masteryRef, {
          topicName: session.topicName.slice(0, 140),
          masteryScore: nextScore,
          difficultyLevel: nextDifficulty,
          weakConcepts: cleanGaps,
          attemptsCount: prevAttempts + 1,
          lastPracticedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, quizPath);
    }
    return;
  }

  // Guest mode local persistence
  try {
    const sessions = loadGuestSessions().map((s) =>
      s.id === session.id ? { ...s, quizStatus: 'completed' as const, quizScore: clampedScore } : s,
    );
    localStorage.setItem(GUEST_SESSIONS_KEY, JSON.stringify(sessions));

    const masteryList = loadGuestMastery();
    const existingIdx = masteryList.findIndex((m) => m.topicId === session.topicId);
    const prev = existingIdx >= 0 ? masteryList[existingIdx] : null;
    const nextScore = prev ? Math.round(prev.masteryScore * 0.4 + clampedScore * 0.6) : clampedScore;
    const nextDiff: DifficultyLevel =
      nextScore >= 80 ? 'challenge' : nextScore >= 50 ? 'standard' : 'foundation';

    const updatedRecord: TopicMasteryRecord = {
      uid: 'guest',
      subject: session.subject,
      topicId: session.topicId,
      topicName: session.topicName,
      masteryScore: nextScore,
      difficultyLevel: nextDiff,
      weakConcepts: cleanGaps,
      attemptsCount: (prev?.attemptsCount || 0) + 1,
      lastPracticedAtMs: Date.now(),
    };

    if (existingIdx >= 0) {
      masteryList[existingIdx] = updatedRecord;
    } else {
      masteryList.unshift(updatedRecord);
    }
    localStorage.setItem(GUEST_MASTERY_KEY, JSON.stringify(masteryList.slice(0, 30)));
  } catch {
    // Ignore storage limits
  }
}

export async function fetchStudentProgress(user: User | null): Promise<{
  sessions: LearningSessionRecord[];
  mastery: TopicMasteryRecord[];
}> {
  if (user && user.emailVerified) {
    const uid = user.uid;
    try {
      const sessionsQuery = query(
        collection(db, 'users', uid, 'sessions'),
        where('uid', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(20),
      );
      const masteryQuery = query(
        collection(db, 'users', uid, 'topicMastery'),
        where('uid', '==', uid),
        limit(30),
      );
      const [sessSnap, mastSnap] = await Promise.all([
        getDocs(sessionsQuery),
        getDocs(masteryQuery),
      ]);

      const sessions: LearningSessionRecord[] = sessSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          language: data.language,
          inputMode: data.inputMode,
          questionSummary: data.questionSummary,
          subject: data.subject,
          topicId: data.topicId,
          topicName: data.topicName,
          paceLevel: data.paceLevel,
          analogy: data.analogy,
          keyTakeaway: data.keyTakeaway,
          steps: data.steps || [],
          visualAidTitle: data.visualAidTitle,
          visualAidCaption: data.visualAidCaption,
          quizStatus: data.quizStatus,
          quizScore: data.quizScore,
          createdAtMs: data.createdAt?.toMillis?.() ?? Date.now(),
        };
      });

      const mastery: TopicMasteryRecord[] = mastSnap.docs
        .map((d) => {
          const data = d.data();
          return {
            uid: data.uid,
            subject: data.subject,
            topicId: data.topicId,
            topicName: data.topicName,
            masteryScore: data.masteryScore,
            difficultyLevel: data.difficultyLevel,
            weakConcepts: data.weakConcepts || [],
            attemptsCount: data.attemptsCount || 1,
            lastPracticedAtMs: data.lastPracticedAt?.toMillis?.() ?? Date.now(),
          };
        })
        .sort((a, b) => b.lastPracticedAtMs - a.lastPracticedAtMs);

      return { sessions, mastery };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `users/${uid}/sessions`);
    }
  }

  return {
    sessions: loadGuestSessions(),
    mastery: loadGuestMastery(),
  };
}

function loadGuestSessions(): LearningSessionRecord[] {
  try {
    const raw = localStorage.getItem(GUEST_SESSIONS_KEY);
    return raw ? (JSON.parse(raw) as LearningSessionRecord[]) : [];
  } catch {
    return [];
  }
}

function loadGuestMastery(): TopicMasteryRecord[] {
  try {
    const raw = localStorage.getItem(GUEST_MASTERY_KEY);
    return raw ? (JSON.parse(raw) as TopicMasteryRecord[]) : [];
  } catch {
    return [];
  }
}
