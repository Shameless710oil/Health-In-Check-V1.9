import React, { useState, useEffect, useMemo } from 'react';
import { AnalysisReport, Recall, ScoreBreakdownItem } from '../types';
import {
  ShieldAlert,
  ShieldCheck,
  RefreshCcw,
  ExternalLink,
  Leaf,
  FlaskConical,
  AlertOctagon,
  Pill,
  Siren,
  CheckCircle2,
  Sparkles,
  Share2,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  ArrowLeftRight,
  Calculator,
  Footprints,
  Repeat,
  Users,
  Flag
} from 'lucide-react';
import { KNOWLEDGE_BASE, SAMPLE_QUOTES } from '../constants';
import { shareOrDownloadReportCard } from '../services/shareCardService';

export interface ReportProps {
  report: AnalysisReport;
  onReset?: () => void;
  onHome?: () => void;
  onNewScan?: () => void;
  onShowSubscription?: () => void;
  onCompareClick?: () => void;
  screenedForLabel?: string;
}

const NOVA_META: Record<
  1 | 2 | 3 | 4,
  { label: string; badgeClass: string; dotClass: string }
> = {
  1: {
    label: 'NOVA 1 · Whole Food',
    badgeClass: 'bg-slate-950/90 text-emerald-300 border-emerald-400/60',
    dotClass: 'bg-emerald-400'
  },
  2: {
    label: 'NOVA 2 · Culinary',
    badgeClass: 'bg-slate-950/90 text-teal-300 border-teal-400/60',
    dotClass: 'bg-teal-400'
  },
  3: {
    label: 'NOVA 3 · Processed',
    badgeClass: 'bg-slate-950/90 text-amber-300 border-amber-400/60',
    dotClass: 'bg-amber-400'
  },
  4: {
    label: 'NOVA 4 · Ultra-Processed',
    badgeClass: 'bg-slate-950/90 text-red-300 border-red-400/60',
    dotClass: 'bg-red-400'
  }
};

const POSITIVE_KEYWORDS_BY_LABEL: Array<{ labelPattern: RegExp; keywords: string[] }> = [
  { labelPattern: /olive oil/i, keywords: ['olive oil', 'extra virgin olive'] },
  { labelPattern: /avocado oil/i, keywords: ['avocado oil'] },
  { labelPattern: /whole grain|fiber|oat/i, keywords: ['oat', 'oats', 'rolled oats', 'whole grain', 'quinoa', 'chia', 'flax'] },
  { labelPattern: /protein/i, keywords: ['whey', 'pea protein', 'egg', 'salmon', 'beef', 'chicken', 'Greek yogurt'] },
  { labelPattern: /polyphenol|antioxidant|phytonutrient/i, keywords: ['blueberry', 'strawberry', 'raspberry', 'cocoa', 'cacao', 'turmeric', 'ginger', 'green tea'] }
];

