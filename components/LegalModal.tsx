
import React from 'react';
import { ShieldAlert, CheckCircle2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown'; // Ensure you have a markdown renderer or just render plain text
import { LEGAL_DISCLAIMER_TEXT } from '../constants';

interface LegalModalProps {
  onAccept: () => void;
  isOpen: boolean;
  isViewOnly?: boolean;
  onClose?: () => void;
}

const LegalModal: React.FC<LegalModalProps> = ({ onAccept, isOpen, isViewOnly = false, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="p-6 border-b border-slate-800 flex items-center gap-3 bg-red-950/20">
          <ShieldAlert className="w-8 h-8 text-red-500" />
          <div>
             <h2 className="text-xl font-bold text-white">Legal Disclaimer</h2>
             <p className="text-xs text-red-400 font-bold uppercase tracking-wider">Read Carefully</p>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto flex-1 text-slate-300 text-sm leading-relaxed space-y-4">
           {/* Simple rendering of markdown-like text */}
           {LEGAL_DISCLAIMER_TEXT.split('###').map((section, index) => {
             if (!section.trim()) return null;
             const [title, ...body] = section.split('\n');
             return (
               <div key={index} className="mb-4">
                 <h3 className="font-bold text-white text-base mb-2">{title.replace('#', '').trim()}</h3>
                 <div className="whitespace-pre-line text-slate-400">{body.join('\n').trim()}</div>
               </div>
             );
           })}
        </div>

        {/* Footer / Actions */}
        <div className="p-6 border-t border-slate-800 bg-slate-900 rounded-b-2xl space-y-3">
          {isViewOnly ? (
            <button
              onClick={onClose}
              className="w-full py-4 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl transition-all"
            >
              Close
            </button>
          ) : (
            <div className="space-y-3">
                <div className="rounded-xl bg-sky-950/50 border border-sky-500/30 p-3 text-xs text-slate-200 leading-relaxed">
                    <span className="font-bold text-sky-300">Third-Party AI Notice:</span> Food photos, ingredient text, and active profile preferences (goals, allergies, medications, disliked foods) are sent to <span className="font-semibold text-white">Google Gemini API</span> to generate your educational analysis. Health-In-Check is not a medical device.
                </div>
                <p className="text-xs text-center text-slate-400">
                    By clicking "I Agree", you consent to this AI processing, acknowledge this disclaimer, and accept the Terms of Service &amp; Privacy Policy.
                </p>
                <button
                    onClick={onAccept}
                    className="w-full py-4 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-xl shadow-lg shadow-emerald-900/20 flex items-center justify-center gap-2 transition-all"
                >
                    <CheckCircle2 className="w-5 h-5" />
                    I Agree & Accept Terms
                </button>
            </div>
          )}
          <div className="flex items-center justify-center gap-4 pt-1">
            <a
              href="/privacy.html"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 underline"
            >
              View Privacy Policy
            </a>
            <span className="text-slate-600 text-xs" aria-hidden="true">·</span>
            <a
              href="/terms.html"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-sky-400 hover:text-sky-300 underline"
            >
              Terms of Service
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LegalModal;
