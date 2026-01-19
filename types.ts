
export interface Flashcard {
  id: string;
  term: string;
  translation: string;
  exampleSource: string;
  exampleTarget: string;
}

export interface DeckConfig {
  sourceLanguage: string;
  targetLanguage: string;
  topic: string;
  cardCount: number;
  cefrLevel: string;
}

export enum AppState {
  HOME = 'HOME',
  GENERATING = 'GENERATING',
  STUDYING = 'STUDYING',
  SUMMARY = 'SUMMARY'
}