function normalizeToken(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[-_/()[\],.;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsTerm(haystack: string, term: string): boolean {
  const normTerm = normalizeToken(term);
  if (!normTerm || normTerm.length < 2) return false;
  const regex = new RegExp(`(?:^|\\s)${escapeRegExp(normTerm)}s?(?:$|\\s)`, 'i');
  return regex.test(haystack) || haystack.includes(normTerm);
}

type IngredientTagStatus = 'allergy' | 'hazard-high' | 'hazard-moderate' | 'positive' | 'neutral';

function classifyIngredient(ingredient: string, report: AnalysisReport): IngredientTagStatus {
  const normIng = normalizeToken(ingredient);
  if (!normIng) return 'neutral';

  // 1. Check declared allergy warnings first (highest safety priority)
  const allergyWarnings = Array.isArray(report.allergy_warnings) ? report.allergy_warnings : [];
  for (const warning of allergyWarnings) {
    const cleaned = normalizeToken(warning.replace(/^contains declared allergen:\s*/i, ''));
    if (!cleaned) continue;
    const singular = cleaned.endsWith('s') && cleaned.length > 4 ? cleaned.slice(0, -1) : cleaned;
    if (containsTerm(normIng, cleaned) || containsTerm(normIng, singular)) {
      return 'allergy';
    }
    if (cleaned === 'dairy' && /\b(milk|whey|casein|cheese|butter|cream|lactose)\b/i.test(normIng)) {
      return 'allergy';
    }
    if (cleaned === 'gluten' && /\b(wheat|barley|rye|gluten)\b/i.test(normIng)) {
      return 'allergy';
    }
    if (cleaned === 'tree nut' || cleaned === 'tree nuts') {
      if (/\b(almond|walnut|cashew|pecan|pistachio|hazelnut|macadamia|brazil nut)\b/i.test(normIng)) {
        return 'allergy';
      }
    }
  }

  // 2. Check flagged hazards (including knowledge-base aliases when available)
  const hazards = Array.isArray(report.hazards) ? report.hazards : [];
  for (const hazard of hazards) {
    const normHazard = normalizeToken(hazard.name);
    const kbEntry =
      KNOWLEDGE_BASE.hazardous_additives[normHazard] ||
      KNOWLEDGE_BASE.deceptive_ingredients[normHazard];
    const terms = [normHazard, ...(kbEntry?.aliases || [])];
    const matched = terms.some((term) => {
      const nt = normalizeToken(term);
      if (!nt) return false;
      if (nt === 'refined seed oils' && /\bbrominated vegetable oil\b/i.test(normIng)) return false;
      return containsTerm(normIng, nt) || (normIng.length >= 4 && nt.includes(normIng));
    });
    if (matched) {
      const level = (hazard.risk_level || '').toUpperCase();
      if (level.includes('CRITICAL') || level.includes('HIGH')) {
        return 'hazard-high';
      }
      return 'hazard-moderate';
    }
  }

  // 3. Check positive / clean whole-food attributes
  const positives = Array.isArray(report.positives) ? report.positives : [];
  for (const pos of positives) {
    const normPos = normalizeToken(pos.name);
    if (normPos && (containsTerm(normIng, normPos) || (normIng.length >= 3 && normPos.includes(normIng)))) {
      return 'positive';
    }
    for (const mapping of POSITIVE_KEYWORDS_BY_LABEL) {
      if (mapping.labelPattern.test(pos.name) && mapping.keywords.some((kw) => containsTerm(normIng, kw))) {
        return 'positive';
      }
    }
  }

  return 'neutral';
}

function buildScoreBreakdown(
  report: AnalysisReport,
  activeRecalls: Recall[]
): { startingScore: number; items: ScoreBreakdownItem[] } {
  if (Array.isArray(report.score_breakdown) && report.score_breakdown.length > 0) {
    const totalDelta = report.score_breakdown.reduce((acc, item) => acc + item.delta, 0);
    const inferredStart = Math.max(50, Math.min(100, Math.round(report.overall_score - totalDelta)));
    return {
      startingScore: inferredStart === 95 || inferredStart === 100 ? inferredStart : 100,
      items: report.score_breakdown
    };
  }

  const items: ScoreBreakdownItem[] = [];
  const hazards = Array.isArray(report.hazards) ? report.hazards : [];
  for (const hazard of hazards) {
    const level = (hazard.risk_level || '').toUpperCase();
    let delta = -6;
    if (level.includes('CRITICAL')) delta = -28;
    else if (level.includes('HIGH')) delta = -18;
    else if (level.includes('MODERATE') && !level.includes('LOW')) delta = -12;
    items.push({
      label: hazard.name,
      delta,
      reason: hazard.verdict || hazard.health_impact || `${hazard.risk_level} risk additive detected.`,
      category: 'hazard'
    });
  }

  if (activeRecalls.length > 0) {
    items.push({
      label: `Active FDA Recall${activeRecalls.length > 1 ? `s (${activeRecalls.length})` : ''}`,
      delta: -35,
      reason: activeRecalls[0]?.reason || 'Active food safety recall match detected.',
      category: 'recall'
    });
  }

  const allergies = Array.isArray(report.allergy_warnings) ? report.allergy_warnings : [];
  if (allergies.length > 0) {
    items.push({
      label: `Allergy Alert${allergies.length > 1 ? `s (${allergies.length})` : ''}`,
      delta: -25,
      reason: allergies.join(' · '),
      category: 'allergen'
    });
  }

  const interactions = Array.isArray(report.drug_interactions) ? report.drug_interactions : [];
  for (const interaction of interactions) {
    items.push({
      label: `${interaction.medication} + ${interaction.ingredient}`,
      delta: interaction.severity === 'High' ? -20 : -10,
      reason: interaction.effect,
      category: 'interaction'
    });
  }

  const positives = Array.isArray(report.positives) ? report.positives : [];
  for (const pos of positives) {
    items.push({
      label: pos.name,
      delta: 2,
      reason: pos.benefit || 'Whole-food nutritional benefit detected.',
      category: 'positive'
    });
  }

  return { startingScore: 95, items };
}

const Report: React.FC<ReportProps> = ({
  report,
  onReset,
  onHome,
  onNewScan,
  onCompareClick,
  screenedForLabel
}) => {
  const [randomQuote, setRandomQuote] = useState('');
  const [simulatedRecalls, setSimulatedRecalls] = useState<Recall[]>([]);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [copiedSwaps, setCopiedSwaps] = useState(false);
  const [showFlagForm, setShowFlagForm] = useState(false);
  const [flagNote, setFlagNote] = useState('');
  const [flagStatus, setFlagStatus] = useState<'idle' | 'submitting' | 'sent' | 'error'>('idle');

  const isLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  useEffect(() => {
    setRandomQuote(SAMPLE_QUOTES[Math.floor(Math.random() * SAMPLE_QUOTES.length)]);
    setSimulatedRecalls(report.recalls || []);
    setShowFlagForm(false);
    setFlagNote('');
    setFlagStatus('idle');
  }, [report]);

  const handleSubmitAiFlag = async () => {
    setFlagStatus('submitting');
    const summaryText = `[AI_INACCURACY] Product: ${report.product_name || 'Unknown'} | Score: ${report.overall_score}/100 | Note: ${flagNote.trim() || 'User flagged AI analysis as inaccurate'}`;
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'BUG', message: summaryText }),
      });
      if (!response.ok) {
        throw new Error('Failed to submit report');
      }
      setFlagStatus('sent');
      setShowFlagForm(false);
      setFlagNote('');
    } catch {
      setFlagStatus('error');
    }
  };

  const toggleSimulation = () => {
    if (simulatedRecalls.length > 0) {
      setSimulatedRecalls([]);
    } else {
      setSimulatedRecalls([
        {
          reason: 'Synthetic Pathogen Detected',
          date: '2026-01-12',
          description:
            'High-level risk simulation activated. Surfacing critical registry documentation for internal audit.',
          source: 'Global Health Matrix'
        }
      ]);
    }
  };

  const handleShareCard = async () => {
    try {
      const res = await shareOrDownloadReportCard(report);
      setShareStatus(
        res.method === 'web_share'
          ? 'Shared @food.chem.intel Story Card!'
          : 'Downloaded @food.chem.intel Story Card PNG!'
      );
      setTimeout(() => setShareStatus(null), 4000);
    } catch (_) {
      setShareStatus('Could not generate card.');
    }
  };

  const handleCopySwaps = async () => {
    const swaps = Array.isArray(report.substitutions) ? report.substitutions : [];
    if (swaps.length === 0) return;
    const text = swaps
      .map((s) => (s.brand_example ? `${s.name} (e.g., ${s.brand_example})` : s.name))
      .join('\n');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedSwaps(true);
      setTimeout(() => setCopiedSwaps(false), 2500);
    } catch (_) {
      setCopiedSwaps(true);
      setTimeout(() => setCopiedSwaps(false), 2500);
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'from-emerald-400 via-emerald-600 to-cyan-600 shadow-emerald-500/40';
    if (score >= 50) return 'from-yellow-400 via-orange-500 to-amber-600 shadow-yellow-500/40';
    return 'from-red-500 via-rose-600 to-purple-700 shadow-red-500/40';
  };

  const hasRecalls = simulatedRecalls && simulatedRecalls.length > 0;
  const ingredientsDetected = Array.isArray(report.ingredients_detected) ? report.ingredients_detected : [];
  const substitutions = Array.isArray(report.substitutions) ? report.substitutions : [];
  const blockers = Array.isArray(report.blockers) ? report.blockers : [];
  const novaInfo = report.nova_group ? NOVA_META[report.nova_group] : null;
  const scoreBreakdown = useMemo(
    () => buildScoreBreakdown(report, simulatedRecalls),
    [report, simulatedRecalls]
  );
  const handleExit = onHome || onReset || onNewScan || (() => {});
  const handleRestart = onReset || onNewScan || onHome || (() => {});

  return (
    <div className="w-full max-w-2xl mx-auto pb-32 animate-fade-in">
      <div className="mb-10 flex justify-between items-center px-2">
        <button
          type="button"
          onClick={handleExit}
          className="text-slate-300 hover:text-white text-[11px] font-black uppercase tracking-[0.4em] transition-all italic"
        >
          &larr; Exit Data
        </button>
        <div className="text-[11px] font-black text-emerald-400 uppercase tracking-[0.3em] italic flex items-center gap-2 bg-emerald-500/10 px-4 py-1.5 rounded-full border border-emerald-500/20">
          <Sparkles className="w-4 h-4" /> System Verified
        </div>
      </div>

      {/* SCORE HEADER */}
      <div
        className={`p-12 rounded-[3.5rem] bg-gradient-to-br ${getScoreColor(report.overall_score)} mb-6 text-center relative overflow-hidden shadow-[0_40px_80px_rgba(0,0,0,0.5)] border border-white/20 animate-float`}
      >
        <div className="relative z-10">
          <h2 className="text-[12px] font-black uppercase tracking-[0.6em] text-slate-950/60 mb-3">
            Metabolic Integrity Index
          </h2>
          {screenedForLabel && (
            <div className="mb-3 flex justify-center">
              <span
                data-testid="report-screened-for-badge"
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-sky-300/60 bg-slate-950/90 text-sky-200 text-xs font-extrabold tracking-wide shadow-lg"
              >
                <Users aria-hidden="true" className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span>Screened for {screenedForLabel}</span>
              </span>
            </div>
          )}
          {novaInfo && (
            <div className="mb-4 flex justify-center">
              <span
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-extrabold tracking-wide shadow-lg ${novaInfo.badgeClass}`}
              >
                <span aria-hidden="true" className={`w-2 h-2 rounded-full ${novaInfo.dotClass}`} />
                <span>{novaInfo.label}</span>
              </span>
            </div>
          )}
          <div className="text-9xl font-black text-slate-950 tracking-tighter mb-6 italic leading-none drop-shadow-2xl">
            {report.overall_score}
          </div>
          <p className="text-base font-black text-slate-950 leading-tight max-w-[320px] mx-auto uppercase tracking-tighter italic border-t border-slate-950/15 pt-4">
            {report.summary}
          </p>
        </div>
        <div className="absolute -right-16 -top-16 opacity-10 rotate-12 scale-150">
          <FlaskConical className="w-64 h-64 text-slate-950" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-tr from-white/20 via-transparent to-transparent opacity-40"></div>
      </div>

      {/* INGREDIENTS READ FROM LABEL */}
      <div className="mb-6 bg-slate-900/95 border border-emerald-500/30 rounded-[2.5rem] p-7 shadow-2xl">
        <h3 className="text-xs font-black text-emerald-300 uppercase tracking-[0.25em] flex items-center gap-2 mb-3">
          <FlaskConical className="w-4 h-4 text-emerald-400" />
          <span>Ingredients Read From Label ({ingredientsDetected.length})</span>
        </h3>
        {ingredientsDetected.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-semibold text-slate-300 mb-4 pb-3 border-b border-white/10">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="w-2 h-2 rounded-full bg-red-400" />
              <span>Flagged</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>Clean / Whole</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="w-2 h-2 rounded-full bg-slate-400" />
              <span>Neutral</span>
            </span>
          </div>
        )}
        {ingredientsDetected.length === 0 ? (
          <p className="text-xs text-slate-300 font-semibold italic">
            No ingredients recorded for this scan.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {ingredientsDetected.map((ingredient, idx) => {
              const status = classifyIngredient(ingredient, report);
              let pillClasses =
                'bg-slate-950 text-slate-100 border border-white/20';
              if (status === 'allergy') {
                pillClasses =
                  'bg-rose-950/90 text-rose-100 border-2 border-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.35)]';
              } else if (status === 'hazard-high') {
                pillClasses =
                  'bg-red-950/80 text-red-200 border border-red-500/60';
              } else if (status === 'hazard-moderate') {
                pillClasses =
                  'bg-amber-950/80 text-amber-200 border border-amber-500/60';
              } else if (status === 'positive') {
                pillClasses =
                  'bg-emerald-950/80 text-emerald-200 border border-emerald-500/50';
              }

              return (
                <span
                  key={`${ingredient}-${idx}`}
                  data-ingredient-status={status}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold tracking-wide shadow-sm ${pillClasses}`}
                >
                  {status === 'allergy' && (
                    <span
                      aria-label="Allergy warning"
                      className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none"
                    >
                      !
                    </span>
                  )}
                  {(status === 'hazard-high' || status === 'hazard-moderate') && (
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full ${
                        status === 'hazard-high' ? 'bg-red-400' : 'bg-amber-400'
                      }`}
                    />
                  )}
                  <span>{ingredient}</span>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* HOW THIS SCORE WAS CALCULATED (EXPANDABLE) */}
      {scoreBreakdown.items.length > 0 && (
        <div className="mb-6 bg-slate-900/90 border border-white/10 rounded-[2rem] overflow-hidden shadow-xl">
          <button
            type="button"
            aria-expanded={showBreakdown}
            onClick={() => setShowBreakdown((prev) => !prev)}
            className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-white/5 transition-colors"
          >
            <span className="flex items-center gap-3">
              <Calculator className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs font-black uppercase tracking-[0.2em] text-slate-200">
                How This Score Was Calculated
              </span>
            </span>
            <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-300">
              <span>{scoreBreakdown.items.length} factor{scoreBreakdown.items.length === 1 ? '' : 's'}</span>
              {showBreakdown ? (
                <ChevronUp className="w-4 h-4 text-emerald-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </span>
          </button>

          {showBreakdown && (
            <div className="px-6 pb-6 pt-2 border-t border-white/10 space-y-3">
              <div className="flex items-center justify-between py-2 px-3 rounded-xl bg-slate-950/70 border border-white/5 text-xs">
                <span className="font-bold text-slate-300">Starting Score</span>
                <span className="font-black text-white">{scoreBreakdown.startingScore}</span>
              </div>

              {scoreBreakdown.items.map((item, idx) => {
                const isPositive = item.delta > 0;
                const formattedDelta = isPositive ? `+${item.delta}` : `${item.delta}`;
                return (
                  <div
                    key={`${item.label}-${idx}`}
                    className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-950/60 border border-white/5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">{item.label}</div>
                      <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{item.reason}</p>
                    </div>
                    <span
                      className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-black border ${
                        isPositive
                          ? 'bg-emerald-950 text-emerald-300 border-emerald-500/40'
                          : 'bg-red-950 text-red-300 border-red-500/40'
                      }`}
                    >
                      {formattedDelta}
                    </span>
                  </div>
                );
              })}

              <div className="flex items-center justify-between pt-2 px-3 text-xs border-t border-white/10">
                <span className="font-black uppercase tracking-wider text-slate-300">Final Score</span>
                <span className="font-black text-emerald-400 text-sm">{report.overall_score} / 100</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIRAL @FOOD.CHEM.INTEL STORY CARD & COMPARE CTAS */}
      <div className="mb-10">
        <div className={`grid grid-cols-1 ${onCompareClick ? 'sm:grid-cols-2' : ''} gap-3`}>
          <button
            type="button"
            onClick={handleShareCard}
            className="w-full py-5 px-6 rounded-[2rem] bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-black uppercase tracking-[0.2em] text-xs shadow-[0_20px_40px_rgba(16,185,129,0.3)] flex items-center justify-center gap-3 transition-all active:scale-[0.98]"
          >
            <Share2 className="w-5 h-5 shrink-0" />
            <span>Share @food.chem.intel Story Card</span>
          </button>

          {onCompareClick && (
            <button
              type="button"
              onClick={onCompareClick}
              className="w-full py-5 px-6 rounded-[2rem] bg-emerald-700 hover:bg-emerald-600 text-white font-black uppercase tracking-[0.2em] text-xs border border-emerald-400/30 shadow-[0_20px_40px_rgba(4,120,87,0.3)] flex items-center justify-center gap-3 transition-all active:scale-[0.98]"
            >
              <ArrowLeftRight className="w-5 h-5 shrink-0" />
              <span>Compare With Another Scan</span>
            </button>
          )}
        </div>
        {shareStatus && (
          <div className="mt-3 text-center text-xs font-bold text-emerald-400 uppercase tracking-widest">
            {shareStatus}
          </div>
        )}
      </div>

      {/* SAFETY VERIFICATION CARD */}
      <div className="mb-10 glass rounded-[2.5rem] p-8 border-white/10 shadow-2xl relative overflow-hidden">
        <div className="absolute -top-10 -right-10 w-40 h-40 bg-emerald-500/5 blur-3xl"></div>
        <div className="flex justify-between items-center mb-8 relative z-10">
          <h3 className="text-[12px] font-black text-slate-300 uppercase tracking-[0.3em] flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-400" /> Neural Security Audit
          </h3>
          {isLocalhost && (
            <button
              type="button"
              onClick={toggleSimulation}
              className="text-[10px] font-black text-slate-400 hover:text-emerald-400 uppercase tracking-[0.2em] transition-colors"
            >
              Simulate Hazard
            </button>
          )}
        </div>

        <div className="space-y-5 relative z-10">
          <div
            className={`flex items-center justify-between p-6 rounded-3xl border transition-all duration-500 ${
              hasRecalls
                ? 'bg-red-500/10 border-red-500/40 shadow-[0_0_30px_rgba(239,68,68,0.2)]'
                : 'bg-white/5 border-white/5 hover:bg-white/10'
            }`}
          >
            <div className="flex items-center gap-5">
              <div
                className={`p-3 rounded-2xl shadow-2xl ${
                  hasRecalls
                    ? 'bg-gradient-to-br from-red-500 to-rose-600 text-white shadow-red-500/40'
                    : 'bg-emerald-500/20 text-emerald-400'
                }`}
              >
                {hasRecalls ? <Siren className="w-6 h-6 animate-pulse" /> : <CheckCircle2 className="w-6 h-6" />}
              </div>
              <div>
                <div className={`text-base font-black italic ${hasRecalls ? 'text-red-400' : 'text-white'}`}>
                  Recall Registry Scan
                </div>
                <div className="text-[11px] text-slate-300 font-black uppercase tracking-[0.2em] mt-1">
                  {hasRecalls ? 'ALERT: Active Breach Found' : 'Status: Biosphere Secure'}
                </div>
              </div>
            </div>
            {hasRecalls && (
              <span className="text-[10px] bg-red-600 text-white px-3 py-1.5 rounded-full font-black uppercase tracking-tighter animate-pulse shadow-lg">
                CRITICAL
              </span>
            )}
          </div>

          <div className="flex items-center justify-between p-6 rounded-3xl bg-white/5 border border-white/5 transition-all hover:bg-white/10">
            <div className="flex items-center gap-5">
              <div
                className={`p-3 rounded-2xl shadow-2xl ${
                  report.hazards.length > 0
                    ? 'bg-gradient-to-br from-yellow-400 to-orange-600 text-slate-950 shadow-yellow-500/40'
                    : 'bg-emerald-500/20 text-emerald-400'
                }`}
              >
                {report.hazards.length > 0 ? <ShieldAlert className="w-6 h-6" /> : <ShieldCheck className="w-6 h-6" />}
              </div>
              <div>
                <div className="text-base font-black text-white italic">Toxicology Screening</div>
                <div className="text-[11px] text-slate-300 font-black uppercase tracking-[0.2em] mt-1">
                  {report.hazards.length > 0
                    ? `${report.hazards.length} High-Risk Components`
                    : 'Zero Hazard Identified'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* RECALL ALERT DETAILS */}
      {hasRecalls && (
        <div className="mb-10 bg-gradient-to-br from-red-600/10 to-transparent border border-red-500/30 rounded-[3rem] p-8 shadow-2xl animate-in slide-in-from-bottom-5 duration-500">
          <h3 className="flex items-center gap-3 text-red-400 font-black mb-8 uppercase text-[12px] tracking-[0.4em] italic">
            <AlertOctagon className="w-6 h-6" />
            Critical Alerts
          </h3>
          <div className="space-y-5">
            {simulatedRecalls.map((recall, i) => (
              <div
                key={i}
                className="glass-bright p-6 rounded-3xl border-white/10 shadow-2xl relative group overflow-hidden"
              >
                <div className="absolute inset-0 bg-red-500/5 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                <div className="flex justify-between items-start mb-4 relative z-10">
                  <div className="font-black text-red-400 text-lg italic leading-tight">{recall.reason}</div>
                  <span className="text-[10px] bg-red-950 text-red-300 px-3 py-1.5 rounded-full font-black uppercase tracking-widest border border-red-500/30 shadow-lg">
                    {recall.date}
                  </span>
                </div>
                <p className="text-sm text-slate-300 mb-6 leading-relaxed font-medium relative z-10">
                  {recall.description}
                </p>
                <div className="text-[10px] text-slate-400 uppercase font-black tracking-[0.3em] flex items-center gap-3 relative z-10">
                  <div className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]"></div>{' '}
                  AUTHORITY: {recall.source}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ALLERGY WARNING */}
      {report.allergy_warnings && report.allergy_warnings.length > 0 && (
        <div className="mb-10 bg-gradient-to-r from-red-600 via-rose-600 to-purple-700 rounded-[3rem] p-8 shadow-[0_25px_50px_rgba(239,68,68,0.4)] border border-white/20">
          <h3 className="flex items-center gap-3 text-white font-black mb-5 uppercase text-[12px] tracking-[0.5em] opacity-80 italic">
            <AlertOctagon className="w-6 h-6" />
            Fatal Exclusion
          </h3>
          <div className="space-y-4">
            {report.allergy_warnings.map((warning, i) => (
              <div
                key={i}
                className="text-slate-950 font-black text-4xl tracking-tighter italic leading-none drop-shadow-lg"
              >
                {warning}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* DRUG INTERACTIONS */}
      {report.drug_interactions && report.drug_interactions.length > 0 && (
        <div className="mb-10 glass rounded-[3rem] p-8 border-white/10 shadow-[0_30px_60px_rgba(0,0,0,0.5)] relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500"></div>
          <h3 className="flex items-center gap-3 text-indigo-300 font-black mb-8 uppercase text-[12px] tracking-[0.4em] italic">
            <Pill className="w-6 h-6" />
            Biological Interference
          </h3>
          <div className="space-y-5">
            {report.drug_interactions.map((interaction, i) => (
              <div
                key={i}
                className="bg-white/5 p-6 rounded-3xl border border-white/10 hover:bg-white/10 transition-colors"
              >
                <div className="flex justify-between items-start mb-4">
                  <div className="font-black text-white text-lg italic leading-tight">
                    {interaction.medication} <span className="text-indigo-400 mx-1">+</span> {interaction.ingredient}
                  </div>
                  <span
                    className={`text-[10px] px-3 py-1.5 rounded-full font-black uppercase tracking-widest shadow-lg ${
                      interaction.severity === 'High' ? 'bg-red-600 text-white' : 'bg-indigo-600 text-white'
                    }`}
                  >
                    {interaction.severity} RISK
                  </span>
                </div>
                <p className="text-sm text-slate-300 mb-5 leading-relaxed font-medium">{interaction.effect}</p>
                <div className="text-[11px] text-indigo-300 font-black uppercase tracking-[0.2em] bg-indigo-500/10 px-4 py-3 rounded-2xl border border-indigo-500/20 italic">
                  PROTOCOL: {interaction.advice}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-300 leading-relaxed">
            For educational awareness only — not medical or pharmacy advice. Always confirm food–medication interactions with your doctor or pharmacist.
          </p>
        </div>
      )}

      {/* HAZARDS */}
      {report.hazards.length > 0 && (
        <div className="mb-10 px-2">
          <h3 className="flex items-center gap-3 text-slate-300 font-black mb-8 uppercase text-[12px] tracking-[0.5em] italic">
            <ShieldAlert className="w-6 h-6 text-red-500" />
            Pathological Agents
          </h3>
          <div className="space-y-6">
            {report.hazards.map((hazard, idx) => (
              <div
                key={idx}
                className="glass border-white/10 rounded-[2.5rem] p-8 shadow-2xl relative overflow-hidden group"
              >
                <div className="absolute -right-10 -top-10 w-40 h-40 bg-red-500/10 blur-3xl group-hover:bg-red-500/20 transition-all"></div>
                <div className="flex justify-between items-start mb-4 relative z-10">
                  <h4 className="text-red-400 font-black text-2xl italic leading-none tracking-tighter">
                    {hazard.name}
                  </h4>
                  <span className="text-[10px] font-black bg-red-500/20 text-red-300 px-3 py-1.5 rounded-full border border-red-500/30 uppercase tracking-[0.2em]">
                    {hazard.risk_level}
                  </span>
                </div>
                {hazard.regulatory_status && (
                  <div className="mb-4 inline-block bg-slate-900/80 border border-white/10 text-amber-300 text-[11px] font-bold px-3 py-1 rounded-xl relative z-10">
                    {hazard.regulatory_status}
                  </div>
                )}
                <p className="text-slate-300 text-base mb-6 leading-relaxed font-medium relative z-10">
                  {hazard.health_impact}
                </p>
                <div className="bg-red-500/10 p-5 rounded-2xl text-[12px] text-red-200 font-black italic border-l-4 border-red-500/50 relative z-10 uppercase tracking-tight">
                  "{hazard.verdict}"
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 mt-8 pt-6 border-t border-white/10 relative z-10">
                  <div className="min-w-0">
                    <span className="block text-[11px] text-slate-300 font-black uppercase tracking-[0.25em]">
                      {hazard.function || 'Food Additive'}
                    </span>
                    <span className="block text-[10px] text-slate-400 font-semibold mt-0.5 truncate">
                      Source: {hazard.citation_source || 'NIH PubMed Toxicology Literature'}
                    </span>
                  </div>
                  <a
                    href={
                      hazard.citation_url ||
                      `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(`${hazard.name} food additive health`)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-[11px] text-emerald-400 font-black uppercase tracking-[0.3em] hover:text-emerald-300 transition-colors shrink-0"
                  >
                    RESEARCH <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* NUTRIENT BLOCKERS */}
      {blockers.length > 0 && (
        <div className="mb-10 px-2">
          <h3 className="flex items-center gap-3 text-slate-300 font-black mb-6 uppercase text-[12px] tracking-[0.4em] italic">
            <FlaskConical className="w-5 h-5 text-amber-400" />
            Nutrient Blockers
          </h3>
          <div className="space-y-4">
            {blockers.map((blocker, idx) => (
              <div
                key={idx}
                className="bg-slate-900/90 border border-amber-500/30 rounded-[2rem] p-6 shadow-xl space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-amber-300 font-black text-base tracking-tight">
                    {Array.isArray(blocker.pair) ? blocker.pair.join(' + ') : 'Nutrient Pair'}
                  </h4>
                  {blocker.type && (
                    <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-200 border border-amber-500/30">
                      {blocker.type}
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">{blocker.mechanism}</p>
                <div className="bg-slate-950/70 border border-white/10 rounded-xl p-3 text-xs text-slate-200 font-semibold">
                  <span className="text-amber-300 font-black uppercase tracking-wider mr-2">Advice:</span>
                  {blocker.advice}
                </div>
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <span className="text-[11px] text-slate-400 font-semibold truncate">
                    Source: {blocker.citation_source || 'Peer-Reviewed Nutrition Research'}
                  </span>
                  <a
                    href={
                      blocker.citation_url ||
                      `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(
                        `${(blocker.pair || []).join(' ')} absorption`
                      )}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400 font-black uppercase tracking-[0.2em] hover:text-emerald-300 transition-colors shrink-0"
                  >
                    RESEARCH <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CLEAN-LABEL SWAPS */}
      {substitutions.length > 0 && (
        <div className="mb-10 bg-slate-900/95 border border-emerald-500/30 rounded-[2.5rem] p-7 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <h3 className="flex items-center gap-2.5 text-emerald-300 font-black uppercase text-xs tracking-[0.25em]">
              <Repeat className="w-4 h-4 text-emerald-400" />
              <span>Clean-Label Swaps</span>
            </h3>
            <button
              type="button"
              onClick={handleCopySwaps}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold transition-colors shadow-sm"
            >
              {copiedSwaps ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Swap List</span>
                </>
              )}
            </button>
          </div>
          <div className="space-y-3">
            {substitutions.map((swap, idx) => (
              <div
                key={`${swap.name}-${idx}`}
                className="p-4 rounded-2xl bg-slate-950/75 border border-white/10 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-white">{swap.name}</div>
                  {swap.brand_example && (
                    <span className="text-[11px] font-bold text-emerald-300 bg-emerald-950 border border-emerald-500/40 px-2.5 py-0.5 rounded-full">
                      Try: {swap.brand_example}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{swap.reason}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* POSITIVES */}
      <div className="mb-10 px-2">
        <h3 className="flex items-center gap-3 text-slate-300 font-black mb-8 uppercase text-[12px] tracking-[0.5em] italic">
          <Leaf className="w-6 h-6 text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.4)]" />
          System Optimization
        </h3>
        {report.positives.length === 0 ? (
          <div className="text-slate-400 text-[11px] font-black uppercase tracking-[0.4em] italic p-12 glass rounded-[3rem] text-center border-white/5 bg-white/[0.01]">
            Zero biochemical assets detected.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5">
            {report.positives.map((pos, idx) => (
              <div
                key={idx}
                className="glass-bright border-white/10 rounded-3xl p-6 shadow-xl group hover:scale-[1.02] transition-all bg-gradient-to-br from-white/[0.05] to-transparent"
              >
                <div className="flex justify-between items-center mb-3">
                  <h4 className="text-emerald-400 font-black text-xl italic tracking-tighter">{pos.name}</h4>
                  {pos.usda_category && (
                    <span className="text-[10px] font-black text-emerald-950 bg-emerald-400 px-3 py-1 rounded-full uppercase tracking-widest shadow-lg">
                      {pos.usda_category}
                    </span>
                  )}
                </div>
                <p className="text-base text-slate-300 leading-relaxed font-medium">{pos.benefit}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* POST-MEAL METABOLIC TIP */}
      {report.exercise_tip && report.exercise_tip.trim().length > 0 && (
        <div className="mb-10 bg-gradient-to-r from-emerald-950/90 to-teal-950/90 border border-emerald-500/30 rounded-3xl p-5 flex items-start gap-4 shadow-lg">
          <div className="p-2.5 rounded-2xl bg-emerald-500/20 text-emerald-300 shrink-0">
            <Footprints className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300 mb-1">
              Post-Meal Metabolic Tip
            </h3>
            <p className="text-sm text-slate-200 leading-relaxed">{report.exercise_tip}</p>
          </div>
        </div>
      )}

      {/* AI-ASSISTED CONTENT NOTICE & INACCURACY REPORT (Google Play AI Policy) */}
      <div className="mb-8 rounded-3xl bg-slate-900/90 border border-slate-700/80 p-5 space-y-3 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
              AI-Assisted Educational Analysis
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Generated with Google Gemini AI and public reference databases. Not a medical device — always verify the physical ingredient label.
            </p>
          </div>
          {flagStatus === 'sent' ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-950 border border-emerald-500/40 text-emerald-200 text-xs font-bold shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              Report Submitted
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                setShowFlagForm((prev) => !prev);
                if (flagStatus === 'error') setFlagStatus('idle');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-bold transition-colors shrink-0"
            >
              <Flag className="w-3.5 h-3.5 text-amber-400" />
              <span>Report Inaccurate Result</span>
            </button>
          )}
        </div>

        {showFlagForm && (
          <div className="pt-2 border-t border-slate-800 space-y-2.5">
            <label htmlFor="ai-flag-note" className="block text-xs font-semibold text-slate-200">
              What looked inaccurate or inappropriate? (optional)
            </label>
            <textarea
              id="ai-flag-note"
              rows={2}
              maxLength={400}
              value={flagNote}
              onChange={(e) => setFlagNote(e.target.value)}
              placeholder="e.g., Missed an allergen on the label, wrong ingredient, or unclear summary..."
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            {flagStatus === 'error' && (
              <p role="alert" className="text-xs text-rose-300 font-semibold">
                Unable to send report right now. Please try again shortly.
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowFlagForm(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={flagStatus === 'submitting'}
                onClick={handleSubmitAiFlag}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold transition-colors"
              >
                {flagStatus === 'submitting' ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={handleRestart}
        className="w-full py-7 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 hover:from-slate-800 hover:to-slate-700 text-white font-black rounded-[2.5rem] border border-white/10 shadow-[0_20px_40px_rgba(0,0,0,0.6)] flex items-center justify-center gap-4 transition-all active:scale-[0.98] group"
      >
        <RefreshCcw className="w-6 h-6 text-emerald-400 group-hover:rotate-180 transition-transform duration-700" />
        <span className="uppercase tracking-[0.4em] text-sm italic">New Diagnostic Cycle</span>
      </button>

      <div className="mt-16 text-center text-[10px] text-slate-400 max-w-sm mx-auto space-y-4 font-black uppercase tracking-[0.3em] leading-loose opacity-75">
        <p>AI-assisted educational analysis — not a medical device. Always verify against physical product labeling.</p>
        <p>&copy; 2026 Chad Willingham // Health-In-Check</p>
      </div>
    </div>
  );
};

export default Report;

