import React, { useEffect, useMemo, useState } from 'react';
import { HistoryEntry, Hazard } from '../types';
import {
  X,
  ArrowLeftRight,
  Trophy,
  Scale,
  ShieldAlert,
  AlertOctagon,
  Pill,
  CheckCircle2
} from 'lucide-react';

export interface ProductCompareModalProps {
  isOpen: boolean;
  history: HistoryEntry[];
  initialLeftId?: string;
  onClose: () => void;
}

const NOVA_LABELS: Record<1 | 2 | 3 | 4, { text: string; badgeClass: string }> = {
  1: { text: 'NOVA 1 · Whole Food', badgeClass: 'bg-emerald-950 text-emerald-300 border-emerald-500/40' },
  2: { text: 'NOVA 2 · Culinary', badgeClass: 'bg-teal-950 text-teal-300 border-teal-500/40' },
  3: { text: 'NOVA 3 · Processed', badgeClass: 'bg-amber-950 text-amber-300 border-amber-500/40' },
  4: { text: 'NOVA 4 · Ultra-Processed', badgeClass: 'bg-red-950 text-red-300 border-red-500/40' }
};

function getProductLabel(entry: HistoryEntry, fallbackIndex: number): string {
  const raw = entry.report.product_name?.trim();
  return raw || `Scanned Product #${fallbackIndex + 1}`;
}

function formatScanDate(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return '';
  }
}

function getScoreBarClass(score: number): string {
  if (score >= 80) return 'bg-emerald-500';
  if (score >= 50) return 'bg-amber-500';
  return 'bg-red-500';
}

function getScoreTextClass(score: number): string {
  if (score >= 80) return 'text-emerald-400';
  if (score >= 50) return 'text-amber-300';
  return 'text-red-400';
}

function getUniqueHazards(primary: Hazard[], other: Hazard[]): Hazard[] {
  const otherNames = new Set(
    (other || []).map((h) => h.name.trim().toLowerCase())
  );
  return (primary || []).filter(
    (h) => !otherNames.has(h.name.trim().toLowerCase())
  );
}

function resolveDefaultIds(
  history: HistoryEntry[],
  initialLeftId?: string
): { left: string; right: string } {
  if (!Array.isArray(history) || history.length === 0) {
    return { left: '', right: '' };
  }
  const hasInitial = Boolean(
    initialLeftId && history.some((entry) => entry.id === initialLeftId)
  );
  const left = hasInitial ? (initialLeftId as string) : history[0].id;
  const second = history.find((entry) => entry.id !== left) || history[0];
  return { left, right: second.id };
}

