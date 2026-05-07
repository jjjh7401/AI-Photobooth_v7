// Ported from services/geminiService.ts.
// - Removed @google/genai SDK dependency, calls Gemini REST API directly via fetch.
// - Removed image-generation functions (preview/final/edit) — those happen in Gemini/Flow now.
// - Kept prompt-refinement logic verbatim, including SYSTEM_PROMPT, mode-switch instructions,
//   stadium tiering math, and structured output formats.

import { SYSTEM_PROMPT } from './system-prompt.js';

const PRIMARY_MODEL = 'gemini-2.5-pro';
const FALLBACK_MODEL = 'gemini-2.5-flash';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/** File → base64 (no data: prefix) */
export async function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = reader.result;
      resolve(str.split(',')[1]);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** File → data URL (with prefix) — used for previews */
export async function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function buildModeInstructions(opts) {
  const { activeMode, imageRatio, concept, lightingStyle, bgFiles, bgColor, quantities } = opts;

  if (activeMode === 'BEAUTY') {
    return `
      [[ MODE SWITCH: ENTERING BEAUTY MODE ]]
      - **CRITICAL MISSION**: This is an EDITORIAL / LIFESTYLE / BRAND MOOD shot.
      - **STRICT EXCLUSION**: ABSOLUTELY DISREGARD and IGNORE all rules regarding "2-Tier Stadium", "Row Distribution", "Tiering Logic", or "Product Quantity Grids" mentioned in the system instructions.
      - **LAYOUT**: Do NOT arrange products in rigid rows or grids. Instead, focus on a high-end, artistic, and single-unit focused commercial photography style with natural, atmospheric placement.
      - **IMAGE RATIO**: ${imageRatio}
      - **CREATIVE CONCEPT (ABSOLUTE PRIORITY)**: "${concept}"
      - **LIGHTING STYLE**: ${lightingStyle && lightingStyle !== '선택안함' ? lightingStyle : 'Natural, atmospheric lighting matching the concept'}
      - **MOOD**: Focus on lighting, texture, and environment as specified in the [STYLE REFERENCE] and concept. Ensure the shot feels like a luxury advertisement, not a catalog display.
    `;
  }

  // COMPOSITION
  const q1 = quantities?.product1 || 0;
  const q2 = quantities?.product2 || 0;
  const q3 = quantities?.product3 || 0;
  const total = q1 + q2 + q3;
  const tierMode = total <= 5 ? '1-TIER (Single row)' : '2-TIER (Two rows)';

  let distributionDetails;
  if (total >= 6) {
    const topRow = Math.floor(total / 2);
    const bottomRow = Math.ceil(total / 2);
    distributionDetails = `Split into 2 rows: Top Row has ${topRow} units, Bottom Row has ${bottomRow} units. (If total is odd, bottom row has exactly 1 more than top. If total is even, they are equal).`;
  } else {
    distributionDetails = 'All products arranged in a single horizontal row.';
  }

  return `
    [[ MODE SWITCH: ENTERING COMPOSITION MODE ]]
    - **CRITICAL MISSION**: This is a TECHNICAL ARRANGEMENT / STADIUM DISPLAY / SHELF shot.
    - **STRICT ADHERENCE**: Follow all "Composition Page" layout rules, "2-Tier Stadium" logic, and precise quantity distribution mentioned in the system instructions.
    - **TARGET**: Exactly ${total} units in total.

    - **DEFAULT LAYOUT RULES (Apply these UNLESS overridden by Creative Concept)**:
      1. TIERING: If total units <= 5, use 1-TIER. If total units >= 6, use 2-TIER.
      2. 2-TIER DISTRIBUTION: In 2-Tier mode, if the count is even, split Top/Bottom equally. If the count is odd, the Bottom Row MUST have 1 more unit than the Top Row.
      3. CALCULATED TARGET: Based on total ${total}, use ${tierMode}. ${distributionDetails}

    - **CREATIVE CONCEPT (ABSOLUTE HIGHEST PRIORITY)**: "${concept}"
    - **PRECEDENCE RULE**: If "${concept}" specifies a layout (e.g. "one single line"), override the tiering rules above.

    - **EXCLUSION**: Do NOT focus on abstract editorial moods if it sacrifices the structural clarity and grid-like arrangement of the products.
    - ORIENTATION: ALL products must face directly TOWARD THE CAMERA.
    - BACKGROUND: ${bgFiles && bgFiles.length > 0 ? 'Use [BACKGROUND SOURCE] as environment.' : `Use color: ${bgColor}.`}

    - BREAKDOWN: PRODUCT_1: ${q1}, PRODUCT_2: ${q2}, PRODUCT_3: ${q3} units.
  `;
}

