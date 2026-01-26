
import { GoogleGenAI, Type, Modality } from "@google/genai";
import { Flashcard, DeckConfig, EvaluationResult } from "./types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

export const generateFlashcards = async (config: DeckConfig): Promise<Flashcard[]> => {
  const { sourceLanguage, targetLanguage, topic, cardCount, cefrLevel } = config;

  const effectiveTopic = topic.trim() || "essential everyday conversation and common vocabulary";

  const prompt = `Act as an expert language tutor. Generate exactly ${cardCount} essential flashcards for a native ${sourceLanguage} speaker learning ${targetLanguage}. 
  The learner's proficiency level is strictly ${cefrLevel} (CEFR).
  The thematic focus is: "${effectiveTopic}". 
  
  Strict Rules:
  1. DIFFICULTY: Every word and sentence must be perfectly suited for the ${cefrLevel} level.
  2. ATOMIC TERMS: The "term" MUST be a single word or an extremely short, high-frequency phrase (max 2 words). No descriptive sentences or long compound nouns.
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

export const evaluateAnswer = async (correctTerm: string, userInput: string, targetLanguage: string, sourceLanguage: string): Promise<EvaluationResult> => {
  const prompt = `You are a language tutor for a native ${sourceLanguage} speaker learning ${targetLanguage}.
  Target term: "${correctTerm}".
  Student input: "${userInput}".
  
  Evaluate the student's answer and categorize it:
  1. 'exact': The input is the exact target term (ignore case/accents) or a minor typo.
  2. 'alternative': The input is a different word but has the same meaning in this context (synonym).
  3. 'incorrect': The input is wrong or not related.

  STRICT INSTRUCTIONS FOR FEEDBACK:
  - Write ONLY in ${sourceLanguage}.
  - If the status is 'exact' or 'alternative': 
    1. Confirm it is correct.
    2. Explicitly mention the target word "${correctTerm}".
    3. Explain briefly why it is correct or how it relates to their input (e.g., if it's a synonym, explain that connection).
  - If the status is 'incorrect':
    1. Provide a supportive correction or hint.
    2. Do NOT reveal the target word in the hint.

  Provide an 'hint' string (ONLY if 'incorrect') in ${sourceLanguage}. 
  The hint must be indirect (conceptual, first letter only, or usage-based). 
  DO NOT, UNDER ANY CIRCUMSTANCES, REVEAL THE ACTUAL TARGET WORD IN THE HINT.`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            status: { type: Type.STRING, enum: ['exact', 'alternative', 'incorrect'] },
            feedback: { type: Type.STRING, description: `Feedback in ${sourceLanguage} explaining the result and mentioning "${correctTerm}" if correct.` },
            hint: { type: Type.STRING, description: `A hint in ${sourceLanguage} without revealing "${correctTerm}".` }
          },
          required: ["status", "feedback", "hint"]
        }
      }
    });

    return JSON.parse(response.text);
  } catch (error) {
    console.error("Error evaluating answer:", error);
    const isExact = correctTerm.trim().toLowerCase() === userInput.trim().toLowerCase();
    return { 
      status: isExact ? 'exact' : 'incorrect', 
      feedback: isExact ? `Doskonale! "${correctTerm}" to dokładnie to słowo.` : "Spróbuj jeszcze raz.",
      hint: ""
    };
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