const ProductCompareModal: React.FC<ProductCompareModalProps> = ({
  isOpen,
  history,
  initialLeftId,
  onClose
}) => {
  const safeHistory = Array.isArray(history) ? history : [];
  const defaults = useMemo(
    () => resolveDefaultIds(safeHistory, initialLeftId),
    [safeHistory, initialLeftId]
  );

  const [leftId, setLeftId] = useState<string>(defaults.left);
  const [rightId, setRightId] = useState<string>(defaults.right);

  useEffect(() => {
    if (isOpen) {
      setLeftId(defaults.left);
      setRightId(defaults.right);
    }
  }, [isOpen, defaults.left, defaults.right]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const leftEntry = safeHistory.find((h) => h.id === leftId) || safeHistory[0];
  const rightEntry =
    safeHistory.find((h) => h.id === rightId) || safeHistory[1] || safeHistory[0];

  const leftIndex = leftEntry ? safeHistory.findIndex((h) => h.id === leftEntry.id) : 0;
  const rightIndex = rightEntry ? safeHistory.findIndex((h) => h.id === rightEntry.id) : 1;

  const canCompare = safeHistory.length >= 2 && leftEntry && rightEntry;

  let winnerSide: 'left' | 'right' | 'tie' = 'tie';
  let verdictText = '';
  let leftUniqueHazards: Hazard[] = [];
  let rightUniqueHazards: Hazard[] = [];

  if (canCompare) {
    const leftName = getProductLabel(leftEntry, leftIndex);
    const rightName = getProductLabel(rightEntry, rightIndex);
    const leftScore = leftEntry.report.overall_score;
    const rightScore = rightEntry.report.overall_score;
    const leftHazards = leftEntry.report.hazards || [];
    const rightHazards = rightEntry.report.hazards || [];

    leftUniqueHazards = getUniqueHazards(leftHazards, rightHazards);
    rightUniqueHazards = getUniqueHazards(rightHazards, leftHazards);

    if (leftScore > rightScore) {
      winnerSide = 'left';
      const scoreDiff = leftScore - rightScore;
      const fewerHazards = rightHazards.length - leftHazards.length;
      if (fewerHazards > 0) {
        verdictText = `${leftName} scores ${scoreDiff} point${scoreDiff === 1 ? '' : 's'} higher with ${fewerHazards} fewer flagged additive${fewerHazards === 1 ? '' : 's'}.`;
      } else if (fewerHazards === 0) {
        verdictText = `${leftName} scores ${scoreDiff} point${scoreDiff === 1 ? '' : 's'} higher with the same number of flagged additives (${leftHazards.length}).`;
      } else {
        verdictText = `${leftName} scores ${scoreDiff} point${scoreDiff === 1 ? '' : 's'} higher overall (${leftHazards.length} vs ${rightHazards.length} flagged additives).`;
      }
    } else if (rightScore > leftScore) {
      winnerSide = 'right';
      const scoreDiff = rightScore - leftScore;
      const fewerHazards = leftHazards.length - rightHazards.length;
      if (fewerHazards > 0) {
        verdictText = `${rightName} scores ${scoreDiff} point${scoreDiff === 1 ? '' : 's'} higher with ${fewerHazards} fewer flagged additive${fewerHazards === 1 ? '' : 's'}.`;
      } else if (fewerHazards === 0) {
        verdictText = `${rightName} scores ${scoreDiff} point${scoreDiff === 1 ? '' : 's'} higher with the same number of flagged additives (${rightHazards.length}).`;
      } else {
        verdictText = `${rightName} scores ${scoreDiff} point${scoreDiff === 1 ? '' : 's'} higher overall (${rightHazards.length} vs ${leftHazards.length} flagged additives).`;
      }
    } else {
      winnerSide = 'tie';
      verdictText = `${leftName} and ${rightName} tie at ${leftScore}/100 (${leftHazards.length} vs ${rightHazards.length} flagged additives).`;
    }
  }

  const renderProductCard = (
    entry: HistoryEntry,
    index: number,
    sideLabel: string,
    isWinner: boolean,
    isTie: boolean,
    uniqueHazards: Hazard[]
  ) => {
    const { report } = entry;
    const score = Math.max(0, Math.min(100, Math.round(report.overall_score)));
    const hazardsCount = Array.isArray(report.hazards) ? report.hazards.length : 0;
    const allergyCount = Array.isArray(report.allergy_warnings) ? report.allergy_warnings.length : 0;
    const drugCount = Array.isArray(report.drug_interactions) ? report.drug_interactions.length : 0;
    const totalAlerts = allergyCount + drugCount;
    const novaMeta = report.nova_group ? NOVA_LABELS[report.nova_group] : null;
    const name = getProductLabel(entry, index);

    return (
      <div
        data-testid={`compare-card-${sideLabel.toLowerCase().replace(/\s+/g, '-')}`}
        className={`rounded-2xl p-5 border transition-all flex flex-col gap-4 ${
          isWinner
            ? 'bg-emerald-950/35 border-emerald-500/60 shadow-[0_0_24px_rgba(16,185,129,0.18)]'
            : 'bg-slate-900/90 border-slate-700/80'
        }`}
      >
        {/* Top Row: Side Label & Winner / Tie Badge */}
        <div className="flex items-center justify-between gap-2 min-h-[28px]">
          <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
            {sideLabel}
          </span>
          {isWinner && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-700 text-white text-[11px] font-extrabold uppercase tracking-wider shadow">
              <Trophy className="w-3.5 h-3.5" />
              <span>Cleaner Pick</span>
            </span>
          )}
          {isTie && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-700 text-slate-100 text-[11px] font-extrabold uppercase tracking-wider">
              <Scale className="w-3.5 h-3.5" />
              <span>Tie</span>
            </span>
          )}
        </div>

        {/* Product Name & Date */}
        <div>
          <h3 className="text-base font-extrabold text-white leading-snug">{name}</h3>
          <p className="text-xs text-slate-400 mt-0.5">Scanned {formatScanDate(entry.date)}</p>
        </div>

        {/* Score + Visual Bar */}
        <div className="bg-slate-950/75 border border-white/10 rounded-xl p-3.5">
          <div className="flex items-baseline justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Health Score
            </span>
            <span className={`text-2xl font-black ${getScoreTextClass(score)}`}>
              {score}
              <span className="text-xs font-semibold text-slate-400">/100</span>
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={score}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${name} health score`}
            className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden"
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${getScoreBarClass(score)}`}
              style={{ width: `${score}%` }}
            />
          </div>
        </div>

        {/* NOVA Processing Level */}
        {novaMeta && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 font-semibold">Processing Level</span>
            <span className={`px-2.5 py-1 rounded-full border font-bold ${novaMeta.badgeClass}`}>
              {novaMeta.text}
            </span>
          </div>
        )}

        {/* Alerts Count (Allergy & Drug Interactions) */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="bg-slate-950/70 border border-white/10 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300 mb-1">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              <span>Flagged Additives</span>
            </div>
            <div className="text-lg font-black text-white">{hazardsCount}</div>
          </div>

          <div className="bg-slate-950/70 border border-white/10 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300 mb-1">
              {totalAlerts > 0 ? (
                <AlertOctagon className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Pill className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>Allergy &amp; Drug Alerts</span>
            </div>
            <div className={`text-lg font-black ${totalAlerts > 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
              {totalAlerts}
            </div>
            {totalAlerts > 0 && (
              <div className="text-[10px] text-slate-400 mt-0.5">
                {allergyCount} allergy · {drugCount} drug
              </div>
            )}
          </div>
        </div>

        {/* Unique Key Hazards */}
        <div className="bg-slate-950/60 border border-white/10 rounded-xl p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-2">
            Unique Flagged Hazards
          </div>
          {uniqueHazards.length === 0 ? (
            <div className="flex items-center gap-1.5 text-xs text-emerald-300 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>None unique to this product</span>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {uniqueHazards.slice(0, 5).map((hazard, hIdx) => (
                <li
                  key={`${hazard.name}-${hIdx}`}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="text-red-200 font-semibold truncate">{hazard.name}</span>
                  <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-red-950 text-red-300 border border-red-500/40 font-bold uppercase">
                    {hazard.risk_level}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-compare-title"
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-slate-950 border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
              <ArrowLeftRight className="w-5 h-5" />
            </div>
            <div>
              <h2 id="product-compare-title" className="text-lg font-extrabold text-white">
                Compare Scanned Products
              </h2>
              <p className="text-xs text-slate-400">
                Side-by-side additive, NOVA, and safety breakdown
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close comparison"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {!canCompare ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-4">
              <p className="text-sm text-slate-300 font-semibold">
                Scan at least 2 products to compare them side-by-side.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold transition-colors"
              >
                Got It
              </button>
            </div>
          ) : (
            <>
              {/* Product Dropdown Selectors */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="compare-select-a"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5"
                  >
                    Product A
                  </label>
                  <select
                    id="compare-select-a"
                    aria-label="Product A"
                    value={leftEntry.id}
                    onChange={(e) => setLeftId(e.target.value)}
                    className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm font-semibold text-white focus:outline-none focus:border-emerald-500"
                  >
                    {safeHistory.map((entry, idx) => (
                      <option key={entry.id} value={entry.id}>
                        {getProductLabel(entry, idx)} ({entry.report.overall_score}/100)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="compare-select-b"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5"
                  >
                    Product B
                  </label>
                  <select
                    id="compare-select-b"
                    aria-label="Product B"
                    value={rightEntry.id}
                    onChange={(e) => setRightId(e.target.value)}
                    className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm font-semibold text-white focus:outline-none focus:border-emerald-500"
                  >
                    {safeHistory.map((entry, idx) => (
                      <option key={entry.id} value={entry.id}>
                        {getProductLabel(entry, idx)} ({entry.report.overall_score}/100)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Plain-English Verdict */}
              <div
                data-testid="compare-verdict"
                className="rounded-2xl bg-emerald-950/50 border border-emerald-500/40 p-4 flex items-start gap-3"
              >
                <Trophy className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-[11px] font-black uppercase tracking-widest text-emerald-300 mb-0.5">
                    Verdict
                  </div>
                  <p className="text-sm text-slate-100 font-semibold leading-snug">
                    {verdictText}
                  </p>
                </div>
              </div>

              {/* Side-by-Side Comparison Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {renderProductCard(
                  leftEntry,
                  leftIndex,
                  'Product A',
                  winnerSide === 'left',
                  winnerSide === 'tie',
                  leftUniqueHazards
                )}
                {renderProductCard(
                  rightEntry,
                  rightIndex,
                  'Product B',
                  winnerSide === 'right',
                  winnerSide === 'tie',
                  rightUniqueHazards
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-900 border-t border-slate-800 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProductCompareModal;
