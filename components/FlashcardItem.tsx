
import React from 'react';
import { Flashcard, StudyMode, EvaluationResult } from '../types';

interface FlashcardItemProps {
  card: Flashcard;
  isFlipped: boolean;
  onFlip: () => void;
  studyMode: StudyMode;
  userInput: string;
  setUserInput: (val: string) => void;
  validationFeedback: EvaluationResult | null;
  isValidating: boolean;
  attemptsCount: number;
  maxAttempts: number;
  revealed: boolean;
  onCheck?: () => void;
}

export const FlashcardItem: React.FC<FlashcardItemProps> = ({ 
  card, 
  isFlipped, 
  onFlip, 
  studyMode, 
  userInput, 
  setUserInput,
  validationFeedback,
  isValidating,
  attemptsCount,
  maxAttempts,
  revealed,
  onCheck
}) => {
  const isWriteMode = studyMode === StudyMode.WRITE;
  
  // Can flip if:
  // 1. Not in write mode (normal flip behavior)
  // 2. Already flipped (to go back)
  // 3. In write mode AND (validated correct OR max attempts reached)
  const canFlip = !isWriteMode || isFlipped || revealed || (validationFeedback && validationFeedback.status !== 'incorrect');

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (!isValidating && userInput.trim() && onCheck) {
        // Only trigger check if we are in the initial input phase
        if (!revealed && !(validationFeedback && validationFeedback.status !== 'incorrect')) {
          onCheck();
        }
      }
    }
  };

  return (
    <div 
      className={`relative w-full h-full max-h-[520px] aspect-[4/5] perspective-1000 ${canFlip && !isValidating ? 'cursor-pointer' : ''}`}
      onClick={() => canFlip && !isValidating && onFlip()}
    >
      <div className={`relative w-full h-full duration-500 preserve-3d transition-transform ease-out ${isFlipped ? 'rotate-y-180' : ''}`}>
        
        {/* Front side (Source Language - Native) */}
        <div className="absolute w-full h-full bg-white dark:bg-indigo-950 rounded-[2rem] shadow-[0_20px_50px_rgba(30,27,75,0.08)] p-8 flex flex-col items-center justify-between backface-hidden border border-indigo-50 dark:border-indigo-900">
          <div className="w-full flex justify-between items-center opacity-40">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-indigo-950 dark:text-indigo-100">Native</span>
            <div className="flex gap-1 items-center">
              {isWriteMode && (
                <span className="text-[9px] font-black mr-2 text-indigo-400">Attempts: {attemptsCount}/{maxAttempts}</span>
              )}
              <div className="w-1.5 h-1.5 rounded-full bg-indigo-200 dark:bg-indigo-800"></div>
              <div className="w-1.5 h-1.5 rounded-full bg-indigo-100 dark:bg-indigo-900"></div>
            </div>
          </div>
          
          <div className="flex-1 flex flex-col items-center justify-center text-center space-y-4 w-full">
            <h2 className="text-4xl md:text-5xl font-extrabold text-indigo-950 dark:text-white tracking-tight leading-tight">
              {card.translation}
            </h2>
            <div className="h-px w-12 bg-indigo-100 dark:bg-indigo-900"></div>
            <p className="text-lg text-slate-500 dark:text-slate-400 italic font-medium leading-relaxed max-w-xs">
              "{card.exampleTarget}"
            </p>

            {isWriteMode && !isFlipped && (
              <div className="w-full mt-6 space-y-3" onClick={(e) => e.stopPropagation()}>
                {revealed ? (
                  <div className="p-4 bg-indigo-50 dark:bg-indigo-900/40 rounded-2xl border border-indigo-200 dark:border-indigo-800 animate-in zoom-in-95">
                    <p className="text-[10px] font-black uppercase tracking-widest text-indigo-400 mb-1">Answer Revealed</p>
                    <p className="text-xl font-bold text-indigo-600 dark:text-indigo-300">{card.term}</p>
                  </div>
                ) : (
                  <input
                    type="text"
                    placeholder="Type the word..."
                    autoFocus
                    className={`w-full bg-indigo-50/50 dark:bg-slate-900 border rounded-xl px-4 py-3 font-bold text-center text-indigo-950 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none text-base placeholder:text-indigo-300 dark:placeholder:text-indigo-700 transition-all ${
                      validationFeedback 
                        ? (validationFeedback.status !== 'incorrect' ? 'border-emerald-400' : 'border-red-400') 
                        : 'border-indigo-100/50 dark:border-indigo-800'
                    }`}
                    value={userInput}
                    onChange={(e) => setUserInput(e.target.value)}
                    disabled={isValidating || (validationFeedback && validationFeedback.status !== 'incorrect')}
                    onKeyDown={handleKeyDown}
                  />
                )}
                
                {validationFeedback && !revealed && (
                  <div className="space-y-1">
                    <p className={`text-xs font-black uppercase tracking-widest animate-in fade-in slide-in-from-top-1 ${
                      validationFeedback.status !== 'incorrect' ? 'text-emerald-600' : 'text-red-600'
                    }`}>
                      {validationFeedback.feedback}
                    </p>
                    {validationFeedback.status === 'incorrect' && validationFeedback.hint && (
                      <div className="p-2 bg-indigo-50/30 dark:bg-slate-900/30 rounded-lg border border-indigo-100/30">
                        <p className="text-[10px] text-indigo-400 font-bold italic leading-tight">
                          Hint: {validationFeedback.hint}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          
          <div className="text-[10px] font-bold text-indigo-300 dark:text-indigo-600 uppercase tracking-widest flex items-center gap-2 mb-2">
            {isFlipped ? '' : (revealed || (validationFeedback && validationFeedback.status !== 'incorrect') ? 'Tap to Reveal Back' : (isWriteMode ? 'Input required' : 'Tap to Reveal Target'))}
          </div>
        </div>

        {/* Back side (Target Language - Learning) */}
        <div className="absolute w-full h-full indigo-gradient rounded-[2rem] shadow-[0_30px_70px_rgba(30,27,75,0.4)] dark:shadow-none p-8 flex flex-col items-center justify-between backface-hidden border border-indigo-900 rotate-y-180">
          <div className="w-full flex justify-between items-center opacity-40">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-white">Target</span>
            <div className="flex gap-1">
              <div className="w-1.5 h-1.5 rounded-full bg-indigo-400"></div>
              <div className="w-1.5 h-1.5 rounded-full bg-indigo-300"></div>
            </div>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center text-center space-y-6">
            <h2 className="text-3xl md:text-4xl font-bold text-white tracking-tight">
              {card.term}
            </h2>
            <div className="h-px w-12 bg-indigo-400/50"></div>
            <p className="text-lg text-indigo-50 font-medium leading-relaxed max-w-xs">
              "{card.exampleSource}"
            </p>
          </div>

          <div className="text-[10px] font-bold text-indigo-300 uppercase tracking-widest flex items-center gap-2 mb-2">
            Got it? Tap to flip
          </div>
        </div>
      </div>
    </div>
  );
};
