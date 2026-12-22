import React, { useState, useEffect, useRef } from 'react';
import { z } from 'zod';
import DOMPurify from 'dompurify';
import {
  ChevronLeft,
  ChevronRight,
  Save,
  AlertCircle,
  Leaf,
  Apple,
  Utensils,
  Droplets,
  Plus,
  Minus,
  Target,
  Mic,
  Camera,
  Loader2,
  BarChart3,
  Calendar,
  Zap,
  AlertTriangle,
  TrendingUp,
  CheckCircle2
} from 'lucide-react';
import { DailyFoodLog, DayAnalysis, ReportPeriod, PeriodReport } from '../types';
import { getFoodLog, saveFoodLog, getUserProfile, getLogsForPeriod } from '../services/storageService';
import {
  runNutrientLogAgent,
  runIngredientParserAgent,
  runPeriodSummaryAgent,
  runMealPhotoAgent,
  normalizeDayAnalysis
} from '../services/geminiService';
import { canPerformAction, incrementUsage, AccessBlockReason } from '../services/authService';

interface NutrientLogTabProps {
  onShowSubscription: () => void;
  onAccessBlocked?: (reason: AccessBlockReason, message?: string, email?: string | null) => void;
}

type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

const WEEK_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

async function compressMealImageToBase64(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.readAsDataURL(file);
  });

  const stripPrefix = (url: string) => {
    const idx = url.indexOf(',');
    return idx >= 0 ? url.slice(idx + 1) : url;
  };

  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return stripPrefix(dataUrl);
  }

  try {
    const compressed = await new Promise<string>((resolve) => {
      let settled = false;
      const finish = (val: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(val);
      };
      const timer = setTimeout(() => finish(stripPrefix(dataUrl)), 1500);
      const img = new Image();
      img.onload = () => {
        const maxDim = 1024;
        let width = img.naturalWidth || img.width || maxDim;
        let height = img.naturalHeight || img.height || maxDim;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(stripPrefix(dataUrl));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.8);
        finish(stripPrefix(jpegUrl));
      };
      img.onerror = () => finish(stripPrefix(dataUrl));
      img.src = dataUrl;
    });
    return compressed || stripPrefix(dataUrl);
  } catch {
    return stripPrefix(dataUrl);
  }
}

