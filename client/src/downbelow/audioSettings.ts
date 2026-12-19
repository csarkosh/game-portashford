import { renderAudioSettings as render } from "../mini/audioSettings.js";
import { guideControl } from "./guideSettings.js";

// Down Below's guidance choice is drawn with the shared audio output setting.
export function renderAudioSettings(panel: HTMLElement, back: HTMLElement) {
  render(panel, back, guideControl);
}