function buildOutputFormat(activeMode) {
  if (activeMode === 'COMPOSITION') {
    return `
    [[ OUTPUT FORMAT FOR COMPOSITION MODE ]]
    You MUST output the prompt using the following EXACT structure:

    **[PROMPT]**
    (General photography settings, e.g., Commercial Product Photography, Composition Shot, Eye-Level Front View, High-Key Studio Lighting, 8k resolution, highly detailed, photorealistic, advertising standard.)

    **[Subject & Composition]**
    - **Layout:** (Detailed description of the arrangement, rows, and quantities based on the calculated distribution)
    - **Set Integrity:** (Description of product units and total count)
    - **Product Appearance:** (Detailed description based on [VISUAL SOURCE], including colors, labels, and illustrations)
    - **Occlusion:** NONE. Every unit must be fully visible and 100% readable.

    **[Environment & Lighting]**
    - **Background:** (Description of background/color as specified)
    - **Surface:** (Description of the professional tabletop surface)
    - **Lighting:** (Description of even, high-key studio lighting)

    **[Negative Prompt]**
    (occlusion, hidden labels, missing components, artistic blur, dramatic shadows, floating products, incorrect quantity, extra pills, low resolution, messy arrangement, stacked products, overlapping).

    ---

    **[COMPOSITION MAP]**
    (An ASCII-style representation of the layout. Use [ PRODUCT_1 ], [ PRODUCT_2 ], [ PRODUCT_3 ] placeholders to match the requested quantities and arrangement. Wrap it in a text block with borders as shown in the example.)

    **LABEL DATA (USE EXACTLY):**
    (Extract and list the exact text strings visible on the product labels in [VISUAL SOURCE])
    `;
  }

  return `
    [[ OUTPUT FORMAT FOR BEAUTY MODE ]]
    You MUST output the prompt using the following EXACT structure:

    **[EDITORIAL CONCEPT]**
    (A high-level description of the artistic vision, mood, and brand narrative. E.g., "Luxury minimalist aesthetic with a focus on organic textures and serene morning light.")

    **[VISUAL NARRATIVE]**
    - **Scene:** (Detailed description of the environment, props, and how the product interacts with them)
    - **Placement:** (Artistic positioning of the product, e.g., "Slightly off-center hero placement, partially shadowed by a monstera leaf")
    - **Textures:** (Focus on material qualities like glass, liquid, or fabric)

    **[LIGHTING & ATMOSPHERE]**
    - **Lighting Style:** (Cinematic lighting details, e.g., "Soft golden hour sunlight streaming through a window, creating long, soft shadows")
    - **Mood:** (The emotional tone of the image)

    **[CAMERA & OPTICS]**
    - **Angle:** (Camera perspective, e.g., "Low-angle hero shot to emphasize stature")
    - **Focus:** (Depth of field settings, e.g., "Shallow depth of field with creamy background bokeh")

    **[PRODUCT FIDELITY DETAILS]**
    - **Identity:** (Specific instructions to keep the [VISUAL SOURCE] product identity perfect despite the artistic setting)

    **[NEGATIVE PROMPT]**
    (distorted labels, generic bottles, messy environment, harsh direct flash, low quality, cartoonish, flat lighting, cluttered background).

    ---

    **LABEL DATA (USE EXACTLY):**
    (Extract and list the exact text strings visible on the product labels in [VISUAL SOURCE])
    `;
}

/**
 * Build the parts array for Gemini's REST request.
 * Order: labeled product images → STYLE REFERENCE label → reference images → BG sources → instruction text.
 */
