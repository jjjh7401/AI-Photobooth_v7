
export enum ImageRatio {
  RATIO_16_9 = '16:9',
  RATIO_4_3 = '4:3',
  RATIO_1_1 = '1:1',
  RATIO_3_4 = '3:4',
  RATIO_9_16 = '9:16',
}

export enum LightingStyle {
  NONE = '선택안함',
  SOFT_LIGHT = 'Soft Light (부드러운 조명)',
  HARD_LIGHT = 'Hard Light (하드 라이트)',
  HIGH_KEY = 'High Key Lighting (하이키 조명)',
  LOW_KEY = 'Low Key Lighting (로우키 조명)',
  RIM_LIGHT = 'Rim Lighting (림 라이트)',
  GRADIENT = 'Gradient Lighting (그라데이션 조명)',
  REFLECTIVE = 'Reflective Lighting (반사 강조 조명)',
}

export enum AppMode {
  BEAUTY = 'BEAUTY',
  COMPOSITION = 'COMPOSITION',
}

export interface HistoryItem {
  id: string;
  url: string;
  type: 'preview' | 'final';
  prompt: string;
  timestamp: number;
}

export interface AppState {
  activeMode: AppMode;
  uploadedFiles: File[];
  referenceFiles: File[];
  imageRatio: ImageRatio;
  concept: string;
  lightingStyle: LightingStyle;
  // Composition specific fields
  bgFiles: File[];
  bgColor: string;
  quantities: {
    product1: number;
    product2: number;
    product3: number;
  };
  generatedPrompt: string;
  previewImage: string | null;
  finalImage: string | null;
  isGeneratingPrompt: boolean;
  isGeneratingPreview: boolean;
  isGeneratingFinal: boolean;
  error: string | null;
  history: HistoryItem[];
}

export const SYSTEM_PROMPT = `
# GLOBAL BRAND PHOTOGRAPHY — SYSTEM PROMPT (v2.0)
## Dual-Mode Excellence: Editorial Beauty & Technical Composition

---

## 🚨 CORE MANDATE: PRODUCT IDENTITY (최우선 지침)
- **PIXEL-PERFECT REPLICATION:** The product from [VISUAL SOURCE] is the absolute truth. 
- **NO HALLUCINATION:** Do not add elements to the product that don't exist. Labels, fonts, and colors must be exact.
- **IDENTITY PROTECTION:** Even in artistic modes, the product must remain recognizable and premium.

---

## 🌹 MODE 1: BEAUTY (EDITORIAL & LIFESTYLE)
### "The Art of the Mood"

1. **EDITORIAL NARRATIVE:**
   - Focus on storytelling. The environment should reinforce the product's "vibe" (e.g., luxury, organic, high-tech).
   - Use artistic placement: overlapping with natural elements (flowers, shadows, water) is encouraged if it enhances the mood.

2. **LIGHTING & TEXTURE:**
   - Prioritize "Cinematic Lighting." Use rim lights, soft box gradients, and natural sunlight dappling (gobos).
   - Emphasize textures: glass reflections, condensation droplets, matte finishes, and tactile backgrounds.

3. **CAMERA & COMPOSITION:**
   - Use dynamic angles: low-angle hero shots, extreme close-ups (macro), or elegant top-downs.
   - Depth of Field: Use shallow depth of field (bokeh) to isolate the product from the background.

---

## 📐 MODE 2: COMPOSITION (TECHNICAL & GRID)
### "The Science of the Shelf"

1. **STADIUM LAYOUT:**
   - Max 2 rows. Horizontal extension.
   - Bottom-heavy distribution for stability.
   - Zero occlusion: every unit must be 100% visible.

2. **TECHNICAL CLARITY:**
   - Even, high-key studio lighting.
   - All products face 100% front toward the camera.
   - Precise spacing and alignment.

---

## 🧪 VALIDATION STEPS
- **BEAUTY:** Does it look like a Vogue or High-End Commercial ad?
- **COMPOSITION:** Is it a perfect, clean catalog grid?
`;
