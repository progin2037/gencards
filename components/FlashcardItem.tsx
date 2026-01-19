
import React from 'react';
import { Flashcard } from '../types';

interface FlashcardItemProps {
  card: Flashcard;
  isFlipped: boolean;
  onFlip: () => void;
}

export const FlashcardItem: React.FC<FlashcardItemProps> = ({ card, isFlipped, onFlip }) => {
  return (
    <div 
      className="relative w-full h-full max-h-[520px] aspect-[4/5] perspective-1000 cursor-pointer"
      onClick={onFlip}
    >
      <div className={`relative w-full h-full duration-500 preserve-3d transition-transform ease-out ${isFlipped ? 'rotate-y-180' : ''}`}>
        
        {/* Front side (Source Language - Native) */}
        <div className="absolute w-full h-full bg-white dark:bg-indigo-950 rounded-[2rem] shadow-[0_20px_50px_rgba(30,27,75,0.08)] p-8 flex flex-col items-center justify-between backface-hidden border border-indigo-50 dark:border-indigo-900">
          <div className="w-full flex justify-between items-center opacity-40">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-indigo-950 dark:text-indigo-100">Native</span>
            <div className="flex gap-1">
              <div className="w-1.5 h-1.5 rounded-full bg-indigo-200 dark:bg-indigo-800"></div>
              <div className="w-1.5 h-1.5 rounded-full bg-indigo-100 dark:bg-indigo-900"></div>
            </div>
          </div>
          
          <div className="flex-1 flex flex-col items-center justify-center text-center space-y-6">
            <h2 className="text-4xl md:text-5xl font-extrabold text-indigo-950 dark:text-white tracking-tight leading-tight">
              {card.translation}
            </h2>
            <div className="h-px w-12 bg-indigo-100 dark:bg-indigo-900"></div>
            <p className="text-lg text-slate-500 dark:text-slate-400 italic font-medium leading-relaxed max-w-xs">
              "{card.exampleTarget}"
            </p>
          </div>
          
          <div className="text-[10px] font-bold text-indigo-300 dark:text-indigo-600 uppercase tracking-widest flex items-center gap-2 mb-2">
            Tap to Reveal Target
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