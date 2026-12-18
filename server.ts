import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import {
  evaluateQuizProgress,
  generateAdaptiveQuiz,
  generateExplanation,
  synthesizeExplanationSpeech,
  transcribeStudentAudio,
} from './src/server/gemini.ts';
import { rateLimitMiddleware } from './src/server/rateLimit.ts';
import { validateAudioPayload, validateImagePayload } from './src/server/sanitize.ts';
import type { QuizQuestion } from './src/types/learning.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const explainSchema = z.object({
  text: z.string().max(1500).optional(),
  imageBase64: z.string().max(2_300_000).optional(),
  imageMimeType: z.string().max(64).optional(),
  language: z.enum(['en', 'hi']).default('en'),
  grade: z.number().int().min(6).max(12).default(8),
  paceLevel: z.enum(['simple', 'standard', 'challenge']).default('standard'),
});

const quizSchema = z.object({
  topicName: z.string().min(1).max(140),
  questionSummary: z.string().min(1).max(500),
  language: z.enum(['en', 'hi']).default('en'),
  grade: z.number().int().min(6).max(12).default(8),
  difficultyLevel: z.enum(['foundation', 'standard', 'challenge']).default('standard'),
});

const quizQuestionSchema = z.object({
  id: z.string().min(1).max(128),
  prompt: z.string().min(1).max(600),
  options: z.tuple([z.string(), z.string(), z.string(), z.string()]),
  correctIndex: z.number().int().min(0).max(3),
  hint: z.string().max(400),
  explanation: z.string().max(600),
  conceptTag: z.string().min(1).max(120),
});

const evaluateSchema = z.object({
  topicName: z.string().min(1).max(140),
  language: z.enum(['en', 'hi']).default('en'),
  grade: z.number().int().min(6).max(12).default(8),
  questions: z.array(quizQuestionSchema).min(1).max(5),
  studentAnswers: z.array(z.number().int().min(-1).max(3)).min(1).max(5),
});

const transcribeSchema = z.object({
  audioBase64: z.string().min(32).max(3_100_000),
  audioMimeType: z.string().min(3).max(64),
  language: z.enum(['en', 'hi']).default('en'),
});

const ttsSchema = z.object({
  text: z.string().min(2).max(1200),
  language: z.enum(['en', 'hi']).default('en'),
});

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('GEMINI_API_KEY is not configured') || msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    return {
      status: 503,
      message: 'Gemini API key is missing or invalid on the server. Check Settings > Secrets or Secret Manager.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'AI tutor quota is temporarily busy. Please retry in a few seconds.',
    };
  }
  return {
    status: 500,
    message: 'Could not process the learning request right now. Please try again.',
  };
}

export function createApp() {
  const app = express();
  app.set('trust proxy', true);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(self)');
    next();
  });

  app.use(express.json({ limit: '3mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'bhashabridge-ai',
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/learn/explain', rateLimitMiddleware, async (req, res) => {
    const parsed = explainSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid question payload.', details: parsed.error.flatten() });
      return;
    }

    const { text, imageBase64, imageMimeType, language, grade, paceLevel } = parsed.data;
    const hasText = Boolean(text && text.trim().length > 0);
    const hasImage = Boolean(imageBase64);

    if (!hasText && !hasImage) {
      res.status(400).json({ error: 'Please enter a question or upload an image of a problem.' });
      return;
    }

    let validatedImage: { mimeType: string; data: string } | undefined;
    if (hasImage) {
      const check = validateImagePayload(imageMimeType, imageBase64);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      validatedImage = { mimeType: check.mimeType, data: check.data };
    }

    try {
      const result = await generateExplanation({
        text: text?.trim(),
        image: validatedImage,
        language,
        grade,
        paceLevel,
      });
      res.json(result);
    } catch (err) {
      console.error('Explain endpoint error:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/learn/quiz', rateLimitMiddleware, async (req, res) => {
    const parsed = quizSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid quiz request.' });
      return;
    }

    try {
      const result = await generateAdaptiveQuiz(parsed.data);
      res.json(result);
    } catch (err) {
      console.error('Quiz endpoint error:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/learn/evaluate', rateLimitMiddleware, async (req, res) => {
    const parsed = evaluateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid quiz submission.' });
      return;
    }

    try {
      const result = await evaluateQuizProgress({
        topicName: parsed.data.topicName,
        language: parsed.data.language,
        grade: parsed.data.grade,
        questions: parsed.data.questions as QuizQuestion[],
        studentAnswers: parsed.data.studentAnswers,
      });
      res.json(result);
    } catch (err) {
      console.error('Evaluate endpoint error:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/learn/transcribe', rateLimitMiddleware, async (req, res) => {
    const parsed = transcribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid audio payload.' });
      return;
    }

    const check = validateAudioPayload(parsed.data.audioMimeType, parsed.data.audioBase64);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    try {
      const transcript = await transcribeStudentAudio({
        mimeType: check.mimeType,
        data: check.data,
        language: parsed.data.language,
      });
      res.json({ transcript });
    } catch (err) {
      console.error('Transcribe endpoint error:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/learn/tts', rateLimitMiddleware, async (req, res) => {
    const parsed = ttsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid speech synthesis request.' });
      return;
    }

    try {
      const audio = await synthesizeExplanationSpeech(parsed.data);
      res.json(audio);
    } catch (err) {
      console.error('TTS endpoint error:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`BhashaBridge AI listening on http://0.0.0.0:${port}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