async function buildContentParts(opts) {
  const { uploadedFiles, referenceFiles, bgFiles, modeInstructions, outputFormat, activeMode } = opts;
  const parts = [];

  for (let i = 0; i < uploadedFiles.length; i++) {
    parts.push({ text: `[VISUAL SOURCE FOR PRODUCT_${i + 1}]` });
    parts.push({
      inlineData: {
        mimeType: uploadedFiles[i].type,
        data: await fileToBase64(uploadedFiles[i]),
      },
    });
  }

  if (referenceFiles && referenceFiles.length > 0) {
    parts.push({ text: '[STYLE REFERENCE]' });
    for (const f of referenceFiles) {
      parts.push({
        inlineData: { mimeType: f.type, data: await fileToBase64(f) },
      });
    }
  }

  if (bgFiles && bgFiles.length > 0) {
    for (let i = 0; i < bgFiles.length; i++) {
      parts.push({ text: `[BACKGROUND SOURCE ${i + 1}]` });
      parts.push({
        inlineData: { mimeType: bgFiles[i].type, data: await fileToBase64(bgFiles[i]) },
      });
    }
  }

  const finalInstruction = `
    TASK: Write a technical photography prompt for an image generator.

    ${modeInstructions}

    - Lighting: Clean, professional, and matching the requested mode (Dramatic/Artistic for BEAUTY, Studio/Even for COMPOSITION).
    - Fidelity: Exact match to [VISUAL SOURCE].
    - Spacing: Distinct horizontal and vertical gutters in COMPOSITION mode; artistic, high-end placement in BEAUTY mode.

    IMPORTANT: You MUST distinguish between BEAUTY (Lifestyle/Mood) and COMPOSITION (Structure/Grid). Follow the [[ MODE SWITCH ]] instructions explicitly to ensure the styles do not mix.

    ${outputFormat}
  `;

  parts.push({ text: finalInstruction });
  return parts;
}

/**
 * Quality-boost prefix that gets prepended to every generated prompt.
 * Keywords come first, then the user-selected aspect ratio. Both BEAUTY and
 * COMPOSITION modes get this prefix so downstream image generators see consistent
 * quality directives regardless of mode.
 */
function buildQualityPrefix(imageRatio) {
  return `**[QUALITY DIRECTIVES]**
ultra detailed
super detail
hyper realistic
photorealistic
commercial photography
luxury advertising photography
8K resolution
high resolution
sharp focus
extremely detailed texture
${imageRatio}

---

`;
}

async function callGemini(model, apiKey, parts) {
  const url = `${API_BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents: [{ role: 'user', parts }],
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    generationConfig: { temperature: 0.1 },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gemini API ${res.status}: ${err}`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text).filter(Boolean).join('\n');
  if (!text) throw new Error('No prompt returned from Gemini.');
  return text;
}

/**
 * Generate the refined photography prompt.
 * @param {Object} opts
 * @param {File[]} opts.uploadedFiles  - product photos
 * @param {File[]} opts.referenceFiles - style references
 * @param {string} opts.imageRatio
 * @param {string} opts.concept
 * @param {string} opts.lightingStyle  - BEAUTY mode only
 * @param {'BEAUTY'|'COMPOSITION'} opts.activeMode
 * @param {File[]} [opts.bgFiles]
 * @param {string} [opts.bgColor]
 * @param {{product1:number,product2:number,product3:number}} [opts.quantities]
 * @param {string} opts.apiKey
 */
export async function generateRefinedPrompt(opts) {
  if (!opts.apiKey) throw new Error('Gemini API key is not set. Open Options to add it.');
  if (!opts.uploadedFiles || opts.uploadedFiles.length === 0) {
    throw new Error('Please upload at least one product image.');
  }

  const modeInstructions = buildModeInstructions(opts);
  const outputFormat = buildOutputFormat(opts.activeMode);
  const parts = await buildContentParts({ ...opts, modeInstructions, outputFormat });
  const qualityPrefix = buildQualityPrefix(opts.imageRatio);

  try {
    const generated = await callGemini(PRIMARY_MODEL, opts.apiKey, parts);
    return qualityPrefix + generated;
  } catch (err) {
    console.warn('[Photobooth] Primary model failed, falling back to flash:', err);
    const generated = await callGemini(FALLBACK_MODEL, opts.apiKey, parts);
    return qualityPrefix + generated;
  }
}
