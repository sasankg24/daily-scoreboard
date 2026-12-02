// Reader: sends one screenshot to Google's Gemini model (through Firebase AI Logic) and returns
// the checked results. This is the only file that knows which AI service is used, so switching
// to another one (for example Claude behind a small server) only changes this file.
// Firebase holds the API key; App Check (reCAPTCHA) makes sure requests come from this site.

import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app-check.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-ai.js";
import { app } from "./store.js";
import { READING_PROMPT, checkReading } from "./readings.js";

/** reCAPTCHA v3 site key for sasankg24.github.io. Public by design (it identifies the site). */
const RECAPTCHA_SITE_KEY = "6Le94TwuAAAAAPV_9_R31UTjpv0vS9iaWfT32ySW";
// Tried in order: if the first is busy or over its free limit, the next one is used.
const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];
const TIMEOUT_MS = 20000; // per model: a busy model can hang instead of saying no
const MAX_SIDE = 1280; // shrink big phone screenshots: faster, and plenty to read a score

let models = null;

function getModels() {
  if (!models) {
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    models = MODELS.map((name) => getGenerativeModel(ai, { model: name, generationConfig: { responseMimeType: "application/json", temperature: 0 } }, { timeout: TIMEOUT_MS }));
  }
  return models;
}

/** True for "try again later" errors: overloaded (500/503), free limit reached (429), or too slow. */
export function isBusy(error) {
  return /\[(429|500|503)\b|high demand|quota|RESOURCE_EXHAUSTED|overloaded|abort|time.?out/i.test(`${error?.name} ${error?.message}`);
}

/** Shrinks an image file and returns it as base64 JPEG. */
async function toJpegBase64(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

/** Reads one screenshot. Returns { results, dropped, unreadable } from checkReading. */
export async function readScreenshot(file) {
  const data = await toJpegBase64(file);
  const request = [READING_PROMPT, { inlineData: { mimeType: "image/jpeg", data } }];
  let lastError;
  for (const model of getModels()) {
    try {
      const response = await model.generateContent(request);
      return checkReading(response.response.text());
    } catch (error) {
      lastError = error;
      if (!isBusy(error)) {
        throw error;
      }
    }
  }
  lastError.busy = true;
  throw lastError;
}
