
export interface Flashcard {
  id: string;
  term: string;
  translation: string;
  exampleSource: string;
  exampleTarget: string;
}

export enum StudyMode {
  TAP = 'TAP',
  WRITE = 'WRITE'
}

export interface DeckConfig {
  sourceLanguage: string;
  targetLanguage: string;
  topic: string;
  cardCount: number;
  cefrLevel: string;
  studyMode: StudyMode;
  maxAttempts: number;
}

export enum AppState {
  HOME = 'HOME',
  GENERATING = 'GENERATING',
  STUDYING = 'STUDYING',
  SUMMARY = 'SUMMARY'
}

export interface EvaluationResult {
  status: 'exact' | 'alternative' | 'incorrect';
  feedback: string;
  hint: string;
}