const NutrientLogTab: React.FC<NutrientLogTabProps> = ({ onShowSubscription, onAccessBlocked }) => {
  // View Mode: 'LOG' or 'INSIGHTS'
  const [viewMode, setViewMode] = useState<'LOG' | 'INSIGHTS'>('LOG');

  // LOG STATE
  const [currentDate, setCurrentDate] = useState(new Date());
  const [log, setLog] = useState<DailyFoodLog>({
    date: new Date().toISOString().split('T')[0],
    breakfast: '',
    lunch: '',
    dinner: '',
    snack: '',
    waterIntake: 0
  });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState<string | null>(null);
  const [activeInput, setActiveInput] = useState<MealSlot | null>(null);
  const [listeningMeal, setListeningMeal] = useState<MealSlot | null>(null);
  const [photoMeal, setPhotoMeal] = useState<MealSlot | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ meal?: MealSlot; kind: 'ok' | 'err'; text: string } | null>(null);

  const fileInputRefs = useRef<Record<MealSlot, HTMLInputElement | null>>({
    breakfast: null,
    lunch: null,
    dinner: null,
    snack: null
  });

  // INSIGHTS STATE
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>(ReportPeriod.WEEK);
  const [periodReport, setPeriodReport] = useState<PeriodReport | null>(null);
  const [generatingReport, setGeneratingReport] = useState(false);

  const formatDateKey = (date: Date) => date.toISOString().split('T')[0];

  useEffect(() => {
    const loadLog = async () => {
      const dateKey = formatDateKey(currentDate);
      const savedLog = await getFoodLog(dateKey);
      if (savedLog.waterIntake === undefined) {
        savedLog.waterIntake = 0;
      }
      setLog(savedLog);
      setStatusNotice(null);
    };
    loadLog();
  }, [currentDate]);

  // --- VOICE LOGIC ---
  const startListening = (meal: MealSlot) => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatusNotice({
        meal,
        kind: 'err',
        text: 'Voice dictation is not supported in this browser. Try typing or snapping a meal photo.'
      });
      return;
    }

    const recognition = new SpeechRec();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
      setListeningMeal(meal);
      setStatusNotice(null);
    };
    recognition.onend = () => setListeningMeal(null);
    recognition.onerror = () => {
      setListeningMeal(null);
      setStatusNotice({ meal, kind: 'err', text: 'Could not hear voice input. Please try again.' });
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setLog((prev) => {
          const currentText = prev[meal];
          const newText = currentText ? `${currentText}, ${transcript}` : transcript;
          const sanitized = DOMPurify.sanitize(newText).slice(0, 1000);
          const updated = { ...prev, [meal]: sanitized };
          saveFoodLog(updated);
          return updated;
        });
      }
      recognition.stop();
    };

    recognition.start();
  };

  // --- MEAL PHOTO CAPTURE LOGIC ---
  const triggerMealPhoto = (meal: MealSlot) => {
    setActiveInput(meal);
    setStatusNotice(null);
    fileInputRefs.current[meal]?.click();
  };

  const handleMealPhotoSelected = async (meal: MealSlot, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so selecting the same file again still triggers onChange
    e.target.value = '';
    if (!file) return;

    const check = await canPerformAction('SCAN');
    if (!check.allowed) {
      if (onAccessBlocked) {
        onAccessBlocked(check.reason || 'DAILY_LIMIT_REACHED', check.message, check.email);
      } else {
        setStatusNotice({
          meal,
          kind: 'err',
          text: check.message || 'Daily scan limit reached. Open Plans to view options.'
        });
        onShowSubscription();
      }
      return;
    }

    setPhotoMeal(meal);
    setStatusNotice(null);
    try {
      const base64 = await compressMealImageToBase64(file);
      const { meal_description } = await runMealPhotoAgent(base64, meal);
      const sanitizedDesc = DOMPurify.sanitize(meal_description).trim();

      setLog((prev) => {
        const currentText = (prev[meal] || '').trim();
        const combined = currentText ? `${currentText}, ${sanitizedDesc}` : sanitizedDesc;
        const updated = { ...prev, [meal]: combined.slice(0, 1000) };
        saveFoodLog(updated);
        return updated;
      });
      incrementUsage('SCAN');
      setStatusNotice({
        meal,
        kind: 'ok',
        text: 'Meal photo identified and added — feel free to tweak portions before analyzing.'
      });
    } catch (err: any) {
      if (
        onAccessBlocked &&
        (err?.code === 'AUTH_REQUIRED' ||
          err?.code === 'BETA_ACCESS_REQUIRED' ||
          err?.code === 'ACCESS_PAUSED' ||
          err?.code === 'DAILY_LIMIT_REACHED')
      ) {
        onAccessBlocked(err.code, err.message);
        return;
      }
      console.error('Meal photo analysis failed:', err);
      setStatusNotice({
        meal,
        kind: 'err',
        text: err?.message || 'Could not identify that meal photo. Please try a clearer photo or type it in.'
      });
    } finally {
      setPhotoMeal(null);
    }
  };

  const handleDateChange = (direction: 'prev' | 'next') => {
    const newDate = new Date(currentDate);
    newDate.setDate(currentDate.getDate() + (direction === 'next' ? 1 : -1));
    setCurrentDate(newDate);
    setActiveInput(null);
  };

  const inputSchema = z.string().max(1000, 'Input is too long.');

  const handleInputChange = (meal: MealSlot, value: string) => {
    try {
      inputSchema.parse(value);
      const sanitizedValue = DOMPurify.sanitize(value);
      const updated = { ...log, [meal]: sanitizedValue };
      setLog(updated);
    } catch (e: any) {
      setStatusNotice({ meal, kind: 'err', text: e.errors?.[0]?.message || 'Invalid input.' });
    }
  };

  const handleWaterChange = (change: number) => {
    const current = log.waterIntake || 0;
    const newAmount = Math.max(0, current + change);
    const updated = { ...log, waterIntake: newAmount };
    setLog(updated);
    saveFoodLog(updated);
  };

  const handleSave = () => {
    saveFoodLog(log);
  };

  const handleAnalyze = async () => {
    handleSave();
    setStatusNotice(null);
    if (!log.breakfast && !log.lunch && !log.dinner && !log.snack) {
      setStatusNotice({ kind: 'err', text: 'Please log at least one meal before analyzing.' });
      return;
    }
    const check = await canPerformAction('GENERATE');
    if (!check.allowed) {
      if (onAccessBlocked) {
        onAccessBlocked(check.reason || 'DAILY_LIMIT_REACHED', check.message, check.email);
      } else {
        setStatusNotice({ kind: 'err', text: check.message || 'Daily analysis limit reached.' });
        onShowSubscription();
      }
      return;
    }

    setIsAnalyzing(true);
    try {
      const profile = await getUserProfile();
      setAnalysisStep('Identifying meal ingredients...');
      const parsedIngredients = await runIngredientParserAgent(log);
      const logWithIngredients = { ...log, parsedIngredients };
      saveFoodLog(logWithIngredients);
      setAnalysisStep('Calculating nutrients & gaps...');
      const analysis = await runNutrientLogAgent(logWithIngredients, profile);
      const finalLog = { ...logWithIngredients, analysis };
      setLog(finalLog);
      saveFoodLog(finalLog);
      incrementUsage('GENERATE');
    } catch (e: any) {
      if (
        onAccessBlocked &&
        (e?.code === 'AUTH_REQUIRED' ||
          e?.code === 'BETA_ACCESS_REQUIRED' ||
          e?.code === 'ACCESS_PAUSED' ||
          e?.code === 'DAILY_LIMIT_REACHED')
      ) {
        onAccessBlocked(e.code, e.message);
      } else {
        console.error(e);
        setStatusNotice({ kind: 'err', text: 'Analysis failed. Please check your connection and try again.' });
      }
    } finally {
      setIsAnalyzing(false);
      setAnalysisStep(null);
    }
  };

  const generatePeriodReport = async () => {
    const check = await canPerformAction('GENERATE');
    if (!check.allowed) {
      if (onAccessBlocked) {
        onAccessBlocked(check.reason || 'DAILY_LIMIT_REACHED', check.message, check.email);
      } else {
        onShowSubscription();
      }
      return;
    }

    setGeneratingReport(true);
    try {
      const profile = await getUserProfile();
      const endDate = new Date();
      const startDate = new Date();

      if (reportPeriod === ReportPeriod.WEEK) startDate.setDate(endDate.getDate() - 7);
      if (reportPeriod === ReportPeriod.MONTH) startDate.setDate(endDate.getDate() - 30);
      if (reportPeriod === ReportPeriod.YEAR) startDate.setFullYear(endDate.getFullYear() - 1);

      const logs = await getLogsForPeriod(startDate, endDate);

      if (logs.length < 3) {
        setStatusNotice({
          kind: 'err',
          text: `Not enough data yet — log at least 3 days to generate a ${reportPeriod.toLowerCase()} report.`
        });
        setGeneratingReport(false);
        return;
      }

      const report = await runPeriodSummaryAgent(logs, reportPeriod, profile);
      setPeriodReport(report);
      incrementUsage('GENERATE');
    } catch (e) {
      console.error(e);
      setStatusNotice({ kind: 'err', text: 'Could not generate report right now. Please try again.' });
    } finally {
      setGeneratingReport(false);
    }
  };

  const renderWeekStrip = () => {
    const startOfWeek = new Date(currentDate);
    startOfWeek.setDate(currentDate.getDate() - currentDate.getDay());
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      const isSelected = formatDateKey(d) === formatDateKey(currentDate);
      days.push(
        <button
          key={i}
          type="button"
          onClick={() => setCurrentDate(d)}
          className={`flex flex-col items-center justify-center p-2.5 rounded-2xl transition-all flex-1 min-w-0 border ${
            isSelected
              ? 'bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 font-black shadow-xl shadow-emerald-500/30 border-emerald-400 scale-105 relative z-10'
              : 'glass text-slate-400 border-white/5 hover:border-white/10'
          }`}
        >
          <span className="text-[10px] font-black uppercase tracking-wider">{WEEK_DAYS[i]}</span>
          <span className="text-base font-black">{d.getDate()}</span>
        </button>
      );
    }
    return <div className="flex justify-between items-center py-2 mb-8 gap-1.5">{days}</div>;
  };

  const renderWaterTracker = () => {
    const intake = log.waterIntake || 0;
    const goal = 10;
    const percentage = Math.min(100, (intake / goal) * 100);
    return (
      <div className="glass rounded-[2rem] p-6 mb-8 border-white/5 relative overflow-hidden group shadow-2xl">
        <div className="relative z-10 flex items-center justify-between mb-5">
          <div className="flex items-center gap-4">
            <div className="bg-gradient-to-br from-teal-500 to-cyan-400 p-3 rounded-[1.25rem] text-slate-950 shadow-xl shadow-teal-500/20">
              <Droplets className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-white font-black text-base italic leading-tight">Daily Water Intake</h3>
              <p className="text-[11px] font-bold text-cyan-300 uppercase tracking-wider mt-0.5">
                {intake} / {goal} cups (8 oz)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Remove one cup of water"
              onClick={() => handleWaterChange(-1)}
              className="w-10 h-10 rounded-xl glass hover:bg-white/10 flex items-center justify-center text-slate-200 transition-all active:scale-90"
            >
              <Minus className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="Add one cup of water"
              onClick={() => handleWaterChange(1)}
              className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-cyan-400 flex items-center justify-center text-slate-950 shadow-lg shadow-teal-500/20 transition-all active:scale-90"
            >
              <Plus className="w-5 h-5 font-black" />
            </button>
          </div>
        </div>
        <div className="mt-2 h-4 bg-slate-900 border border-white/5 rounded-full overflow-hidden relative">
          <div
            className="h-full bg-gradient-to-r from-teal-600 to-cyan-400 rounded-full transition-all duration-700 ease-out"
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>
    );
  };

  const renderAnalysis = (rawAnalysis: DayAnalysis) => {
    const analysis = normalizeDayAnalysis(rawAnalysis);
    const macros = analysis.macro_breakdown;

    // Combine recommendations with any extra missing nutrients so every deficiency is explicitly named
    const mergedWarnings = [...analysis.recommendations];
    const coveredNames = new Set(mergedWarnings.map((r) => r.nutrient.toLowerCase()));
    for (const missing of analysis.nutrients_missing) {
      if (missing.name && !coveredNames.has(missing.name.toLowerCase())) {
        mergedWarnings.push({
          nutrient: missing.name,
          food_to_eat: `Foods rich in ${missing.name}`,
          reason: missing.importance || `Your logged meals appear low in ${missing.name} today.`
        });
        coveredNames.add(missing.name.toLowerCase());
      }
    }

    return (
      <div className="animate-fade-in mt-10 space-y-8 pb-10">
        <div className="glass border-white/5 rounded-[2.5rem] p-7 shadow-2xl relative overflow-hidden">
          <div className="flex justify-between items-start mb-6 relative z-10">
            <div className="flex-1 pr-4">
              <h3 className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-cyan-400 font-black text-2xl uppercase tracking-tighter italic mb-2 leading-none">
                Daily Nutrition Summary
              </h3>
              <p className="text-slate-300 text-sm font-medium leading-relaxed">{analysis.summary}</p>
            </div>
            <div
              className={`shrink-0 flex flex-col items-center justify-center w-20 h-20 rounded-[1.75rem] border-4 shadow-2xl ${
                analysis.overall_quality_score > 70
                  ? 'border-emerald-500 text-emerald-300 bg-emerald-500/10'
                  : 'border-amber-400 text-amber-300 bg-amber-500/10'
              }`}
            >
              <span className="text-2xl font-black italic">{analysis.overall_quality_score}</span>
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-300">/ 100</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 bg-white/[0.03] p-5 rounded-2xl border border-white/5 shadow-inner relative z-10">
            <div className="text-center">
              <div className="text-[10px] text-slate-400 font-black uppercase tracking-[0.15em] mb-1">Protein</div>
              <div className="font-black text-white text-lg tracking-tighter">{macros.protein}</div>
            </div>
            <div className="text-center border-l border-white/10">
              <div className="text-[10px] text-slate-400 font-black uppercase tracking-[0.15em] mb-1">Carbs</div>
              <div className="font-black text-white text-lg tracking-tighter">{macros.carbs}</div>
            </div>
            <div className="text-center border-l border-white/10">
              <div className="text-[10px] text-slate-400 font-black uppercase tracking-[0.15em] mb-1">Fats</div>
              <div className="font-black text-white text-lg tracking-tighter">{macros.fats}</div>
            </div>
          </div>
          <div className="mt-4 text-center text-[11px] font-bold text-slate-300 uppercase tracking-[0.2em]">
            Estimated Intake: {analysis.calories_total_approx} kcal
          </div>
        </div>

        {mergedWarnings.length > 0 && (
          <div className="bg-red-950/20 border border-red-500/25 rounded-[2rem] p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-2">
              <div className="bg-red-500 p-2 rounded-xl shadow-lg shadow-red-500/20">
                <AlertCircle className="w-5 h-5 text-slate-950" />
              </div>
              <div>
                <h3 className="text-red-300 font-black text-lg uppercase tracking-tight italic leading-tight">
                  Deficiency Warnings
                </h3>
                <p className="text-xs text-slate-400">
                  Nutrients that look low based on today&apos;s logged meals.
                </p>
              </div>
            </div>
            <div className="space-y-4 mt-5">
              {mergedWarnings.map((rec, idx) => (
                <div key={`${rec.nutrient}-${idx}`} className="glass p-5 rounded-[1.5rem] border border-red-500/20 shadow-xl">
                  <div className="flex justify-between items-start mb-3">
                    <span className="text-red-200 font-black text-[11px] bg-red-500/20 px-3 py-1 rounded-full uppercase tracking-wider border border-red-400/30">
                      Low in: {rec.nutrient}
                    </span>
                  </div>
                  <div className="flex items-start gap-4">
                    <div className="bg-emerald-500/15 p-3 rounded-2xl mt-0.5 shadow-inner shrink-0">
                      <Apple className="w-5 h-5 text-emerald-300" />
                    </div>
                    <div>
                      <div className="text-emerald-300 font-bold text-sm leading-snug">
                        Try eating: {rec.food_to_eat}
                      </div>
                      {rec.reason && (
                        <p className="text-slate-300 text-xs mt-1.5 font-medium leading-relaxed">{rec.reason}</p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {analysis.nutrients_received.length > 0 && (
          <div className="glass border-white/10 rounded-[2rem] p-6 shadow-xl">
            <div className="flex items-center gap-3 mb-2">
              <div className="bg-emerald-500 p-2 rounded-xl shadow-lg shadow-emerald-500/20">
                <Leaf className="w-5 h-5 text-slate-950" />
              </div>
              <div>
                <h3 className="text-emerald-300 font-black text-lg uppercase tracking-tight italic leading-tight">
                  Nutrients You Got Today
                </h3>
                <p className="text-xs text-slate-400">
                  Key vitamins, minerals &amp; nutrients detected from your logged meals.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5 mt-5">
              {analysis.nutrients_received.map((nut, i) => (
                <span
                  key={`${nut.name}-${i}`}
                  className="px-3.5 py-2 bg-emerald-500/10 border border-emerald-500/25 text-emerald-200 rounded-2xl text-xs font-bold shadow"
                >
                  {nut.name}
                  {nut.amount ? (
                    <span className="text-slate-300 text-[11px] font-semibold ml-1.5">· {nut.amount}</span>
                  ) : null}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderInsightsView = () => (
    <div className="mt-8 animate-fade-in pb-24">
      <div className="flex bg-slate-900 p-1 rounded-xl mb-8 border border-slate-800">
        {[ReportPeriod.WEEK, ReportPeriod.MONTH, ReportPeriod.YEAR].map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => {
              setReportPeriod(p);
              setPeriodReport(null);
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all ${
              reportPeriod === p ? 'bg-emerald-500 text-slate-950 shadow-lg' : 'text-slate-400 hover:text-white'
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      {statusNotice && !statusNotice.meal && (
        <div
          className={`mb-6 rounded-xl px-4 py-3 text-xs font-semibold border ${
            statusNotice.kind === 'err'
              ? 'bg-red-500/10 border-red-500/30 text-red-200'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
          }`}
        >
          {statusNotice.text}
        </div>
      )}

      {!periodReport && !generatingReport && (
        <div className="text-center py-12 px-6 glass rounded-[2.5rem] border-white/5">
          <BarChart3 className="w-16 h-16 text-slate-500 mx-auto mb-4" />
          <h3 className="text-white font-black text-xl mb-2">Generate {reportPeriod.toLowerCase()} Report</h3>
          <p className="text-slate-300 text-sm mb-6 max-w-xs mx-auto">
            Analyze habits, spot recurring nutrient gaps, and get allergy-safe food suggestions.
          </p>
          <button
            type="button"
            onClick={generatePeriodReport}
            className="bg-emerald-700 hover:bg-emerald-600 text-white font-black py-4 px-8 rounded-2xl shadow-xl hover:scale-105 transition-all flex items-center gap-3 mx-auto uppercase tracking-wider text-xs"
          >
            <Zap className="w-4 h-4" /> Generate Report
          </button>
        </div>
      )}

      {generatingReport && (
        <div className="py-20 text-center">
          <div className="w-16 h-16 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin mx-auto mb-6"></div>
          <p className="text-emerald-300 font-black uppercase tracking-widest text-xs animate-pulse">
            Reviewing your meal history...
          </p>
        </div>
      )}

      {periodReport && (
        <div className="space-y-6 animate-fade-in">
          <div className="bg-gradient-to-br from-emerald-500/20 to-teal-900/20 border border-emerald-500/30 p-8 rounded-[2.5rem] text-center relative overflow-hidden">
            <div className="absolute top-0 right-0 p-6 opacity-10">
              <Calendar className="w-32 h-32 text-emerald-400" />
            </div>
            <div className="relative z-10">
              <div className="text-[11px] font-black uppercase tracking-[0.3em] text-emerald-300 mb-2">Health Score</div>
              <div className="text-7xl font-black text-white italic tracking-tighter mb-4">{periodReport.score}</div>
              <p className="text-slate-200 text-sm leading-relaxed">{periodReport.summary}</p>
            </div>
          </div>

          <div className="glass p-6 rounded-[2rem] border-red-500/20">
            <h3 className="flex items-center gap-2 text-red-300 font-black uppercase tracking-widest text-xs mb-6">
              <AlertTriangle className="w-4 h-4" /> Missing Nutrients
            </h3>
            <div className="space-y-4">
              {periodReport.deficiencies.map((def, i) => (
                <div key={i} className="bg-red-500/10 p-5 rounded-2xl border border-red-500/20">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-white font-black italic">{def.nutrient}</span>
                    <span className="text-[10px] bg-red-600 text-white px-2 py-0.5 rounded uppercase tracking-wider font-bold">
                      Low
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mb-3">{def.impact}</p>
                  <div className="flex flex-wrap gap-2">
                    {def.suggested_foods.map((food, j) => (
                      <span
                        key={j}
                        className="text-xs bg-slate-800 text-emerald-300 px-3 py-1 rounded-full border border-emerald-500/25 flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" /> {food}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="glass p-6 rounded-[2rem] border-orange-500/20">
            <h3 className="flex items-center gap-2 text-orange-300 font-black uppercase tracking-widest text-xs mb-6">
              <TrendingUp className="w-4 h-4" /> Excessive Intake
            </h3>
            <div className="space-y-3">
              {periodReport.excessive_intake.map((item, i) => (
                <div key={i} className="flex items-start gap-4 p-4 bg-orange-500/5 rounded-2xl border border-orange-500/20">
                  <div className="bg-orange-500/20 p-2 rounded-lg shrink-0">
                    <AlertCircle className="w-4 h-4 text-orange-300" />
                  </div>
                  <div>
                    <div className="text-white font-bold text-sm mb-1">{item.item}</div>
                    <div className="text-xs text-slate-300 mb-1">{item.risk}</div>
                    <div className="text-[11px] text-orange-200 font-bold uppercase">{item.advice}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="pt-8 px-5 min-h-screen">
      {/* HEADER */}
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="bg-gradient-to-br from-teal-500 to-indigo-600 p-4 rounded-3xl shadow-2xl shadow-teal-500/20">
            <Utensils className="w-7 h-7 text-white" />
          </div>
          <div>
            <h2 className="text-2xl font-black text-white italic tracking-tighter uppercase leading-none">
              Food &amp; Water <br />
              <span className="text-teal-400">Log</span>
            </h2>
          </div>
        </div>

        {/* View Toggle */}
        <div className="flex bg-slate-800 p-1 rounded-xl border border-slate-700">
          <button
            type="button"
            aria-label="Daily Log View"
            onClick={() => setViewMode('LOG')}
            className={`p-2 rounded-lg transition-all ${viewMode === 'LOG' ? 'bg-slate-700 text-white shadow' : 'text-slate-400'}`}
          >
            <Calendar className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="Nutrition Trends View"
            onClick={() => setViewMode('INSIGHTS')}
            className={`p-2 rounded-lg transition-all ${viewMode === 'INSIGHTS' ? 'bg-slate-700 text-emerald-300 shadow' : 'text-slate-400'}`}
          >
            <BarChart3 className="w-5 h-5" />
          </button>
        </div>
      </div>

      {viewMode === 'LOG' ? (
        <>
          <div className="flex items-center justify-between mb-6 px-1">
            <button
              type="button"
              aria-label="Previous day"
              onClick={() => handleDateChange('prev')}
              className="p-3 glass hover:bg-white/10 rounded-2xl text-slate-300 transition-all active:scale-90"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h3 className="text-xs font-black text-white uppercase tracking-[0.25em] italic text-center">
              {currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </h3>
            <button
              type="button"
              aria-label="Next day"
              onClick={() => handleDateChange('next')}
              className="p-3 glass hover:bg-white/10 rounded-2xl text-slate-300 transition-all active:scale-90"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {renderWeekStrip()}
          {renderWaterTracker()}

          <div className="space-y-4">
            {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map((meal) => {
              const isPhotoLoading = photoMeal === meal;
              const isVoiceActive = listeningMeal === meal;
              const mealNotice = statusNotice?.meal === meal ? statusNotice : null;

              return (
                <div key={meal} className="glass border-white/10 rounded-[1.75rem] overflow-hidden shadow-xl transition-all">
                  <div className="flex items-center justify-between p-4 pl-5 gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveInput(activeInput === meal ? null : meal)}
                      className="flex-1 flex items-center justify-between text-left hover:opacity-90 transition-opacity py-1"
                    >
                      <span className="font-black uppercase tracking-[0.18em] text-slate-100 text-xs italic">{meal}</span>
                      {log[meal] ? (
                        <span className="text-[10px] font-bold text-emerald-300 uppercase tracking-wider bg-emerald-500/15 px-2.5 py-1 rounded-full border border-emerald-500/30 flex items-center gap-1.5">
                          <Leaf className="w-3 h-3" /> Logged
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Not logged</span>
                      )}
                    </button>

                    <button
                      type="button"
                      aria-label={`Snap ${meal} photo`}
                      onClick={() => triggerMealPhoto(meal)}
                      disabled={isPhotoLoading}
                      className="p-2 rounded-xl bg-teal-500/15 border border-teal-400/30 text-teal-300 hover:bg-teal-500/25 disabled:opacity-50 transition-colors shrink-0"
                      title={`Take or upload a photo of your ${meal}`}
                    >
                      {isPhotoLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                    </button>

                    <input
                      ref={(el) => {
                        fileInputRefs.current[meal] = el;
                      }}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      aria-label={`Upload ${meal} photo`}
                      onChange={(e) => handleMealPhotoSelected(meal, e)}
                      className="hidden"
                    />
                  </div>

                  {(activeInput === meal || log[meal] || isPhotoLoading || mealNotice) && (
                    <div className="p-5 pt-4 border-t border-white/10 bg-white/[0.01] animate-fade-in">
                      <div className="relative">
                        <textarea
                          value={log[meal]}
                          onChange={(e) => handleInputChange(meal, e.target.value)}
                          placeholder={`Type, speak, or snap a photo of your ${meal}...`}
                          rows={3}
                          className="w-full bg-slate-950/60 border border-white/15 rounded-2xl p-4 text-white text-sm font-medium focus:border-teal-400 outline-none resize-none shadow-inner pr-24 placeholder:text-slate-400"
                        />
                        <div className="absolute right-3 bottom-3 flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Take ${meal} photo`}
                            onClick={() => triggerMealPhoto(meal)}
                            disabled={isPhotoLoading}
                            className="p-2 rounded-full bg-slate-800 text-teal-300 hover:bg-slate-700 disabled:opacity-50 transition-all"
                            title="Snap a Meal Photo"
                          >
                            {isPhotoLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            aria-label={`Dictate ${meal}`}
                            onClick={() => startListening(meal)}
                            className={`p-2 rounded-full transition-all ${
                              isVoiceActive
                                ? 'bg-red-600 text-white animate-pulse'
                                : 'bg-slate-800 text-slate-300 hover:text-emerald-300'
                            }`}
                            title="Voice Dictation"
                          >
                            <Mic className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isPhotoLoading && (
                        <p className="mt-2.5 text-xs font-semibold text-teal-300 flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Identifying your {meal} from photo...
                        </p>
                      )}

                      {mealNotice && (
                        <div
                          className={`mt-2.5 rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2 border ${
                            mealNotice.kind === 'ok'
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                              : 'bg-red-500/10 border-red-500/30 text-red-200'
                          }`}
                        >
                          {mealNotice.kind === 'ok' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-300" />
                          )}
                          <span>{mealNotice.text}</span>
                        </div>
                      )}

                      <div className="flex justify-end mt-4">
                        <button
                          type="button"
                          onClick={() => {
                            handleSave();
                            setActiveInput(null);
                          }}
                          className="text-xs font-bold text-teal-300 uppercase tracking-wider hover:text-teal-200 transition-colors flex items-center gap-2"
                        >
                          <Save className="w-3.5 h-3.5" /> Save Meal
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {statusNotice && !statusNotice.meal && (
            <div
              className={`mt-6 rounded-xl px-4 py-3 text-xs font-semibold border ${
                statusNotice.kind === 'err'
                  ? 'bg-red-500/10 border-red-500/30 text-red-200'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              }`}
            >
              {statusNotice.text}
            </div>
          )}

          <div className="mt-8 mb-24">
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={isAnalyzing}
              className="w-full py-5 bg-gradient-to-r from-teal-700 to-indigo-700 hover:from-teal-600 hover:to-indigo-600 text-white font-black rounded-[1.75rem] shadow-2xl shadow-teal-500/20 flex items-center justify-center gap-3 transition-all active:scale-[0.98] disabled:opacity-50"
            >
              {isAnalyzing ? (
                <>
                  <div className="w-5 h-5 border-4 border-white/20 border-t-white rounded-full animate-spin" />
                  <span className="uppercase tracking-[0.15em] text-xs">{analysisStep || 'Analyzing...'}</span>
                </>
              ) : (
                <>
                  <Target className="w-5 h-5" />
                  <span className="uppercase tracking-[0.15em] text-xs">Analyze Today&apos;s Nutrition</span>
                </>
              )}
            </button>
          </div>
          {log.analysis && renderAnalysis(log.analysis)}
        </>
      ) : (
        renderInsightsView()
      )}
    </div>
  );
};

export default NutrientLogTab;
