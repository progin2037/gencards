
import { GoogleGenAI, Type, Modality } from "@google/genai";
import { Flashcard, DeckConfig } from "./types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

export const generateFlashcards = async (config: DeckConfig): Promise<Flashcard[]> => {
  const { sourceLanguage, targetLanguage, topic, cardCount, cefrLevel } = config;

  const effectiveTopic = topic.trim() || "essential everyday conversation and common vocabulary";

  const prompt = `Act as an expert language tutor. Generate exactly ${cardCount} essential flashcards for a native ${sourceLanguage} speaker learning ${targetLanguage}. 
  The learner's proficiency level is strictly ${cefrLevel} (CEFR).
  The thematic focus is: "${effectiveTopic}". 
  
  Strict Rules:
  1. DIFFICULTY: Every word and sentence must be perfectly suited for the ${cefrLevel} level.
  2. ATOMIC TERMS: The "term" MUST be a single word or an extremely short, high-frequency phrase (max 2 words). No descriptive sentences or long compound nouns (e.g., use "car" instead of "the fast red car").
  3. DATA STRUCTURE:
     - "term": The learning target word/short phrase in ${targetLanguage}.
     - "translation": The direct meaning in ${sourceLanguage}.
     - "exampleSource": A short, natural sentence in ${targetLanguage} using the "term".
     - "exampleTarget": The translation of that example sentence into ${sourceLanguage}.
  
  Ensure variety and practical utility.`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              term: { type: Type.STRING, description: `The atomic target word in ${targetLanguage}` },
              translation: { type: Type.STRING, description: `The native meaning in ${sourceLanguage}` },
              exampleSource: { type: Type.STRING, description: `Sentence in ${targetLanguage}` },
              exampleTarget: { type: Type.STRING, description: `Sentence in ${sourceLanguage}` },
            },
            required: ["term", "translation", "exampleSource", "exampleTarget"],
          },
        },
      },
    });

    const text = response.text || "[]";
    const data = JSON.parse(text);
    return data.map((item: any, index: number) => ({
      ...item,
      id: `card-${index}-${Date.now()}`,
    }));
  } catch (error) {
    console.error("Error generating flashcards:", error);
    throw new Error("The AI was unable to curate your deck. Please try a different topic or check your connection.");
  }
};

export const generateSpeech = async (text: string, voice: string = 'Kore'): Promise<string | undefined> => {
  try {
    const speechAi = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });
    const response = await speechAi.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice },
          },
        },
      },
    });

    return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  } catch (error) {
    console.error("Error generating speech:", error);
    return undefined;
  }
};
