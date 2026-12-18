import { useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { LanguageCode, VisualDiagramSpec } from '../types/learning';

interface VisualDiagramCardProps {
  diagram: VisualDiagramSpec;
  language: LanguageCode;
}

export function VisualDiagramCard({ diagram, language }: VisualDiagramCardProps) {
  const [activeNode, setActiveNode] = useState(0);
  const nodes = diagram.nodes.length > 0 ? diagram.nodes : [];

  if (nodes.length === 0) return null;

  const current = nodes[Math.min(activeNode, nodes.length - 1)];

  return (
    <section
      aria-label={diagram.title}
      className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {language === 'hi' ? 'दृश्य अवधारणा मानचित्र' : 'Interactive Visual Map'}
            {' · '}
            <span className="tabular-nums">
              {activeNode + 1}/{nodes.length}
            </span>
          </p>
          <h3 className="text-base font-semibold text-slate-900 mt-0.5">{diagram.title}</h3>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveNode((prev) => Math.max(0, prev - 1))}
            disabled={activeNode === 0}
            aria-label={language === 'hi' ? 'पिछला चरण' : 'Previous stage'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveNode((prev) => Math.min(nodes.length - 1, prev + 1))}
            disabled={activeNode === nodes.length - 1}
            aria-label={language === 'hi' ? 'अगला चरण' : 'Next stage'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Interactive Stage Flow */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
        {nodes.map((node, index) => {
          const isSelected = index === activeNode;
          return (
            <button
              key={`${node.label}-${index}`}
              type="button"
              onClick={() => setActiveNode(index)}
              className={`text-left p-3.5 rounded-xl border transition-all min-h-[76px] flex flex-col justify-between ${
                isSelected
                  ? 'bg-blue-50/70 border-blue-600 text-slate-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="tabular-nums font-medium">
                  {language === 'hi' ? `भाग ${index + 1}` : `Stage ${index + 1}`}
                </span>
                {index < nodes.length - 1 && (
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                )}
              </div>
              <p className="text-sm font-semibold text-slate-900 mt-1.5 leading-snug">
                {node.label}
              </p>
            </button>
          );
        })}
      </div>

      {/* Active Stage Detail */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
        <p className="text-sm font-medium text-slate-900">{current.label}</p>
        <p className="text-sm text-slate-600 mt-1 leading-relaxed">{current.sublabel}</p>
      </div>

      {diagram.caption && (
        <p className="text-xs text-slate-500 leading-relaxed">{diagram.caption}</p>
      )}
    </section>
  );
}
