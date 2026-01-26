
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AppState, Flashcard, DeckConfig, StudyMode, EvaluationResult } from './types';
import { LANGUAGES, CEFR_LEVELS } from './constants';
import { generateFlashcards, generateSpeech, evaluateAnswer } from './geminiService';
import { Button } from './components/Button';
import { FlashcardItem } from './components/FlashcardItem';

// Audio Helpers
function decodeBase64(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

const LogoIcon = ({ size = "md" }: { size?: "sm" | "md" | "lg" }) => {
  const containerClasses = {
    sm: "w-8 h-8",
    md: "w-16 h-16",
    lg: "w-24 h-24 md:w-32 md:h-32"
  };
  
  const textSizes = {
    sm: "text-[8px]",
    md: "text-[16px]",
    lg: "text-[28px] md:text-[34px]"
  };

  return (
    <div className={`relative ${containerClasses[size]} shrink-0`}>
      {/* Background Card */}
      <div className="absolute top-[15%] left-[15%] w-4/5 h-4/5 bg-indigo-200 dark:bg-indigo-900 rounded-[15%] shadow-sm rotate-[15deg] border border-indigo-300 dark:border-indigo-800 flex items-center justify-center overflow-hidden">
        <span className={`font-black text-indigo-400 dark:text-indigo-700 opacity-60 ${textSizes[size]}`}>文</span>
      </div>
      {/* Middle Card */}
      <div className="absolute top-[5%] left-[5%] w-4/5 h-4/5 bg-white dark:bg-slate-800 rounded-[15%] shadow-md rotate-[-5deg] border border-indigo-100 dark:border-indigo-700 flex items-center justify-center overflow-hidden">
        <span className={`font-black text-indigo-300 dark:text-indigo-500 opacity-80 ${textSizes[size]}`}>あ</span>
      </div>
      {/* Top Card */}
      <div className="absolute top-0 left-0 w-4/5 h-4/5 indigo-gradient rounded-[15%] shadow-xl border border-white/20 flex items-center justify-center overflow-hidden">
        <span className={`font-black text-white ${textSizes[size]} tracking-tighter`}>GC</span>
      </div>
    </div>
  );
};

const Tooltip: React.FC<{ text: string; position?: 'left' | 'right' | 'bottom' | 'top'; className?: string }> = ({ text, position = 'bottom', className = '' }) => {
  const posClasses = {
    bottom: "top-full mt-2 left-1/2 -translate-x-1/2",
    top: "bottom-full mb-2 left-1/2 -translate-x-1/2",
    left: "right-full mr-3 top-1/2 -translate-y-1/2",
    right: "left-full ml-3 top-1/2 -translate-y-1/2"
  };

  return (
    <div className={`absolute ${posClasses[position]} ${className} hidden group-hover:flex md:group-hover:flex z-[110] pointer-events-none whitespace-nowrap animate-in fade-in zoom-in-95 duration-200`}>
      <div className="px-2 py-1 md:px-3 md:py-1.5 rounded-lg glass border border-white/40 dark:border-white/10 shadow-2xl">
        <span className="text-[9px] md:text-[10px] font-black uppercase tracking-[0.15em] text-indigo-950 dark:text-white leading-none">
          {text}
        </span>
      </div>
    </div>
  );
};

const App: React.FC = () => {
  const [state, setState] = useState<AppState>(AppState.HOME);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    return localStorage.getItem('theme') === 'dark' || 
           (!localStorage.getItem('theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });
  const [isAudioEnabled, setIsAudioEnabled] = useState(() => {
    const saved = localStorage.getItem('audioEnabled');
    return saved === null ? true : saved === 'true';
  });
  const [deckConfig, setDeckConfig] = useState<DeckConfig>({
    sourceLanguage: 'English',
    targetLanguage: 'Spanish',
    topic: '',
    cardCount: 5,
    cefrLevel: 'A1',
    studyMode: StudyMode.TAP,
    maxAttempts: 5
  });
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cardResults, setCardResults] = useState<Record<string, boolean>>({});
  
  // Write mode state
  const [userInput, setUserInput] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [validationFeedback, setValidationFeedback] = useState<EvaluationResult | null>(null);
  const [attemptsCount, setAttemptsCount] = useState(0);
  const [revealed, setRevealed] = useState(false);

  const languagesMatch = deckConfig.sourceLanguage === deckConfig.targetLanguage;

  // Theme Sync
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  // Audio Setting Sync
  useEffect(() => {
    localStorage.setItem('audioEnabled', String(isAudioEnabled));
  }, [isAudioEnabled]);

  // Audio refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const prefetchQueueRef = useRef<Set<string>>(new Set());
  const playRequestIdRef = useRef<number>(0);

  const initAudio = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }
    return audioContextRef.current;
  }, []);

  const getAudioBuffer = async (card: Flashcard, flipped: boolean): Promise<AudioBuffer | null> => {
    if (!isAudioEnabled) return null;
    
    const cacheKey = `${card.id}-${flipped}`;
    if (audioCacheRef.current.has(cacheKey)) {
      return audioCacheRef.current.get(cacheKey)!;
    }

    if (prefetchQueueRef.current.has(cacheKey)) {
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 200));
        if (audioCacheRef.current.has(cacheKey)) return audioCacheRef.current.get(cacheKey)!;
      }
    }

    prefetchQueueRef.current.add(cacheKey);
    const textToSpeak = flipped 
      ? `${card.term}. ${card.exampleSource}` 
      : `${card.translation}. ${card.exampleTarget}`;

    try {
      const base64Data = await generateSpeech(textToSpeak);
      if (!base64Data) return null;
      
      const ctx = initAudio();
      const audioBytes = decodeBase64(base64Data);
      const buffer = await decodeAudioData(audioBytes, ctx, 24000, 1);
      audioCacheRef.current.set(cacheKey, buffer);
      return buffer;
    } catch (err) {
      console.error("Speech generation error:", err);
      return null;
    } finally {
      prefetchQueueRef.current.delete(cacheKey);
    }
  };

  const prefetchAdjacentCards = useCallback((index: number) => {
    if (!isAudioEnabled) return;
    const targets = [
      { card: cards[index], flipped: false },
      { card: cards[index], flipped: true },
    ];
    if (index + 1 < cards.length) {
      targets.push({ card: cards[index + 1], flipped: false });
      targets.push({ card: cards[index + 1], flipped: true });
    }

    targets.forEach(({ card, flipped }) => {
      const cacheKey = `${card.id}-${flipped}`;
      if (!audioCacheRef.current.has(cacheKey) && !prefetchQueueRef.current.has(cacheKey)) {
        getAudioBuffer(card, flipped);
      }
    });
  }, [cards, isAudioEnabled]);

  const playSpeech = async () => {
    if (state !== AppState.STUDYING || !cards[currentIndex] || !isAudioEnabled) return;
    
    const ctx = initAudio();
    const currentCard = cards[currentIndex];

    const requestId = ++playRequestIdRef.current;
    if (currentSourceRef.current) {
      try { currentSourceRef.current.stop(); } catch(e) {}
      currentSourceRef.current = null;
    }

    const buffer = await getAudioBuffer(currentCard, isFlipped);
    if (requestId !== playRequestIdRef.current || !buffer) return;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start();
    currentSourceRef.current = source;
  };

  useEffect(() => {
    if (cards.length > 0) {
      prefetchAdjacentCards(currentIndex);
    }
  }, [cards, currentIndex, prefetchAdjacentCards]);

  useEffect(() => {
    if (state === AppState.STUDYING) {
      playSpeech();
    }
  }, [currentIndex, isFlipped, state, isAudioEnabled]);

  const handleStartStudy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (languagesMatch) return;
    if (isAudioEnabled) initAudio(); 
    setState(AppState.GENERATING);
    setError(null);
    setCardResults({});
    try {
      const generatedCards = await generateFlashcards(deckConfig);
      setCards(generatedCards);
      setCurrentIndex(0);
      setIsFlipped(false);
      setUserInput('');
      setValidationFeedback(null);
      setAttemptsCount(0);
      setRevealed(false);
      setState(AppState.STUDYING);
    } catch (err: any) {
      setError(err.message || 'Something went wrong while generating the deck.');
      setState(AppState.HOME);
    }
  };

  const nextCard = () => {
    if (currentIndex < cards.length - 1) {
      setIsFlipped(false);
      setUserInput('');
      setValidationFeedback(null);
      setAttemptsCount(0);
      setRevealed(false);
      setTimeout(() => setCurrentIndex(prev => prev + 1), 50);
    } else {
      setState(AppState.SUMMARY);
    }
  };

  const prevCard = () => {
    if (currentIndex > 0) {
      setIsFlipped(false);
      setUserInput('');
      setValidationFeedback(null);
      setAttemptsCount(0);
      setRevealed(false);
      setTimeout(() => setCurrentIndex(prev => prev - 1), 50);
    }
  };

  const handleFeedback = (knew: boolean) => {
    const cardId = cards[currentIndex].id;
    setCardResults(prev => ({ ...prev, [cardId]: knew }));
    nextCard();
  };

  const handleCheckAnswer = async () => {
    // Return early if:
    // 1. Empty input
    // 2. Already validating
    // 3. Answer revealed via max attempts
    // 4. Answer already accepted (preventing re-assessing)
    if (!userInput.trim() || isValidating || revealed || (validationFeedback && validationFeedback.status !== 'incorrect')) return;
    
    setIsValidating(true);
    try {
      const result = await evaluateAnswer(
        cards[currentIndex].term, 
        userInput, 
        deckConfig.targetLanguage,
        deckConfig.sourceLanguage
      );
      setValidationFeedback(result);
      
      const newAttempts = attemptsCount + 1;
      setAttemptsCount(newAttempts);

      if (result.status === 'incorrect' && newAttempts >= deckConfig.maxAttempts) {
        setRevealed(true);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsValidating(false);
    }
  };

  const restart = () => {
    playRequestIdRef.current++;
    if (currentSourceRef.current) {
      try { currentSourceRef.current.stop(); } catch(e) {}
    }
    setState(AppState.HOME);
    setCards([]);
    setCardResults({});
    setCurrentIndex(0);
    setError(null);
    setUserInput('');
    setValidationFeedback(null);
    setAttemptsCount(0);
    setRevealed(false);
    audioCacheRef.current.clear();
    prefetchQueueRef.current.clear();
  };

  const updateCardCount = (val: number) => {
    const clamped = Math.max(1, Math.min(100, val));
    setDeckConfig(prev => ({ ...prev, cardCount: clamped }));
  };

  const progress = cards.length > 0 ? ((currentIndex + 1) / cards.length) * 100 : 0;
  const masteredCount = Object.values(cardResults).filter(v => v).length;

  return (
    <div className="h-full w-full flex flex-col bg-[#f8faff] dark:bg-midnight overflow-hidden text-indigo-950 dark:text-indigo-50 transition-colors duration-300">
      {/* Dynamic Background */}
      <div className="fixed top-[-10%] left-[-10%] w-[50%] h-[50%] bg-indigo-100/50 dark:bg-indigo-900/20 blur-[140px] rounded-full z-0 pointer-events-none"></div>
      <div className="fixed bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-100/50 dark:bg-blue-900/20 blur-[120px] rounded-full z-0 pointer-events-none"></div>

      {/* Floating Controls */}
      <div className="fixed top-6 right-6 z-[100] flex gap-2">
        <div className="relative group">
          <button 
            onClick={() => setIsAudioEnabled(!isAudioEnabled)}
            className={`w-10 h-10 rounded-xl glass flex items-center justify-center transition-all border border-white/40 dark:border-white/10 shadow-lg ${isAudioEnabled ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-400 dark:text-slate-600'}`}
            aria-label={isAudioEnabled ? "Disable audio" : "Enable audio"}
          >
            {isAudioEnabled ? (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z M17 7l-10 10 M7 7l10 10" />
              </svg>
            )}
          </button>
          <Tooltip text="Toggle Audio" />
        </div>

        <div className="relative group">
          <button 
            onClick={() => setIsDarkMode(!isDarkMode)}
            className="w-10 h-10 rounded-xl glass flex items-center justify-center text-indigo-900 dark:text-indigo-100 hover:scale-105 active:scale-90 transition-all border border-white/40 dark:border-white/10 shadow-lg"
            aria-label="Toggle dark mode"
          >
            {isDarkMode ? (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
              </svg>
            )}
          </button>
          <Tooltip text="Theme" />
        </div>
      </div>

      {state !== AppState.HOME && (
        <div className="fixed top-6 left-6 z-[100]">
          <div className="relative group">
            <button 
              onClick={restart}
              className="w-10 h-10 rounded-xl glass flex items-center justify-center text-indigo-900 dark:text-indigo-100 hover:scale-105 active:scale-90 transition-all border border-white/40 dark:border-white/10 shadow-lg"
              aria-label="Back to home"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
            </button>
            <Tooltip text="Return Home" position="bottom" />
          </div>
        </div>
      )}

      <main className="relative flex-1 flex flex-col overflow-hidden z-10 px-4">
        {state === AppState.HOME && (
          <div className="h-full flex flex-col items-center justify-center animate-in fade-in zoom-in-95 py-2 overflow-y-auto">
            <div className="w-full max-md text-center mb-8 px-4 flex flex-col items-center gap-4">
              <div className="flex items-center gap-4 md:gap-6 hover:scale-105 transition-transform duration-700 cursor-default">
                <LogoIcon size="lg" />
                <span className="text-4xl md:text-6xl font-black text-indigo-950 dark:text-white tracking-tighter leading-none">GenCards</span>
              </div>
              <h1 className="text-xl md:text-2xl font-bold text-indigo-900/40 dark:text-white/40 tracking-tight">
                Finally learn the <span className="text-indigo-600 dark:text-indigo-300 font-extrabold relative inline-block">
                  language
                  <span className="absolute bottom-1 left-0 w-full h-1 bg-indigo-500/20 dark:bg-indigo-400/30 -z-10 rounded-full"></span>
                </span>
              </h1>
            </div>

            {error && (
              <div className="w-full max-w-md bg-red-50 dark:bg-red-950/20 border border-red-100 dark:border-red-900/50 p-4 rounded-2xl mb-4 animate-in fade-in slide-in-from-top-2">
                <div className="flex items-start gap-3">
                  <div className="w-5 h-5 rounded-full bg-red-500 flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                    <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-bold text-red-900 dark:text-red-200 leading-tight">Generation Failed</p>
                    <p className="text-xs text-red-600 dark:text-red-400 mt-1 font-medium">{error}</p>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleStartStudy} className="w-full max-w-md space-y-6 pb-8">
              <div className="glass p-5 rounded-[2rem] shadow-[0_15px_50px_rgba(30,27,75,0.08)] space-y-5 border border-white/50 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <div className="flex-1 space-y-1">
                    <label className="text-[10px] font-black text-indigo-300 dark:text-indigo-300 uppercase tracking-widest px-1">Native</label>
                    <select 
                      className={`w-full bg-indigo-50/50 dark:bg-slate-900 border ${languagesMatch ? 'border-red-400 dark:border-red-500' : 'border-indigo-100/50 dark:border-indigo-800'} rounded-xl px-3 py-2.5 text-xs font-bold text-indigo-950 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none appearance-none cursor-pointer`}
                      value={deckConfig.sourceLanguage}
                      onChange={(e) => setDeckConfig(prev => ({ ...prev, sourceLanguage: e.target.value }))}
                    >
                      {LANGUAGES.map(lang => <option key={lang.code} value={lang.name} className="bg-white dark:bg-slate-900">{lang.name}</option>)}
                    </select>
                  </div>
                  <div className="flex-none pt-4">
                    <div className="w-8 h-8 rounded-full bg-white dark:bg-indigo-900 shadow-sm flex items-center justify-center border border-indigo-50 dark:border-indigo-800">
                      <svg className="w-4 h-4 text-indigo-400 dark:text-indigo-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                      </svg>
                    </div>
                  </div>
                  <div className="flex-1 space-y-1">
                    <label className="text-[10px] font-black text-indigo-300 dark:text-indigo-300 uppercase tracking-widest px-1">Learning</label>
                    <select 
                      className={`w-full bg-indigo-50/50 dark:bg-slate-900 border ${languagesMatch ? 'border-red-400 dark:border-red-500' : 'border-indigo-100/50 dark:border-indigo-800'} rounded-xl px-3 py-2.5 text-xs font-bold text-indigo-950 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none appearance-none cursor-pointer`}
                      value={deckConfig.targetLanguage}
                      onChange={(e) => setDeckConfig(prev => ({ ...prev, targetLanguage: e.target.value }))}
                    >
                      {LANGUAGES.map(lang => <option key={lang.code} value={lang.name} className="bg-white dark:bg-slate-900">{lang.name}</option>)}
                    </select>
                  </div>
                </div>

                {languagesMatch && (
                  <p className="text-[10px] font-bold text-red-500 dark:text-red-400 px-1 animate-in fade-in slide-in-from-top-1">Please select two different languages.</p>
                )}

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-indigo-300 dark:text-indigo-300 uppercase tracking-widest px-1">CEFR Level</label>
                  <div className="grid grid-cols-6 gap-1.5">
                    {CEFR_LEVELS.map(level => (
                      <button
                        key={level.id}
                        type="button"
                        onClick={() => setDeckConfig(prev => ({ ...prev, cefrLevel: level.id }))}
                        className={`flex items-center justify-center py-2.5 rounded-xl border transition-all duration-300 ${
                          deckConfig.cefrLevel === level.id 
                          ? 'bg-indigo-900 dark:bg-indigo-600 border-indigo-900 dark:border-indigo-500 text-white shadow-lg shadow-indigo-200 dark:shadow-none' 
                          : 'bg-white dark:bg-slate-900 border-indigo-50 dark:border-indigo-800 text-indigo-400 dark:text-indigo-400 text-[10px] hover:border-indigo-200 dark:hover:border-indigo-500'
                        }`}
                      >
                        <span className="font-black">{level.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-indigo-300 dark:text-indigo-300 uppercase tracking-widest px-1">Study Mode</label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setDeckConfig(prev => ({ ...prev, studyMode: StudyMode.TAP }))}
                      className={`flex items-center justify-center gap-2 py-3 rounded-xl border transition-all duration-300 ${
                        deckConfig.studyMode === StudyMode.TAP 
                        ? 'bg-indigo-100 dark:bg-indigo-900 border-indigo-400 text-indigo-950 dark:text-white' 
                        : 'bg-white dark:bg-slate-900 border-indigo-50 dark:border-indigo-800 text-indigo-300'
                      }`}
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M7 11.5V14m0-2.5v-6a1.5 1.5 0 113 0m-3 6a1.5 1.5 0 00-3 0v2a7.5 7.5 0 0015 0v-5a1.5 1.5 0 00-3 0m-6-3V11m0-5.5v-1a1.5 1.5 0 013 0v1m0 0V11m0-5.5a1.5 1.5 0 013 0v3.322" />
                      </svg>
                      <span className="text-xs font-black uppercase tracking-widest">Tap</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeckConfig(prev => ({ ...prev, studyMode: StudyMode.WRITE }))}
                      className={`flex items-center justify-center gap-2 py-3 rounded-xl border transition-all duration-300 ${
                        deckConfig.studyMode === StudyMode.WRITE 
                        ? 'bg-indigo-100 dark:bg-indigo-900 border-indigo-400 text-indigo-950 dark:text-white' 
                        : 'bg-white dark:bg-slate-900 border-indigo-50 dark:border-indigo-800 text-indigo-300'
                      }`}
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                      <span className="text-xs font-black uppercase tracking-widest">Write</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-indigo-300 dark:text-indigo-300 uppercase tracking-widest px-1">Custom Focus</label>
                  <input 
                    type="text"
                    placeholder="e.g. Travel, Kitchen, Business..."
                    className="w-full bg-indigo-50/50 dark:bg-slate-900 border border-indigo-100/50 dark:border-indigo-800 rounded-xl px-4 py-3 font-bold text-indigo-950 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none text-sm placeholder:text-indigo-300 dark:placeholder:text-indigo-400/60"
                    value={deckConfig.topic}
                    onChange={(e) => setDeckConfig(prev => ({ ...prev, topic: e.target.value }))}
                  />
                </div>

                <div className="space-y-2 pt-2 border-t border-indigo-50 dark:border-white/10">
                  <div className="flex items-center justify-between px-1">
                    <label className="text-[10px] font-black text-indigo-300 dark:text-indigo-300 uppercase tracking-widest">Deck Size</label>
                    <span className="text-[11px] font-black text-indigo-900 dark:text-indigo-100">{deckConfig.cardCount} Cards</span>
                  </div>
                  <input 
                    type="range" min="1" max="100" step="1"
                    value={deckConfig.cardCount}
                    onChange={(e) => updateCardCount(parseInt(e.target.value))}
                    className="w-full h-1.5 bg-indigo-50 dark:bg-indigo-950 rounded-lg appearance-none cursor-pointer accent-indigo-600 dark:accent-indigo-400"
                  />
                </div>
                
                {deckConfig.studyMode === StudyMode.WRITE && (
                  <div className="space-y-2 pt-2 border-t border-indigo-50 dark:border-white/10 animate-in fade-in slide-in-from-top-1">
                    <div className="flex items-center justify-between px-1">
                      <label className="text-[10px] font-black text-indigo-300 dark:text-indigo-300 uppercase tracking-widest">Max Incorrect Attempts</label>
                      <span className="text-[11px] font-black text-indigo-900 dark:text-indigo-100">{deckConfig.maxAttempts}</span>
                    </div>
                    <input 
                      type="range" min="1" max="10" step="1"
                      value={deckConfig.maxAttempts}
                      onChange={(e) => setDeckConfig(prev => ({ ...prev, maxAttempts: parseInt(e.target.value) }))}
                      className="w-full h-1.5 bg-indigo-50 dark:bg-indigo-950 rounded-lg appearance-none cursor-pointer accent-indigo-600 dark:accent-indigo-400"
                    />
                  </div>
                )}
              </div>

              <div className="pt-2">
                <Button 
                  fullWidth size="lg" type="submit" 
                  disabled={languagesMatch}
                  className="rounded-2xl h-14 text-base font-black indigo-gradient shadow-2xl shadow-indigo-300 dark:shadow-none active:scale-95 transition-all disabled:grayscale disabled:opacity-50"
                >
                  Generate Flashcards
                </Button>
              </div>
            </form>
          </div>
        )}

        {state === AppState.GENERATING && (
          <div className="h-full flex flex-col items-center justify-center animate-in fade-in">
            <div className="relative mb-8">
              <div className="absolute inset-0 bg-indigo-400/20 rounded-full animate-ping scale-150"></div>
              <LogoIcon size="lg" />
            </div>
            <h2 className="text-2xl font-black text-indigo-950 dark:text-white mb-2">Curating Content</h2>
            <p className="text-indigo-400 dark:text-indigo-300 font-bold uppercase tracking-[0.2em] text-[10px] animate-pulse">Level {deckConfig.cefrLevel} • {deckConfig.topic || 'General'}</p>
          </div>
        )}

        {state === AppState.STUDYING && cards.length > 0 && (
          <div className="h-full flex flex-col max-w-2xl mx-auto w-full">
            <div className="flex-none pt-12 md:pt-16 px-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black text-white bg-indigo-950 dark:bg-indigo-800 px-2.5 py-1 rounded-lg uppercase">{deckConfig.cefrLevel}</span>
                  <span className="text-[10px] font-black text-indigo-400 dark:text-indigo-300 uppercase tracking-widest truncate max-w-[120px]">{deckConfig.topic || 'General'}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-black text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/40 px-2.5 py-1 rounded-lg shrink-0">{currentIndex + 1} / {cards.length}</span>
                </div>
              </div>
              <div className="h-2 w-full bg-indigo-50 dark:bg-indigo-900/30 rounded-full overflow-hidden shadow-inner">
                <div 
                  className="h-full indigo-gradient transition-all duration-700 ease-out rounded-full"
                  style={{ width: `${progress}%` }}
                ></div>
              </div>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center py-6 animate-in slide-in-from-right-4 duration-500 relative px-4">
              {/* Replay Audio Button */}
              {isAudioEnabled && (
                <div className="absolute top-4 right-4 z-20 group">
                  <button 
                    onClick={playSpeech}
                    className="w-12 h-12 rounded-full glass border border-white/40 dark:border-white/10 flex items-center justify-center text-indigo-600 dark:text-indigo-300 hover:scale-110 active:scale-90 transition-all shadow-lg"
                    title="Replay Audio"
                  >
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                    </svg>
                  </button>
                  <Tooltip text="Hear Native Phrase" position="bottom" className="md:position-left md:-left-full md:mr-3 md:top-1/2 md:-translate-y-1/2 md:translate-x-0" />
                </div>
              )}

              <div className="w-full max-w-sm h-full max-h-[460px]">
                <FlashcardItem 
                  card={cards[currentIndex]} 
                  isFlipped={isFlipped} 
                  onFlip={() => setIsFlipped(!isFlipped)} 
                  studyMode={deckConfig.studyMode}
                  userInput={userInput}
                  setUserInput={setUserInput}
                  validationFeedback={validationFeedback}
                  isValidating={isValidating}
                  attemptsCount={attemptsCount}
                  maxAttempts={deckConfig.maxAttempts}
                  revealed={revealed}
                  onCheck={handleCheckAnswer}
                />
              </div>
            </div>

            <div className="flex-none pb-8 flex items-center gap-4 px-4">
              <button 
                onClick={prevCard} disabled={currentIndex === 0 || isValidating}
                className="flex-none w-14 h-14 bg-white dark:bg-indigo-950 rounded-2xl shadow-lg text-indigo-300 dark:text-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-300 disabled:opacity-20 active:scale-90 border border-indigo-50 dark:border-indigo-800 transition-all flex items-center justify-center"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              
              {isFlipped ? (
                deckConfig.studyMode === StudyMode.WRITE ? (
                  <button 
                    onClick={() => handleFeedback(validationFeedback?.status !== 'incorrect')}
                    className="flex-1 h-14 indigo-gradient rounded-2xl shadow-xl text-white font-black tracking-tight active:scale-95 text-base hover:brightness-110 transition-all flex items-center justify-center gap-2"
                  >
                    Next Card
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                    </svg>
                  </button>
                ) : (
                  <div className="flex-1 flex gap-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
                    <button 
                      onClick={() => handleFeedback(false)}
                      className="flex-1 h-14 bg-white dark:bg-slate-900/50 text-red-500 dark:text-red-400 rounded-2xl shadow-xl border border-red-100 dark:border-red-900/30 font-black text-sm flex items-center justify-center gap-2 active:scale-95 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all"
                    >
                      <div className="w-8 h-8 rounded-full bg-red-500/10 flex items-center justify-center">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </div>
                      Forgot
                    </button>
                    <button 
                      onClick={() => handleFeedback(true)}
                      className="flex-1 h-14 bg-white dark:bg-slate-900/50 text-emerald-600 dark:text-emerald-400 rounded-2xl shadow-xl border border-emerald-100 dark:border-emerald-900/30 font-black text-sm flex items-center justify-center gap-2 active:scale-95 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-all"
                    >
                      <div className="w-8 h-8 rounded-full bg-emerald-500/10 flex items-center justify-center">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                      Got it
                    </button>
                  </div>
                )
              ) : (
                <>
                  {deckConfig.studyMode === StudyMode.WRITE && !revealed && !(validationFeedback && validationFeedback.status !== 'incorrect') ? (
                    <button 
                      onClick={handleCheckAnswer}
                      disabled={!userInput.trim() || isValidating}
                      className="flex-1 h-14 indigo-gradient rounded-2xl shadow-xl text-white font-black tracking-tight active:scale-95 text-base hover:brightness-110 transition-all disabled:grayscale disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {isValidating ? (
                        <>
                          <svg className="animate-spin h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                          </svg>
                          Assessing...
                        </>
                      ) : 'Check Answer'}
                    </button>
                  ) : (
                    <button 
                      onClick={() => setIsFlipped(true)}
                      className="flex-1 h-14 indigo-gradient rounded-2xl shadow-xl text-white font-black tracking-tight active:scale-95 text-base hover:brightness-110 transition-all"
                    >
                      {revealed || (validationFeedback && validationFeedback.status !== 'incorrect') ? 'Reveal Back' : 'Reveal Target'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {state === AppState.SUMMARY && (
          <div className="h-full flex flex-col bg-white dark:bg-indigo-950 animate-in zoom-in-95 overflow-hidden rounded-t-[3rem] shadow-2xl border-t border-indigo-50 dark:border-indigo-900/50 mt-12 md:mt-16">
            <div className="flex-1 overflow-y-auto pt-10 px-6 flex flex-col items-center">
              <div className="relative mb-6">
                <div className="w-24 h-24 bg-indigo-950 dark:bg-indigo-900 rounded-[2rem] flex items-center justify-center shadow-2xl shadow-indigo-100 dark:shadow-none border border-indigo-800 dark:border-indigo-700 rotate-3">
                   <svg className="h-12 w-12 text-white -rotate-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
              </div>
              <h2 className="text-3xl font-black text-indigo-950 dark:text-white mb-1 text-center">Session Complete</h2>
              <p className="text-[11px] text-indigo-400 dark:text-indigo-300 font-bold mb-8 uppercase tracking-[0.2em]">{masteredCount} out of {cards.length} mastered</p>

              <div className="w-full max-w-md space-y-3 mb-12">
                {cards.map((card) => {
                  const isCorrect = cardResults[card.id];
                  return (
                    <div key={card.id} className={`p-5 rounded-[1.5rem] flex items-center justify-between border transition-all duration-300 ${isCorrect ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-100 dark:border-emerald-900/30' : 'bg-red-50/40 dark:bg-red-950/20 border-red-100 dark:border-red-900/30'}`}>
                      <div className="flex-1">
                        <p className={`font-extrabold text-lg leading-tight ${isCorrect ? 'text-emerald-950 dark:text-emerald-50' : 'text-red-950 dark:text-red-50'}`}>{card.term}</p>
                        <p className={`text-[11px] font-bold uppercase tracking-wide opacity-50 dark:opacity-70 mt-1 ${isCorrect ? 'text-emerald-800 dark:text-emerald-400' : 'text-red-800 dark:text-red-400'}`}>{card.translation}</p>
                      </div>
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg transition-transform hover:scale-105 ${isCorrect ? 'bg-emerald-500 shadow-emerald-100 dark:shadow-none' : 'bg-red-500 shadow-red-100 dark:shadow-none'}`}>
                        <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          {isCorrect ? (
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                          ) : (
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                          )}
                        </svg>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex-none p-8 space-y-4 bg-indigo-50/20 dark:bg-indigo-900/20 border-t border-indigo-50 dark:border-indigo-900/50">
              <Button fullWidth size="lg" className="h-14 rounded-2xl font-black indigo-gradient shadow-2xl dark:shadow-none" onClick={() => {
                setCurrentIndex(0);
                setIsFlipped(false);
                setCardResults({});
                setUserInput('');
                setValidationFeedback(null);
                setAttemptsCount(0);
                setRevealed(false);
                setState(AppState.STUDYING);
              }}>
                Practice Deck Again
              </Button>
              <button 
                className="w-full h-10 text-[11px] font-black text-indigo-400 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-white transition-colors uppercase tracking-[0.2em] active:scale-95" 
                onClick={restart}
              >
                Create New Topic
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
