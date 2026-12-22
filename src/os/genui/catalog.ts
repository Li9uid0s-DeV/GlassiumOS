import { defineCatalog, autoFixSpec, isNonEmptySpec, type Spec } from '@json-render/core';
import { schema } from '@json-render/react';
import { z } from 'zod';
import { backendFetch } from '../backendConfig';

/**
 * GlassiumOS 6 — Glasispect UI: Generative Catalog
 * Powered by vercel-labs/json-render (@json-render/core + @json-render/react)
 */
export const glasispectGenUICatalog = defineCatalog(schema, {
  components: {
    Stack: {
      props: z.object({
        direction: z.enum(['vertical', 'horizontal']).optional(),
        gap: z.enum(['sm', 'md', 'lg']).optional(),
      }),
      slots: ['default'],
      description: 'Flex container for arranging child components vertically or horizontally.',
    },
    Grid: {
      props: z.object({
        columns: z.union([z.literal(2), z.literal(3)]).optional(),
        gap: z.enum(['sm', 'md']).optional(),
      }),
      slots: ['default'],
      description: 'Responsive 2-column or 3-column grid container.',
    },
    SectionCard: {
      props: z.object({
        title: z.string(),
        subtitle: z.string().optional(),
      }),
      slots: ['default'],
      description: 'Crisp Glasispect 1st-Gen style solid card container with header and body.',
    },
    TextBlock: {
      props: z.object({
        text: z.string(),
        emphasis: z.enum(['normal', 'muted', 'lead']).optional(),
      }),
      description: 'Structured text paragraph for concise explanations.',
    },
    MetricTile: {
      props: z.object({
        label: z.string(),
        value: z.string(),
        detail: z.string().optional(),
        tone: z.enum(['neutral', 'positive', 'warning']).optional(),
      }),
      description: 'Single KPI metric tile with tabular numerals.',
    },
    BarChart: {
      props: z.object({
        title: z.string(),
        unit: z.string().optional(),
        items: z.array(
          z.object({
            label: z.string(),
            value: z.number(),
          })
        ),
      }),
      description: 'Horizontal bar chart for comparing up to 6 quantitative values.',
    },
    DataTable: {
      props: z.object({
        headers: z.array(z.string()),
        rows: z.array(z.array(z.string())),
      }),
      description: 'Structured comparison table with sticky headers.',
    },
    Timeline: {
      props: z.object({
        items: z.array(
          z.object({
            step: z.string(),
            title: z.string(),
            detail: z.string(),
          })
        ),
      }),
      description: 'Chronological or sequential workflow timeline.',
    },
    Checklist: {
      props: z.object({
        title: z.string().optional(),
        items: z.array(
          z.object({
            id: z.string(),
            label: z.string(),
            checked: z.boolean().optional(),
          })
        ),
      }),
      description: 'Interactive checklist with real toggleable checkboxes and completion counter.',
    },
    Callout: {
      props: z.object({
        title: z.string(),
        body: z.string(),
        tone: z.enum(['info', 'success', 'warning']).optional(),
      }),
      description: 'Left-accented informational or cautionary callout block.',
    },
    CodeSnippet: {
      props: z.object({
        language: z.string(),
        code: z.string(),
        caption: z.string().optional(),
      }),
      description: 'Monospace code viewer with one-click copy support.',
    },
    TrackCard: {
      props: z.object({
        title: z.string(),
        artist: z.string(),
        album: z.string().optional(),
        note: z.string().optional(),
        durationSec: z.number().optional(),
      }),
      description: 'Official music track card that streams via Tidal Proxy primary source when clicked.',
    },
    ActionButton: {
      props: z.object({
        label: z.string(),
        variant: z.enum(['primary', 'secondary']).optional(),
        actionType: z.enum(['open_app', 'play_track', 'set_theme', 'run_prompt', 'copy_text']),
        payload: z.string(),
        secondaryPayload: z.string().optional(),
      }),
      description: 'Interactive OS action button wired to GlassiumOS window manager, theme, or Tidal music.',
    },
    Divider: {
      props: z.object({}),
      description: 'Hairline horizontal separator.',
    },
  },
  actions: {},
});

export type GenUISpec = Spec;

export interface GenUIActionEvent {
  actionType: 'open_app' | 'play_track' | 'set_theme' | 'run_prompt' | 'copy_text';
  payload: string;
  secondaryPayload?: string;
  album?: string;
  durationSec?: number;
}

export interface GenerateUIRequest {
  prompt: string;
  mode?: 'desktop' | 'assistant' | 'music';
  language?: 'ja' | 'en';
  context?: string;
}

export interface GenerateUIResponse {
  summary: string;
  spec: GenUISpec;
  model: string;
}

/**
 * Validates and auto-fixes an incoming json-render Spec using @json-render/core.
 */
export function normalizeGenUISpec(rawSpec: unknown): GenUISpec | null {
  if (!rawSpec || typeof rawSpec !== 'object') return null;
  const candidate = rawSpec as Spec;
  if (!isNonEmptySpec(candidate)) return null;
  const fixed = autoFixSpec(candidate);
  return isNonEmptySpec(fixed.spec) ? fixed.spec : null;
}

/**
 * Calls server-side /api/genui/generate to synthesize a declarative json-render spec.
 */
export async function requestGenerativeUI(
  req: GenerateUIRequest
): Promise<GenerateUIResponse> {
  const res = await backendFetch('/api/genui/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: req.prompt,
      mode: req.mode || 'desktop',
      language: req.language || 'ja',
      context: req.context || '',
    }),
    signal: AbortSignal.timeout(8000),
  });

  const data = (await res.json().catch(() => ({}))) as {
    summary?: string;
    spec?: GenUISpec;
    model?: string;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.error || `Generative UI request failed (HTTP ${res.status})`);
  }

  const normalized = normalizeGenUISpec(data.spec);
  if (!normalized) {
    throw new Error('The generated UI specification could not be validated.');
  }

  return {
    summary: String(data.summary || '').trim(),
    spec: normalized,
    model: data.model || 'gemini-4-hydrogen',
  };
}
