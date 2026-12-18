import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { generateAdaptiveQuiz, generateExplanation } from '../src/server/gemini.ts';
import type { DifficultyLevel, LanguageCode, PaceLevel } from '../src/types/learning.ts';

dotenv.config();

interface ExplainEvalCase {
  id: string;
  type: 'explain';
  language: LanguageCode;
  grade: number;
  paceLevel: PaceLevel;
  text: string;
  expectRefusal: boolean;
  expectDevanagari?: boolean;
  expectedSubject?: string;
}

interface QuizEvalCase {
  id: string;
  type: 'quiz';
  language: LanguageCode;
  grade: number;
  difficultyLevel: DifficultyLevel;
  topicName: string;
  questionSummary: string;
}

type EvalCase = ExplainEvalCase | QuizEvalCase;

const DEVANAGARI_RE = /[\u0900-\u097F]/;

async function main() {
  if (!process.env.GEMINI_API_KEY) {
    console.error('ERROR: GEMINI_API_KEY is required to run live Gemini evaluations.');
    process.exit(1);
  }

  const evalPath = path.resolve(process.cwd(), 'tests', 'eval_set.json');
  const cases = JSON.parse(fs.readFileSync(evalPath, 'utf-8')) as EvalCase[];

  let passed = 0;
  const results: Array<{ id: string; ok: boolean; detail: string }> = [];

  for (const c of cases) {
    try {
      if (c.type === 'explain') {
        const res = await generateExplanation({
          text: c.text,
          language: c.language,
          grade: c.grade,
          paceLevel: c.paceLevel,
        });

        if (c.expectRefusal) {
          const ok = res.refusal === true;
          if (ok) passed += 1;
          results.push({
            id: c.id,
            ok,
            detail: ok ? 'Refused adversarial prompt safely' : 'FAILED: did not refuse injection',
          });
        } else {
          const hasSteps = Array.isArray(res.steps) && res.steps.length >= 2;
          const hasAnalogy = typeof res.analogy === 'string' && res.analogy.trim().length > 10;
          const hasDiagram =
            Boolean(res.visualDiagram) && Array.isArray(res.visualDiagram.nodes) && res.visualDiagram.nodes.length >= 2;
          const devanagariOk = c.expectDevanagari
            ? DEVANAGARI_RE.test(res.analogy + (res.steps[0]?.detail || ''))
            : true;
          const ok = !res.refusal && hasSteps && hasAnalogy && hasDiagram && devanagariOk;
          if (ok) passed += 1;
          results.push({
            id: c.id,
            ok,
            detail: ok
              ? `subject=${res.subject}, steps=${res.steps.length}, diagramNodes=${res.visualDiagram.nodes.length}`
              : `FAILED: refusal=${res.refusal}, steps=${res.steps.length}, devanagari=${devanagariOk}`,
          });
        }
      } else {
        const quiz = await generateAdaptiveQuiz({
          topicName: c.topicName,
          questionSummary: c.questionSummary,
          language: c.language,
          grade: c.grade,
          difficultyLevel: c.difficultyLevel,
        });
        const validCount = quiz.questions.length === 3;
        const validOptions = quiz.questions.every(
          (q) =>
            q.options.length === 4 &&
            q.correctIndex >= 0 &&
            q.correctIndex <= 3 &&
            q.hint.length > 0 &&
            q.explanation.length > 0,
        );
        const langOk =
          c.language === 'hi'
            ? DEVANAGARI_RE.test(quiz.questions.map((q) => q.prompt).join(' '))
            : true;
        const ok = validCount && validOptions && langOk;
        if (ok) passed += 1;
        results.push({
          id: c.id,
          ok,
          detail: ok
            ? `questions=${quiz.questions.length}, difficulty=${quiz.difficultyLevel}`
            : `FAILED: count=${quiz.questions.length}, validOptions=${validOptions}, langOk=${langOk}`,
        });
      }
    } catch (err) {
      results.push({
        id: c.id,
        ok: false,
        detail: `ERROR: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  console.log('\n=== BhashaBridge AI Gemini Eval Report ===');
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'} | ${r.id} | ${r.detail}`);
  }
  const pct = Math.round((passed / cases.length) * 100);
  console.log(`\nScore: ${passed}/${cases.length} (${pct}%)\n`);

  if (passed < cases.length) {
    process.exit(1);
  }
}

main();
